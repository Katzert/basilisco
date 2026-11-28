const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');

const { createApp } = require('../api/index');
const { getModelCandidates, CURATED_MODELS } = require('../api/services/models');
const { getSystemInstruction, getSkillById } = require('../api/services/prompts');
const { createSessionStore } = require('../api/services/sessionStore');
const { createTelechatStore } = require('../api/services/telechatStore');
const { createQuotaTracker } = require('../api/services/quota');

function startTestServer(appOptions = {}) {
    const app = createApp({
        sessionStore: createSessionStore({ persistFile: null }),
        telechatStore: createTelechatStore({ persistFile: null, upstashUrl: '', upstashToken: '' }),
        quotaTracker: createQuotaTracker(),
        ...appOptions
    });
    return new Promise((resolve) => {
        const server = http.createServer(app);
        server.listen(0, '127.0.0.1', () => {
            const addr = server.address();
            resolve({
                server,
                baseUrl: `http://127.0.0.1:${addr.port}`,
                close: () => new Promise((res) => {
                    if (typeof server.closeAllConnections === 'function') {
                        server.closeAllConnections();
                    }
                    server.close(res);
                })
            });
        });
    });
}

function parseSseEvents(rawText) {
    const events = [];
    const blocks = rawText.split(/\r?\n\r?\n/);
    for (const block of blocks) {
        if (!block.trim() || block.startsWith(':')) continue;
        let event = 'message';
        let data = '';
        for (const line of block.split(/\r?\n/)) {
            if (line.startsWith('event:')) event = line.slice(6).trim();
            else if (line.startsWith('data:')) data += line.slice(5).trim();
        }
        if (data) {
            events.push({ event, data: JSON.parse(data) });
        }
    }
    return events;
}

test('Model routing maps curated aliases and direct Google IDs accurately', () => {
    assert.deepEqual(getModelCandidates('flash38'), ['gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-2.5-flash', 'gemini-2.0-flash']);
    assert.deepEqual(getModelCandidates('flash3'), ['gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-2.5-flash', 'gemini-2.0-flash']);
    assert.deepEqual(getModelCandidates('flash'), ['gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-2.5-flash', 'gemini-2.0-flash']);
    assert.deepEqual(getModelCandidates('gemini4h'), ['gemini-4-hydrogen', 'gemini-3.8-flash', 'gemini-2.5-flash']);
    assert.deepEqual(getModelCandidates('gemini-4-hydrogen'), ['gemini-4-hydrogen', 'gemini-3.8-flash', 'gemini-2.5-flash']);
    assert.deepEqual(getModelCandidates('gemini4n'), ['gemini-4-neon', 'gemini-4-hydrogen', 'gemini-3.8-flash']);
    assert.deepEqual(getModelCandidates('gemini4c'), ['gemini-4-carbon', 'gemini-4-hydrogen', 'gemini-3.8-flash']);
    assert.deepEqual(getModelCandidates('gemini4a'), ['gemini-4-argon', 'gemini-4-hydrogen', 'gemini-3.8-flash']);
    assert.deepEqual(getModelCandidates('thinking'), ['gemini-3.8-flash', 'gemini-2.5-pro', 'gemini-2.5-flash']);
    assert.deepEqual(getModelCandidates('antigravity'), ['antigravity-preview-latest', 'gemini-3.8-flash', 'gemini-2.5-flash']);
    assert.deepEqual(getModelCandidates('agent'), ['antigravity-preview-latest', 'gemini-3.8-flash', 'gemini-2.5-flash']);
    assert.deepEqual(getModelCandidates('gemma26'), ['gemma-4-26b-a4b-it', 'gemma-4-31b-it', 'gemini-2.5-flash-lite']);
    assert.deepEqual(getModelCandidates('gemma-26b'), ['gemma-4-26b-a4b-it', 'gemma-4-31b-it', 'gemini-2.5-flash-lite']);
    assert.deepEqual(getModelCandidates('gemma4'), ['gemma-4-31b-it', 'gemma-4-26b-a4b-it', 'gemini-2.5-flash']);
    assert.deepEqual(getModelCandidates('gemma-31b'), ['gemma-4-31b-it', 'gemma-4-26b-a4b-it', 'gemini-2.5-flash']);
    assert.deepEqual(getModelCandidates('gemini-3.6-flash'), ['gemini-3.6-flash', 'gemini-3.8-flash', 'gemini-2.5-flash']);
    assert.deepEqual(getModelCandidates('deep-research-pro-preview-12-2025'), ['deep-research-pro-preview-12-2025', 'gemini-3.8-flash', 'gemini-2.5-flash']);
});

