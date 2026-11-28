/**
 * LRU + TTL chat session store with Vercel cold-start history hydration
 * and memory protection against oversized inlineData Base64 payloads.
 */

const fs = require('fs');
const path = require('path');

const DEFAULT_MAX_SESSIONS = 100;
const DEFAULT_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours
const MAX_STORED_INLINE_DATA_CHARS = 256 * 1024; // 256 KB

function sanitizeParts(parts) {
    if (!Array.isArray(parts)) return [{ text: '' }];
    const clean = [];
    for (const part of parts) {
        if (!part || typeof part !== 'object') continue;
        if (typeof part.text === 'string' && part.text.length > 0) {
            clean.push({ text: part.text });
        } else if (
            part.inlineData
            && typeof part.inlineData.mimeType === 'string'
            && typeof part.inlineData.data === 'string'
        ) {
            clean.push({
                inlineData: {
                    mimeType: part.inlineData.mimeType,
                    data: part.inlineData.data
                }
            });
        }
    }
    return clean.length > 0 ? clean : [{ text: '' }];
}

function sanitizeIncomingHistory(rawHistory) {
    if (!Array.isArray(rawHistory)) return [];
    const result = [];
    for (const turn of rawHistory) {
        if (!turn || typeof turn !== 'object') continue;
        const rawRole = String(turn.role || '').toLowerCase();
        const role = (rawRole === 'model' || rawRole === 'assistant' || rawRole === 'ai')
            ? 'model'
            : 'user';

        if (Array.isArray(turn.parts)) {
            const parts = sanitizeParts(turn.parts);
            const hasContent = parts.some(p => (p.text && p.text.length > 0) || p.inlineData);
            if (hasContent) result.push({ role, parts });
        } else if (typeof turn.text === 'string' && turn.text.trim().length > 0) {
            result.push({ role, parts: [{ text: turn.text }] });
        }
    }
    return result;
}

function stripOversizedInlineData(parts) {
    return parts.map(part => {
        if (part.inlineData && typeof part.inlineData.data === 'string') {
            if (part.inlineData.data.length > MAX_STORED_INLINE_DATA_CHARS) {
                return { text: '[Adjunto multimedia omitido de caché de sesión]' };
            }
            return {
                inlineData: {
                    mimeType: part.inlineData.mimeType,
                    data: part.inlineData.data
                }
            };
        }
        return { text: typeof part.text === 'string' ? part.text : '' };
    });
}

function createSessionStore(options = {}) {
    const maxSessions = Number(options.maxSessions) > 0 ? Number(options.maxSessions) : DEFAULT_MAX_SESSIONS;
    const ttlMs = Number(options.ttlMs) > 0 ? Number(options.ttlMs) : DEFAULT_TTL_MS;
    const persistFile = options.persistFile !== undefined
        ? options.persistFile
        : (process.env.VERCEL ? null : path.join(__dirname, '../../sessions_db.json'));

    const sessions = new Map(); // sessionId -> { history, updatedAt }

    if (persistFile && fs.existsSync(persistFile)) {
        try {
            const raw = JSON.parse(fs.readFileSync(persistFile, 'utf8'));
            if (raw && typeof raw === 'object') {
                const now = Date.now();
                for (const [id, entry] of Object.entries(raw)) {
                    if (Array.isArray(entry)) {
                        sessions.set(id, { history: sanitizeIncomingHistory(entry), updatedAt: now });
                    } else if (entry && Array.isArray(entry.history)) {
                        sessions.set(id, {
                            history: sanitizeIncomingHistory(entry.history),
                            updatedAt: Number(entry.updatedAt) || now
                        });
                    }
                }
                evictOverflow();
            }
        } catch (err) {
            console.error('[sessionStore] Error reading sessions DB:', err.message);
        }
    }

    function evictOverflow(now = Date.now()) {
        for (const [id, entry] of sessions.entries()) {
            if (now - entry.updatedAt > ttlMs) {
                sessions.delete(id);
            }
        }
        while (sessions.size > maxSessions) {
            const oldestKey = sessions.keys().next().value;
            if (oldestKey === undefined) break;
            sessions.delete(oldestKey);
        }
    }

    function saveToDisk() {
        if (!persistFile || process.env.VERCEL) return;
        try {
            const serialized = {};
            for (const [id, entry] of sessions.entries()) {
                serialized[id] = entry;
            }
            fs.writeFileSync(persistFile, JSON.stringify(serialized, null, 2));
        } catch (err) {
            console.error('[sessionStore] Error saving sessions DB:', err.message);
        }
    }

    function getHistory(sessionId, fallbackClientHistory = null, truncateIndex = null) {
        const now = Date.now();
        evictOverflow(now);

        let baseHistory = [];
        if (sessionId && sessions.has(sessionId)) {
            const entry = sessions.get(sessionId);
            // Refresh LRU order
            sessions.delete(sessionId);
            entry.updatedAt = now;
            sessions.set(sessionId, entry);
            baseHistory = entry.history.map(turn => ({
                role: turn.role,
                parts: sanitizeParts(turn.parts)
            }));
        } else if (Array.isArray(fallbackClientHistory) && fallbackClientHistory.length > 0) {
            baseHistory = sanitizeIncomingHistory(fallbackClientHistory);
        }

        if (Number.isInteger(truncateIndex) && truncateIndex >= 0) {
            baseHistory = baseHistory.slice(0, truncateIndex);
        }

        return baseHistory;
    }

    function saveTurn(sessionId, priorHistory, userParts, modelText) {
        const now = Date.now();
        const storedUserParts = stripOversizedInlineData(
            userParts.map(p => {
                if (typeof p === 'string') return { text: p };
                if (p && p.inlineData) {
                    return { inlineData: { mimeType: p.inlineData.mimeType, data: p.inlineData.data } };
                }
                return { text: typeof p?.text === 'string' ? p.text : '' };
            })
        );

        const nextHistory = [
            ...priorHistory.map(turn => ({
                role: turn.role,
                parts: stripOversizedInlineData(sanitizeParts(turn.parts))
            })),
            { role: 'user', parts: storedUserParts },
            { role: 'model', parts: [{ text: modelText }] }
        ];

        if (sessions.has(sessionId)) {
            sessions.delete(sessionId);
        }
        sessions.set(sessionId, { history: nextHistory, updatedAt: now });
        evictOverflow(now);
        saveToDisk();

        return nextHistory;
    }

    function size() {
        return sessions.size;
    }

    return {
        getHistory,
        saveTurn,
        size
    };
}

module.exports = {
    MAX_STORED_INLINE_DATA_CHARS,
    sanitizeIncomingHistory,
    stripOversizedInlineData,
    createSessionStore
};
