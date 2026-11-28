/**
 * Async TeleChat room store with optional Upstash Redis REST backend
 * and local in-memory + JSON file fallback.
 */

const fs = require('fs');
const path = require('path');

const MAX_MESSAGES_PER_ROOM = 200;
const REDIS_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days

function findRedisEnvPair(env = process.env) {
    if (env.UPSTASH_REDIS_REST_URL && env.UPSTASH_REDIS_REST_TOKEN) {
        return { url: env.UPSTASH_REDIS_REST_URL, token: env.UPSTASH_REDIS_REST_TOKEN };
    }
    if (env.KV_REST_API_URL && env.KV_REST_API_TOKEN) {
        return { url: env.KV_REST_API_URL, token: env.KV_REST_API_TOKEN };
    }
    // Support Vercel Marketplace custom integration prefixes (e.g. TELECHAT_KV_REST_API_URL / *_REDIS_REST_URL)
    for (const key of Object.keys(env)) {
        if (key.endsWith('_REST_API_URL') && env[key]) {
            const tokenKey = key.slice(0, -'_URL'.length) + '_TOKEN';
            if (env[tokenKey]) {
                return { url: env[key], token: env[tokenKey] };
            }
        }
        if (key.endsWith('_REDIS_REST_URL') && env[key]) {
            const tokenKey = key.slice(0, -'_URL'.length) + '_TOKEN';
            if (env[tokenKey]) {
                return { url: env[key], token: env[tokenKey] };
            }
        }
    }
    return { url: '', token: '' };
}

function createTelechatStore(options = {}) {
    const detected = findRedisEnvPair(process.env);
    const upstashUrl = options.upstashUrl ?? detected.url;
    const upstashToken = options.upstashToken ?? detected.token;
    const fetchFn = options.fetchFn || fetch;
    const useRedis = Boolean(upstashUrl && upstashToken);

    const persistFile = options.persistFile !== undefined
        ? options.persistFile
        : (process.env.VERCEL ? null : path.join(__dirname, '../../chat_memory.json'));

    let rooms = {};
    let saveTimer = null;

    if (!useRedis && persistFile && fs.existsSync(persistFile)) {
        try {
            const raw = fs.readFileSync(persistFile, 'utf8');
            const parsed = JSON.parse(raw);
            if (parsed && typeof parsed === 'object') {
                rooms = parsed;
            }
        } catch (err) {
            console.error('[telechatStore] Error reading chat_memory.json:', err.message);
            rooms = {};
        }
    }

    function scheduleSave() {
        if (useRedis || !persistFile || process.env.VERCEL) return;
        if (saveTimer) clearTimeout(saveTimer);
        saveTimer = setTimeout(() => {
            fs.writeFile(persistFile, JSON.stringify(rooms, null, 2), 'utf8', (err) => {
                if (err) console.error('[telechatStore] Error saving chat_memory.json:', err.message);
            });
            saveTimer = null;
        }, 400);
        if (saveTimer.unref) saveTimer.unref();
    }

    async function redisCommand(commandArgs) {
        const res = await fetchFn(upstashUrl, {
            method: 'POST',
            headers: {
                Authorization: `Bearer ${upstashToken}`,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(commandArgs)
        });
        if (!res.ok) {
            throw new Error(`Upstash Redis HTTP ${res.status}`);
        }
        const data = await res.json();
        if (data.error) {
            throw new Error(data.error);
        }
        return data.result;
    }

    async function readRoom(room) {
        if (useRedis) {
            const raw = await redisCommand(['GET', `telechat:room:${room}`]);
            if (!raw) return [];
            try {
                const parsed = JSON.parse(raw);
                return Array.isArray(parsed) ? parsed : [];
            } catch {
                return [];
            }
        }
        return Array.isArray(rooms[room]) ? rooms[room] : [];
    }

    async function writeRoom(room, messages) {
        const trimmed = messages.slice(-MAX_MESSAGES_PER_ROOM);
        if (useRedis) {
            await redisCommand(['SET', `telechat:room:${room}`, JSON.stringify(trimmed), 'EX', String(REDIS_TTL_SECONDS)]);
            return;
        }
        rooms[room] = trimmed;
        scheduleSave();
    }

    async function getMessages(room, since = 0) {
        const list = await readRoom(room);
        if (since > 0) {
            return list.filter(m => (Number(m.timestamp) || 0) > since || (Number(m.updatedAt) || 0) > since);
        }
        return list;
    }

    async function addMessage(room, msg) {
        const list = await readRoom(room);
        if (list.some(m => m.id === msg.id)) {
            return { added: false, message: null };
        }
        const now = Date.now();
        const storedMsg = {
            ...msg,
            timestamp: Number(msg.timestamp) || now,
            updatedAt: now
        };
        list.push(storedMsg);
        await writeRoom(room, list);
        return { added: true, message: storedMsg };
    }

    async function toggleReaction(room, messageId, emoji, userId) {
        const list = await readRoom(room);
        const target = list.find(m => m.id === messageId);
        if (!target) {
            return { found: false, messageId, emoji, users: [] };
        }

        target.reactions = target.reactions && typeof target.reactions === 'object' ? target.reactions : {};
        const current = Array.isArray(target.reactions[emoji]) ? [...target.reactions[emoji]] : [];
        const existingIdx = current.indexOf(userId);

        if (existingIdx >= 0) {
            current.splice(existingIdx, 1);
        } else {
            current.push(userId);
        }

        if (current.length > 0) {
            target.reactions[emoji] = current;
        } else {
            delete target.reactions[emoji];
        }

        const updatedAt = Date.now();
        target.updatedAt = updatedAt;
        await writeRoom(room, list);

        return {
            found: true,
            messageId,
            emoji,
            users: current,
            updatedAt
        };
    }

    async function markReceipt(room, messageId) {
        const list = await readRoom(room);
        const target = list.find(m => m.id === messageId);
        if (!target || target.status === 'read') {
            return { updated: false };
        }
        target.status = 'read';
        target.updatedAt = Date.now();
        await writeRoom(room, list);
        return { updated: true, messageId, updatedAt: target.updatedAt };
    }

    async function clearRoom(room) {
        if (useRedis) {
            await redisCommand(['DEL', `telechat:room:${room}`]);
            return;
        }
        rooms[room] = [];
        scheduleSave();
    }

    return {
        isRedisEnabled: useRedis,
        getMessages,
        addMessage,
        toggleReaction,
        markReceipt,
        clearRoom
    };
}

module.exports = {
    MAX_MESSAGES_PER_ROOM,
    createTelechatStore
};