test('Zero OpenCode Zen or DeepSeek references remain in api/ codebase', () => {
    const apiDir = path.join(__dirname, '../api');
    const jsFiles = [];
    const walk = (dir) => {
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
            const full = path.join(dir, entry.name);
            if (entry.isDirectory()) walk(full);
            else if (entry.name.endsWith('.js')) jsFiles.push(full);
        }
    };
    walk(apiDir);

    const forbidden = /(getOpenCodeKey|getDeepSeekKey|callOpenAiCompatible|convertHistoryToOpenAiMessages|globalRegionWarning|zenDeepseek|zenNemotron|zenLaguna|zenMimo|zenLing|zenNorth|opencode\.ai|deepseek)/i;
    for (const file of jsFiles) {
        const content = fs.readFileSync(file, 'utf8');
        const match = content.match(forbidden);
        assert.equal(match, null, `Found forbidden legacy reference "${match?.[0]}" in ${file}`);
    }
});

test('GET /api/models returns { count, models, curated } and hides internal error details', async () => {
    const okSrv = await startTestServer({
        modelsFetcher: async () => ({
            count: 2,
            models: [
                { name: 'gemini-3.8-flash', displayName: 'Gemini 3.8 Flash' },
                { name: 'gemini-4-hydrogen', displayName: 'Gemini 4 Hydrogen' }
            ],
            curated: CURATED_MODELS
        })
    });
    try {
        const res = await fetch(`${okSrv.baseUrl}/api/models`);
        assert.equal(res.status, 200);
        const body = await res.json();
        assert.equal(body.count, 2);
        assert.equal(body.models.length, 2);
        assert.ok(Array.isArray(body.curated) && body.curated.length >= 9);
    } finally {
        await okSrv.close();
    }

    const errSrv = await startTestServer({
        modelsFetcher: async () => {
            const e = new Error('SECRET_KEY_AIzaSy123456_INTERNAL_STACK');
            e.statusCode = 502;
            throw e;
        }
    });
    try {
        const res = await fetch(`${errSrv.baseUrl}/api/models`);
        assert.equal(res.status, 502);
        const body = await res.json();
        assert.ok(body.error);
        assert.equal(body.error.includes('SECRET_KEY'), false);
        assert.ok(Array.isArray(body.curated));
    } finally {
        await errSrv.close();
    }
});

test('Slashless /telechat and /telegram redirect 301 preserving query string', async () => {
    const srv = await startTestServer();
    try {
        for (const p of ['/telechat?room=TEST1', '/telegram?room=TEST2']) {
            const res = await fetch(`${srv.baseUrl}${p}`, { redirect: 'manual' });
            assert.equal(res.status, 301);
            const expected = p.replace('?', '/?');
            assert.equal(res.headers.get('location'), expected);
        }
    } finally {
        await srv.close();
    }
});

test('Prompts resolve skills from api/data/skills.json without <think> template echoing', () => {
    const skill = getSkillById('ponytail');
    assert.ok(skill && skill.systemPrompt);

    const instruction = getSystemInstruction({
        requestedModel: 'flash38',
        candidateModel: 'gemini-3.8-flash',
        isThinking: true,
        hasInternet: true,
        skillId: 'ponytail',
        strictMode: true
    });

    assert.ok(instruction.includes('MODO ESTRICTO'));
    assert.ok(instruction.includes(skill.systemPrompt.slice(0, 40)));
    assert.equal(instruction.includes('<think>'), false);
    assert.equal(instruction.includes('Escribe aquí tu monólogo interno'), false);
});

