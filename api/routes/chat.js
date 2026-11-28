/**
 * POST /api/chat route with real SSE streaming, thinkingConfig/search fallback,
 * cold-start history recovery, and zero skill prompt echoing.
 */

const crypto = require('crypto');
const express = require('express');
const { validateChatRequest } = require('../middleware/validate');
const {
    getModelCandidates,
    supportsNativeThinking,
    supportsGoogleSearch
} = require('../services/models');
const { getSystemInstruction } = require('../services/prompts');

const CANDIDATE_TIMEOUT_MS = 22_000;

function writeSseEvent(res, eventName, payload) {
    res.write(`event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`);
}

function buildConfigVariants(candidate, shouldThink, hasInternet) {
    const canThink = shouldThink && supportsNativeThinking(candidate);
    const canSearch = hasInternet && supportsGoogleSearch(candidate);
    const variants = [];

    variants.push({ thinkingActive: canThink, searchActive: canSearch });

    if (canThink && canSearch) {
        // Fallback 1: keep Search, drop thinkingConfig if SDK rejects combination
        variants.push({ thinkingActive: false, searchActive: true });
        // Fallback 2: keep thinkingConfig, drop Search if Search fails
        variants.push({ thinkingActive: true, searchActive: false });
    }
    if (canThink || canSearch) {
        // Final bare fallback without extra tools/thinkingConfig
        variants.push({ thinkingActive: false, searchActive: false });
    }

    // Deduplicate variants
    const seen = new Set();
    return variants.filter(v => {
        const key = `${v.thinkingActive}:${v.searchActive}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
    });
}

function formatGroundingSources(response) {
    const groundingMeta = response?.candidates?.[0]?.groundingMetadata;
    const chunks = groundingMeta?.groundingChunks;
    if (!Array.isArray(chunks) || chunks.length === 0) return '';

    const webSources = [];
    const seenUris = new Set();
    for (const chunk of chunks) {
        if (chunk?.web?.uri && !seenUris.has(chunk.web.uri)) {
            seenUris.add(chunk.web.uri);
            webSources.push({
                title: chunk.web.title || chunk.web.uri,
                uri: chunk.web.uri
            });
        }
    }

    if (webSources.length === 0) return '';
    const sourcesMd = webSources
        .slice(0, 6)
        .map(s => `- [${s.title}](${s.uri})`)
        .join('\n');
    return `\n\n---\n**Fuentes web consultadas:**\n${sourcesMd}`;
}

function normalizeErrorMessage(err) {
    const raw = err?.message || 'Error desconocido al procesar la solicitud.';
    if (
        err?.status === 429
        || raw.toLowerCase().includes('quota')
        || raw.includes('429')
        || raw.toLowerCase().includes('exhausted')
    ) {
        return 'Límite de cuota superado en los modelos disponibles.';
    }
    return raw;
}

function createChatRouter({ genAI, sessionStore, quotaTracker }) {
    const router = express.Router();

    router.post('/chat', validateChatRequest, async (req, res) => {
        const {
            message,
            interaction_id,
            model,
            use_search,
            use_thinking,
            truncate_history_at_index,
            media_parts,
            skill_id,
            strict_mode,
            history,
            stream
        } = req.body;

        const isStreamMode = stream !== false && stream !== 'false';
        const shouldThink = Boolean(use_thinking === true || use_thinking === 'true' || model === 'thinking');
        const hasInternet = use_search !== false && use_search !== 'false';
        const strictMode = strict_mode === true || strict_mode === 'true';

        const currentSessionId = (typeof interaction_id === 'string' && interaction_id.trim())
            ? interaction_id.trim()
            : crypto.randomUUID();

        const truncateIdx = Number.isInteger(truncate_history_at_index) ? truncate_history_at_index : null;
        const sanitizedHistory = sessionStore.getHistory(currentSessionId, history, truncateIdx);

        const parts = [];
        if (typeof message === 'string' && message.length > 0) {
            parts.push(message);
        }
        if (Array.isArray(media_parts) && media_parts.length > 0) {
            parts.push(...media_parts);
        }

        let clientClosed = false;
        if (isStreamMode) {
            res.writeHead(200, {
                'Content-Type': 'text/event-stream; charset=utf-8',
                'Cache-Control': 'no-cache, no-transform',
                'Connection': 'keep-alive',
                'X-Accel-Buffering': 'no'
            });
            res.on('close', () => {
                if (!res.writableEnded) {
                    clientClosed = true;
                }
            });
        }

        const candidates = getModelCandidates(model);
        let successfulModel = null;
        let finalThinkingActive = false;
        let finalSearchActive = false;
        let fullOutput = '';
        let totalTokens = 0;
        let lastError = null;
        let metaSent = false;

        try {
            candidateLoop:
            for (const candidate of candidates) {
                if (clientClosed) break;

                const variants = buildConfigVariants(candidate, shouldThink, hasInternet);
                for (const variant of variants) {
                    if (clientClosed) break candidateLoop;

                    const systemInstruction = getSystemInstruction({
                        requestedModel: model,
                        candidateModel: candidate,
                        isThinking: variant.thinkingActive,
                        hasInternet: variant.searchActive,
                        skillId: skill_id || null,
                        strictMode
                    });

                    const modelConfig = {
                        model: candidate,
                        systemInstruction
                    };

                    if (variant.searchActive) {
                        modelConfig.tools = [{ googleSearch: {} }];
                    }
                    if (variant.thinkingActive) {
                        modelConfig.generationConfig = {
                            thinkingConfig: {
                                includeThoughts: true,
                                thinkingBudget: 2048
                            }
                        };
                    }

                    let timerId = null;
                    let yieldedChunk = false;
                    let inThought = false;
                    let closedThought = false;
                    let candidateText = '';

                    try {
                        const generativeModel = genAI.getGenerativeModel(modelConfig);
                        const chatSession = generativeModel.startChat({ history: sanitizedHistory });

                        const streamPromise = chatSession.sendMessageStream(parts);
                        const timeoutPromise = new Promise((_, reject) => {
                            timerId = setTimeout(
                                () => reject(new Error(`Timeout de ${CANDIDATE_TIMEOUT_MS}ms superado en ${candidate}`)),
                                CANDIDATE_TIMEOUT_MS
                            );
                        });

                        const streamResult = await Promise.race([streamPromise, timeoutPromise]);
                        clearTimeout(timerId);
                        timerId = null;

                        const emitDelta = (deltaText) => {
                            if (!deltaText || clientClosed) return;
                            if (isStreamMode && !metaSent) {
                                metaSent = true;
                                writeSseEvent(res, 'meta', {
                                    active_model: candidate,
                                    fallback_used: candidate !== candidates[0],
                                    thinking_active: variant.thinkingActive,
                                    search_active: variant.searchActive
                                });
                            }
                            candidateText += deltaText;
                            if (isStreamMode) {
                                writeSseEvent(res, 'delta', { delta: deltaText });
                            }
                        };

                        for await (const chunk of streamResult.stream) {
                            if (clientClosed) break;
                            yieldedChunk = true;

                            const chunkParts = chunk?.candidates?.[0]?.content?.parts;
                            if (Array.isArray(chunkParts) && chunkParts.length > 0) {
                                for (const part of chunkParts) {
                                    if (part.thought && part.text) {
                                        if (!inThought) {
                                            inThought = true;
                                            emitDelta('<think>\n');
                                        }
                                        emitDelta(part.text);
                                    } else if (part.text) {
                                        if (inThought && !closedThought) {
                                            inThought = false;
                                            closedThought = true;
                                            emitDelta('\n</think>\n\n');
                                        }
                                        emitDelta(part.text);
                                    }
                                }
                            } else if (typeof chunk?.text === 'function') {
                                const fallbackText = chunk.text();
                                if (fallbackText) {
                                    if (inThought && !closedThought) {
                                        inThought = false;
                                        closedThought = true;
                                        emitDelta('\n</think>\n\n');
                                    }
                                    emitDelta(fallbackText);
                                }
                            }
                        }

                        if (inThought && !closedThought) {
                            closedThought = true;
                            emitDelta('\n</think>\n\n');
                        }

                        const finalResponse = streamResult.response ? await streamResult.response : null;
                        if (finalResponse) {
                            totalTokens = finalResponse.usageMetadata?.totalTokenCount || 0;
                            const sourcesSuffix = formatGroundingSources(finalResponse);
                            if (sourcesSuffix) {
                                emitDelta(sourcesSuffix);
                            }
                        }

                        // Ensure meta was emitted if stream completed with non-empty or empty valid response
                        if (isStreamMode && !metaSent && !clientClosed) {
                            metaSent = true;
                            writeSseEvent(res, 'meta', {
                                active_model: candidate,
                                fallback_used: candidate !== candidates[0],
                                thinking_active: variant.thinkingActive,
                                search_active: variant.searchActive
                            });
                        }

                        fullOutput = candidateText;
                        successfulModel = candidate;
                        finalThinkingActive = variant.thinkingActive;
                        finalSearchActive = variant.searchActive;
                        break candidateLoop;
                    } catch (err) {
                        if (timerId) clearTimeout(timerId);
                        lastError = err;
                        if (yieldedChunk) {
                            // Stream already started emitting to client; cannot switch candidates cleanly
                            throw err;
                        }
                    }
                }
            }

            if (clientClosed) {
                return;
            }

            if (!successfulModel) {
                const msg = normalizeErrorMessage(lastError);
                if (isStreamMode) {
                    writeSseEvent(res, 'error', { error: msg });
                    return res.end();
                }
                return res.status(502).json({ error: msg });
            }

            const usage = quotaTracker.recordUsage(totalTokens, successfulModel);
            const savedHistory = sessionStore.saveTurn(currentSessionId, sanitizedHistory, parts, fullOutput);
            const messageIndex = savedHistory.length >= 2 ? savedHistory.length - 2 : 0;
            const fallbackUsed = successfulModel !== candidates[0];

            if (isStreamMode) {
                writeSseEvent(res, 'done', {
                    delta: '',
                    interaction_id: currentSessionId,
                    message_index: messageIndex,
                    active_model: successfulModel,
                    fallback_used: fallbackUsed,
                    thinking_active: finalThinkingActive,
                    search_active: finalSearchActive,
                    usage
                });
                return res.end();
            }

            return res.json({
                text: fullOutput,
                interaction_id: currentSessionId,
                message_index: messageIndex,
                active_model: successfulModel,
                fallback_used: fallbackUsed,
                thinking_active: finalThinkingActive,
                search_active: finalSearchActive,
                usage
            });
        } catch (err) {
            if (clientClosed) return;
            const msg = normalizeErrorMessage(err);
            if (isStreamMode) {
                if (!res.headersSent) {
                    res.writeHead(500, { 'Content-Type': 'text/event-stream; charset=utf-8' });
                }
                writeSseEvent(res, 'error', { error: msg });
                return res.end();
            }
            return res.status(500).json({ error: msg });
        }
    });

    return router;
}

module.exports = {
    createChatRouter
};