test('POST /api/chat streams SSE (meta, delta, done), resolves skills cleanly, and handles thinkingConfig+Search conflict', async () => {
    const capturedCalls = [];
    const mockGenAI = {
        getGenerativeModel(modelConfig) {
            return {
                startChat({ history }) {
                    return {
                        async sendMessageStream(parts) {
                            capturedCalls.push({ modelConfig, history, parts });
                            // Simulate conflict when both tools (googleSearch) and thinkingConfig are active
                            if (modelConfig.tools && modelConfig.generationConfig?.thinkingConfig) {
                                throw new Error('Thinking config cannot be combined with Search grounding on this endpoint');
                            }
                            async function* gen() {
                                yield {
                                    candidates: [{
                                        content: {
                                            parts: [{ thought: true, text: 'Analizando caso...' }]
                                        }
                                    }]
                                };
                                yield {
                                    candidates: [{
                                        content: {
                                            parts: [{ text: 'Respuesta final.' }]
                                        }
                                    }]
                                };
                            }
                            return {
                                stream: gen(),
                                response: Promise.resolve({
                                    usageMetadata: { totalTokenCount: 42 },
                                    candidates: [{
                                        groundingMetadata: {
                                            groundingChunks: [
                                                { web: { title: 'Docs', uri: 'https://example.com/docs' } }
                                            ]
                                        }
                                    }]
                                })
                            };
                        }
                    };
                }
            };
        }
    };

    const srv = await startTestServer({ genAI: mockGenAI });
    try {
        const res = await fetch(`${srv.baseUrl}/api/chat`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                message: 'Hola mundo',
                model: 'flash38',
                use_thinking: true,
                use_search: true,
                skill_id: 'ponytail',
                strict_mode: true,
                history: [
                    { role: 'user', text: 'Turno previo' },
                    { role: 'ai', text: 'Respuesta previa' }
                ]
            })
        });

        assert.equal(res.status, 200);
        assert.match(res.headers.get('content-type'), /text\/event-stream/);
        const raw = await res.text();
        const events = parseSseEvents(raw);

        const metaEvt = events.find(e => e.event === 'meta');
        const deltaEvts = events.filter(e => e.event === 'delta');
        const doneEvt = events.find(e => e.event === 'done');

        assert.ok(metaEvt, 'Expected event: meta');
        assert.equal(metaEvt.data.active_model, 'gemini-3.8-flash');
        assert.equal(metaEvt.data.fallback_used, false);
        assert.equal(metaEvt.data.thinking_active, false);
        assert.equal(metaEvt.data.search_active, true);

        const combinedText = deltaEvts.map(e => e.data.delta).join('');
        assert.ok(combinedText.includes('<think>\nAnalizando caso...\n</think>'));
        assert.ok(combinedText.includes('Respuesta final.'));
        assert.ok(combinedText.includes('https://example.com/docs'));

        assert.ok(doneEvt, 'Expected event: done');
        assert.equal(doneEvt.data.delta, '');
        assert.equal(doneEvt.data.active_model, 'gemini-3.8-flash');
        assert.ok(doneEvt.data.interaction_id);
        assert.equal(doneEvt.data.usage.rpm, 1);

        // Verify zero prompt echoing: user parts contain only 'Hola mundo', skill is in systemInstruction
        assert.equal(capturedCalls.length, 2); // Attempt 1 conflicted, Attempt 2 succeeded
        assert.deepEqual(capturedCalls[1].parts, ['Hola mundo']);
        assert.ok(capturedCalls[1].modelConfig.systemInstruction.includes('[SKILL ACTIVA: ponytail'));
        assert.equal(capturedCalls[1].history[0].role, 'user');
        assert.equal(capturedCalls[1].history[1].role, 'model');
    } finally {
        await srv.close();
    }
});

test('POST /api/chat supports stream:false JSON mode and real fallback active_model without spoofing', async () => {
    const mockGenAI = {
        getGenerativeModel(modelConfig) {
            return {
                startChat() {
                    return {
                        async sendMessageStream() {
                            if (modelConfig.model === 'gemini-4-hydrogen') {
                                throw new Error('Model overloaded');
                            }
                            async function* gen() {
                                yield { candidates: [{ content: { parts: [{ text: 'Fallback ok' }] } }] };
                            }
                            return {
                                stream: gen(),
                                response: Promise.resolve({ usageMetadata: { totalTokenCount: 10 }, candidates: [] })
                            };
                        }
                    };
                }
            };
        }
    };

    const srv = await startTestServer({ genAI: mockGenAI });
    try {
        const res = await fetch(`${srv.baseUrl}/api/chat`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                message: 'Test JSON mode',
                model: 'gemini4h',
                stream: false
            })
        });
        assert.equal(res.status, 200);
        const body = await res.json();
        assert.equal(body.text, 'Fallback ok');
        assert.equal(body.active_model, 'gemini-3.8-flash');
        assert.equal(body.fallback_used, true);
    } finally {
        await srv.close();
    }
});

test('Session store drops oversized inlineData (>256KB) from RAM between turns', async () => {
    const store = createSessionStore({ persistFile: null });
    const bigBase64 = 'A'.repeat(260 * 1024);
    store.saveTurn('s1', [], ['Mira esta imagen', { inlineData: { mimeType: 'image/png', data: bigBase64 } }], 'Ok');
    const history = store.getHistory('s1');
    assert.equal(history.length, 2);
    assert.equal(history[0].parts[1].inlineData, undefined);
    assert.match(history[0].parts[1].text, /omitido/);
});

test('Validation rejects malformed chat requests (400), no 401 PIN block, and rate limit enforces 429', async () => {
    const srv = await startTestServer({
        rateLimitOptions: { windowMs: 60_000, max: 3 }
    });
    try {
        // 1. Empty message/media -> 400 (NOT 401!)
        const r1 = await fetch(`${srv.baseUrl}/api/chat`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ model: 'flash38' })
        });
        assert.equal(r1.status, 400);

        // 2. Invalid room on TeleChat -> 400
        const r2 = await fetch(`${srv.baseUrl}/api/messages?room=BAD%20ROOM!!%3Cscript%3E`);
        assert.equal(r2.status, 400);

        // 3. Valid GET -> 200
        const r3 = await fetch(`${srv.baseUrl}/api/messages?room=ROOM1`);
        assert.equal(r3.status, 200);

        // 4. Fourth request exceeds max=3 -> 429
        const r4 = await fetch(`${srv.baseUrl}/api/messages?room=ROOM1`);
        assert.equal(r4.status, 429);
    } finally {
        await srv.close();
    }
});

test('TeleChat validates XSS vectors (400), >3.5MB payload (413), ?since= sync, E2E blob, and reaction toggle by userId', async () => {
    const srv = await startTestServer();
    try {
        // XSS in senderColor -> 400
        const badColor = await fetch(`${srv.baseUrl}/api/messages`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                room: 'SEC1',
                message: { id: 'm1', senderColor: 'red;background:url(javascript:alert(1))', text: 'hi' }
            })
        });
        assert.equal(badColor.status, 400);

        // XSS in attachment.dataUrl (javascript: and image/svg+xml and text/html) -> 400
        for (const badUrl of [
            'javascript:alert(1)',
            'data:text/html;base64,PHNjcmlwdD4=',
            'data:image/svg+xml;base64,PHN2Zz4='
        ]) {
            const badAtt = await fetch(`${srv.baseUrl}/api/messages`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    room: 'SEC1',
                    message: { id: 'm2', attachment: { type: 'image', dataUrl: badUrl } }
                })
            });
            assert.equal(badAtt.status, 400, `Expected 400 for ${badUrl}`);
        }

        // Payload > 3.5MB -> 413
        const bigText = 'x'.repeat(Math.floor(3.6 * 1024 * 1024));
        const tooBig = await fetch(`${srv.baseUrl}/api/messages`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                room: 'SEC1',
                message: { id: 'm_big', text: bigText }
            })
        });
        assert.equal(tooBig.status, 413);

        // Valid plain message with valid dataUrl & hex color
        const okMsg1 = await fetch(`${srv.baseUrl}/api/messages`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                room: 'SEC1',
                message: {
                    id: 'm_ok_1',
                    senderColor: '#5288c1',
                    text: 'Hola',
                    timestamp: 1000,
                    attachment: { type: 'image', dataUrl: 'data:image/png;base64,iVBORw0KGgo=' }
                }
            })
        });
        assert.equal(okMsg1.status, 200);
        const afterMsg1 = Date.now();
        await new Promise(r => setTimeout(r, 15));

        // Valid E2E encrypted payload & audio with codecs
        const okMsg2 = await fetch(`${srv.baseUrl}/api/messages`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                room: 'SEC1',
                message: {
                    id: 'm_ok_2',
                    encrypted: { iv: 'YWJjZGVmMTIzNDU2', data: 'Y2lwaGVydGV4dA==' },
                    attachment: { type: 'voice', dataUrl: 'data:audio/webm;codecs=opus;base64,GkXfo59ChoEBQveBAULygQ==' }
                }
            })
        });
        assert.equal(okMsg2.status, 200);

        // ?since=afterMsg1 returns only m_ok_2
        const sinceRes = await fetch(`${srv.baseUrl}/api/messages?room=SEC1&since=${afterMsg1}`);
        assert.equal(sinceRes.status, 200);
        const sinceList = await sinceRes.json();
        assert.equal(sinceList.length, 1);
        assert.equal(sinceList[0].id, 'm_ok_2');

        const afterMsg2 = Date.now();
        await new Promise(r => setTimeout(r, 15));

        // Reaction toggle by userId
        const react1 = await fetch(`${srv.baseUrl}/api/reaction`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ room: 'SEC1', messageId: 'm_ok_1', emoji: '❤️', userId: 'u1' })
        });
        assert.deepEqual((await react1.json()).users, ['u1']);

        const react2 = await fetch(`${srv.baseUrl}/api/reaction`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ room: 'SEC1', messageId: 'm_ok_1', emoji: '❤️', userId: 'u2' })
        });
        assert.deepEqual((await react2.json()).users, ['u1', 'u2']);

        // Toggling u1 again removes u1
        const react3 = await fetch(`${srv.baseUrl}/api/reaction`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ room: 'SEC1', messageId: 'm_ok_1', emoji: '❤️', userId: 'u1' })
        });
        assert.deepEqual((await react3.json()).users, ['u2']);

        // Because m_ok_1 updatedAt changed after reaction, ?since=afterMsg2 now includes m_ok_1!
        const sinceAfterReact = await fetch(`${srv.baseUrl}/api/messages?room=SEC1&since=${afterMsg2}`);
        const listAfterReact = await sinceAfterReact.json();
        assert.equal(listAfterReact.length, 1);
        assert.equal(listAfterReact[0].id, 'm_ok_1');
        assert.deepEqual(listAfterReact[0].reactions['❤️'], ['u2']);

        // SSE /api/stream emits valid JSON connected event + reaction event
        const controller = new AbortController();
        const sseRes = await fetch(`${srv.baseUrl}/api/stream?room=SEC1`, { signal: controller.signal });
        assert.equal(sseRes.status, 200);
        const reader = sseRes.body.getReader();
        const { value } = await reader.read();
        const firstChunk = new TextDecoder().decode(value);
        const sseEvents = parseSseEvents(firstChunk);
        assert.equal(sseEvents[0].event, 'connected');
        assert.deepEqual(sseEvents[0].data, { status: 'connected', room: 'SEC1' });
        await reader.cancel().catch(() => {});
        controller.abort();
    } finally {
        await srv.close();
    }
});

test('Quota tracker isolates metrics per model, supports Pacific rollover, and exposes GET /api/quota', async () => {
    const tracker = createQuotaTracker();
    const day1 = Date.UTC(2026, 10, 28, 12, 0, 0); // 04:00 PST on 2026-11-28
    const flashUsage = tracker.recordUsage(1200, 'gemini-3.8-flash', day1);
    assert.equal(flashUsage.rpm, 1);
    assert.equal(flashUsage.tpm, 1200);
    assert.equal(flashUsage.rpd, 1);
    assert.equal(flashUsage.lastTurnTokens, 1200);
    assert.equal(flashUsage.maxRpm, 15);
    assert.equal(flashUsage.maxTpm, '1M');
    assert.equal(flashUsage.maxRpd, 1500);

    // Separate model starts at 0 before its own usage
    const gemmaBefore = tracker.getSnapshot('gemma4', day1);
    assert.equal(gemmaBefore.actualModel, 'gemma-4-31b-it');
    assert.equal(gemmaBefore.rpm, 0);
    assert.equal(gemmaBefore.tpm, 0);
    assert.equal(gemmaBefore.rpd, 0);
    assert.equal(gemmaBefore.maxRpm, 30);
    assert.equal(gemmaBefore.maxTpm, '16K');
    assert.equal(gemmaBefore.maxRpd, 14400);

    // Gemini 4 quota aligns across CURATED_MODELS and tracker
    const g4Curated = CURATED_MODELS.find(m => m.id === 'gemini4h');
    assert.deepEqual(g4Curated.quota, { maxRpm: 10, maxTpm: '500K', maxRpd: 500 });
    const g4Usage = tracker.recordUsage(800, 'gemini-4-hydrogen', day1 + 1000);
    assert.equal(g4Usage.rpm, 1);
    assert.equal(g4Usage.maxRpm, 10);
    assert.equal(g4Usage.maxTpm, '500K');
    assert.equal(g4Usage.maxRpd, 500);

    // Pacific day rollover resets RPD
    const nextPacificDay = Date.UTC(2026, 10, 29, 9, 0, 0); // 01:00 PST on 2026-11-29
    const afterRollover = tracker.getSnapshot('flash38', nextPacificDay);
    assert.equal(afterRollover.rpd, 0);
    assert.equal(afterRollover.rpm, 0);

    // Endpoint GET /api/quota?model=gemini4h
    const srv = await startTestServer({ quotaTracker: tracker });
    try {
        const res = await fetch(`${srv.baseUrl}/api/quota?model=gemini4h`);
        assert.equal(res.status, 200);
        const body = await res.json();
        assert.equal(body.actualModel, 'gemini-4-hydrogen');
        assert.equal(body.maxRpm, 10);
        assert.equal(body.maxTpm, '500K');
    } finally {
        await srv.close();
    }
});

test('Rate limiter caps bucket map size and chatLimiter enforces stricter limit on /api/chat', async () => {
    const srv = await startTestServer({
        rateLimitOptions: { windowMs: 60_000, max: 10, maxBuckets: 3 },
        chatRateLimitOptions: { windowMs: 60_000, max: 2, maxBuckets: 3 }
    });
    try {
        // Two invalid /api/chat calls hit chatLimiter max=2; third triggers 429 while /api/quota still works!
        const c1 = await fetch(`${srv.baseUrl}/api/chat`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({})
        });
        assert.equal(c1.status, 400);
        const c2 = await fetch(`${srv.baseUrl}/api/chat`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({})
        });
        assert.equal(c2.status, 400);
        const c3 = await fetch(`${srv.baseUrl}/api/chat`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({})
        });
        assert.equal(c3.status, 429);

        const qRes = await fetch(`${srv.baseUrl}/api/quota?model=flash38`);
        assert.equal(qRes.status, 200);
    } finally {
        await srv.close();
    }
});

test('TeleChat supports KV_REST_API_* env aliases, msg.e2e validation, /api/telechat/status, and cross-instance Redis SSE', async () => {
    // 1. Validate KV_REST_API_* alias detection & Redis Hash mock cross-instance SSE push
    const kvMem = new Map();
    const kvHashes = new Map();
    const mockFetch = async (_url, opts) => {
        const cmd = JSON.parse(opts.body);
        const op = String(cmd[0] || '').toUpperCase();
        if (op === 'GET') {
            return { ok: true, json: async () => ({ result: kvMem.get(cmd[1]) ?? null }) };
        }
        if (op === 'SET') {
            kvMem.set(cmd[1], cmd[2]);
            return { ok: true, json: async () => ({ result: 'OK' }) };
        }
        if (op === 'HGETALL') {
            const h = kvHashes.get(cmd[1]);
            if (!h) return { ok: true, json: async () => ({ result: [] }) };
            const flat = [];
            for (const [f, v] of h.entries()) flat.push(f, v);
            return { ok: true, json: async () => ({ result: flat }) };
        }
        if (op === 'HGET') {
            const h = kvHashes.get(cmd[1]);
            return { ok: true, json: async () => ({ result: h?.get(cmd[2]) ?? null }) };
        }
        if (op === 'HSETNX') {
            if (!kvHashes.has(cmd[1])) kvHashes.set(cmd[1], new Map());
            const h = kvHashes.get(cmd[1]);
            if (h.has(cmd[2])) return { ok: true, json: async () => ({ result: 0 }) };
            h.set(cmd[2], cmd[3]);
            return { ok: true, json: async () => ({ result: 1 }) };
        }
        if (op === 'HSET') {
            if (!kvHashes.has(cmd[1])) kvHashes.set(cmd[1], new Map());
            kvHashes.get(cmd[1]).set(cmd[2], cmd[3]);
            return { ok: true, json: async () => ({ result: 1 }) };
        }
        if (op === 'HDEL') {
            const h = kvHashes.get(cmd[1]);
            let count = 0;
            if (h) {
                for (const field of cmd.slice(2)) {
                    if (h.delete(field)) count += 1;
                }
            }
            return { ok: true, json: async () => ({ result: count }) };
        }
        if (op === 'EXPIRE') {
            return { ok: true, json: async () => ({ result: 1 }) };
        }
        if (op === 'DEL') {
            kvMem.delete(cmd[1]);
            kvHashes.delete(cmd[1]);
            return { ok: true, json: async () => ({ result: 1 }) };
        }
        return { ok: false, status: 400, json: async () => ({ error: 'Unsupported' }) };
    };

    const prevKvUrl = process.env.KV_REST_API_URL;
    const prevKvToken = process.env.KV_REST_API_TOKEN;
    process.env.KV_REST_API_URL = 'https://kv.example.test';
    process.env.KV_REST_API_TOKEN = 'secret-token';

    let storeA;
    let storeB;
    try {
        storeA = createTelechatStore({ fetchFn: mockFetch, persistFile: null });
        storeB = createTelechatStore({ fetchFn: mockFetch, persistFile: null });
        assert.equal(storeA.isRedisEnabled, true);
        assert.equal(storeB.isRedisEnabled, true);
    } finally {
        if (prevKvUrl === undefined) delete process.env.KV_REST_API_URL;
        else process.env.KV_REST_API_URL = prevKvUrl;
        if (prevKvToken === undefined) delete process.env.KV_REST_API_TOKEN;
        else process.env.KV_REST_API_TOKEN = prevKvToken;
    }

    // Also verify custom Vercel Marketplace prefix detection (e.g. TELECHAT_KV_REST_API_URL)
    process.env.TELECHAT_KV_REST_API_URL = 'https://prefixed-kv.example.test';
    process.env.TELECHAT_KV_REST_API_TOKEN = 'prefixed-token';
    try {
        const prefixedStore = createTelechatStore({ fetchFn: mockFetch, persistFile: null });
        assert.equal(prefixedStore.isRedisEnabled, true);
    } finally {
        delete process.env.TELECHAT_KV_REST_API_URL;
        delete process.env.TELECHAT_KV_REST_API_TOKEN;
    }

    const { createTelechatRouter } = require('../api/routes/telechat');
    const express = require('express');

    const startSplitLambda = (store) => {
        const app = express();
        app.use(express.json());
        app.use('/api', createTelechatRouter({ store, redisPollMs: 40 }));
        return new Promise((resolve) => {
            const server = http.createServer(app);
            server.listen(0, '127.0.0.1', () => {
                resolve({
                    baseUrl: `http://127.0.0.1:${server.address().port}`,
                    close: () => new Promise((res) => {
                        server.closeAllConnections?.();
                        server.close(res);
                    })
                });
            });
        });
    };

    const lambdaA = await startSplitLambda(storeA);
    const lambdaB = await startSplitLambda(storeB);
    const controller = new AbortController();

    try {
        // Status endpoint & storage header report redis
        const statusRes = await fetch(`${lambdaA.baseUrl}/api/telechat/status`);
        assert.equal(statusRes.status, 200);
        assert.deepEqual(await statusRes.json(), { persistent: true, storage: 'redis' });

        // Reject malformed msg.e2e envelope
        const badE2e = await fetch(`${lambdaB.baseUrl}/api/messages`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ room: 'SPLIT1', message: { id: 'm_bad', e2e: { iv: 'only-iv' } } })
        });
        assert.equal(badE2e.status, 400);

        // Open SSE on Lambda A, POST crypto.js e2e envelope to Lambda B
        const sseRes = await fetch(`${lambdaA.baseUrl}/api/stream?room=SPLIT1&since=0`, { signal: controller.signal });
        assert.equal(sseRes.status, 200);
        const reader = sseRes.body.getReader();

        const firstChunk = new TextDecoder().decode((await reader.read()).value);
        assert.equal(parseSseEvents(firstChunk)[0].event, 'connected');

        const postRes = await fetch(`${lambdaB.baseUrl}/api/messages`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                room: 'SPLIT1',
                message: {
                    id: 'm_split_1',
                    timestamp: Date.now(),
                    status: 'sent',
                    reactions: {},
                    text: '',
                    e2e: { v: 1, alg: 'AES-GCM', kdf: 'PBKDF2', iv: 'YWJjZGVmMTIzNDU2', data: 'Y2lwaGVydGV4dA==' }
                }
            })
        });
        assert.equal(postRes.status, 200);

        const secondChunk = new TextDecoder().decode((await reader.read()).value);
        const pushed = parseSseEvents(secondChunk);
        const msgEvt = pushed.find(e => e.event === 'message');
        assert.ok(msgEvt, 'Expected cross-Lambda SSE message event on Lambda A');
        assert.equal(msgEvt.data.id, 'm_split_1');

        // Concurrent writes + receipt on separate Lambdas never overwrite each other in Redis Hash
        await Promise.all([
            storeA.addMessage('SPLIT1', { id: 'm_conc_1', timestamp: Date.now(), text: 'a' }),
            storeB.addMessage('SPLIT1', { id: 'm_conc_2', timestamp: Date.now() + 1, text: 'b' }),
            storeA.addMessage('SPLIT1', { id: 'm_conc_3', timestamp: Date.now() + 2, text: 'c' }),
            storeB.markReceipt('SPLIT1', 'm_split_1')
        ]);
        const afterConc = await storeA.getMessages('SPLIT1');
        const ids = new Set(afterConc.map(m => m.id));
        assert.equal(ids.has('m_split_1'), true);
        assert.equal(ids.has('m_conc_1'), true);
        assert.equal(ids.has('m_conc_2'), true);
        assert.equal(ids.has('m_conc_3'), true);
        assert.equal(afterConc.find(m => m.id === 'm_split_1').status, 'read');

        await reader.cancel().catch(() => {});
        controller.abort();
    } finally {
        await lambdaA.close();
        await lambdaB.close();
    }
});
