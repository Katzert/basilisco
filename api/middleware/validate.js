/**
 * Request schema, type, size, and XSS payload validation middlewares.
 */

const MAX_TELECHAT_BYTES = Math.floor(3.5 * 1024 * 1024); // 3.5 MB (Vercel safe ceiling)
const MAX_CHAT_MESSAGE_CHARS = 200_000;
const MAX_MEDIA_PARTS = 10;
const MAX_HISTORY_TURNS = 100;

const VALID_HEX_COLOR = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;
const VALID_DATA_URL = /^data:(image\/(png|jpeg|webp|gif)|audio\/[a-z0-9.+-]+(?:;[a-z0-9=._-]+)*|application\/pdf);base64,[A-Za-z0-9+/=]+$/i;
const VALID_ROOM = /^[A-Z0-9_-]{1,64}$/;
const VALID_MSG_ID = /^[A-Za-z0-9_.-]{1,128}$/;
const VALID_SESSION_ID = /^[A-Za-z0-9_.-]{1,128}$/;

function isPlainObject(val) {
    return val !== null && typeof val === 'object' && !Array.isArray(val);
}

function isValidEncryptedBlob(obj) {
    return isPlainObject(obj)
        && typeof obj.iv === 'string' && obj.iv.length > 0 && obj.iv.length <= 512
        && typeof obj.data === 'string' && obj.data.length > 0;
}

function isValidBooleanLike(val) {
    return val === undefined || typeof val === 'boolean' || val === 'true' || val === 'false';
}

function normalizeRoomCode(raw) {
    if (raw === undefined || raw === null || raw === '') return 'TELE-CHAT';
    if (typeof raw !== 'string') return null;
    const normalized = raw.trim().toUpperCase().replace(/\s+/g, '-');
    return VALID_ROOM.test(normalized) ? normalized : null;
}

function validateChatRequest(req, res, next) {
    if (!isPlainObject(req.body)) {
        return res.status(400).json({ error: 'El cuerpo de la petición debe ser un objeto JSON.' });
    }

    const {
        message,
        interaction_id,
        model,
        use_search,
        use_thinking,
        stream,
        truncate_history_at_index,
        media_parts,
        skill_id,
        strict_mode,
        history
    } = req.body;

    if (message !== undefined && message !== null && typeof message !== 'string') {
        return res.status(400).json({ error: 'El campo "message" debe ser una cadena de texto.' });
    }
    if (typeof message === 'string' && message.length > MAX_CHAT_MESSAGE_CHARS) {
        return res.status(413).json({ error: 'El mensaje excede el tamaño máximo permitido.' });
    }

    const hasText = typeof message === 'string' && message.trim().length > 0;
    const hasMedia = Array.isArray(media_parts) && media_parts.length > 0;
    if (!hasText && !hasMedia) {
        return res.status(400).json({ error: 'Se requiere "message" o al menos un elemento en "media_parts".' });
    }

    if (interaction_id !== undefined && interaction_id !== null && interaction_id !== '') {
        if (typeof interaction_id !== 'string' || !VALID_SESSION_ID.test(interaction_id)) {
            return res.status(400).json({ error: 'El campo "interaction_id" no tiene un formato válido.' });
        }
    }

    if (model !== undefined && model !== null) {
        if (typeof model !== 'string' || model.length > 100) {
            return res.status(400).json({ error: 'El campo "model" debe ser una cadena válida.' });
        }
    }

    if (skill_id !== undefined && skill_id !== null) {
        if (typeof skill_id !== 'string' || skill_id.length > 100) {
            return res.status(400).json({ error: 'El campo "skill_id" debe ser una cadena válida.' });
        }
    }

    if (!isValidBooleanLike(use_search) || !isValidBooleanLike(use_thinking) || !isValidBooleanLike(stream) || !isValidBooleanLike(strict_mode)) {
        return res.status(400).json({ error: 'Los indicadores booleanos deben ser true o false.' });
    }

    if (truncate_history_at_index !== undefined && truncate_history_at_index !== null) {
        if (!Number.isInteger(truncate_history_at_index) || truncate_history_at_index < 0) {
            return res.status(400).json({ error: 'El campo "truncate_history_at_index" debe ser un entero >= 0.' });
        }
    }

    if (media_parts !== undefined && media_parts !== null) {
        if (!Array.isArray(media_parts) || media_parts.length > MAX_MEDIA_PARTS) {
            return res.status(400).json({ error: `El campo "media_parts" debe ser un arreglo de hasta ${MAX_MEDIA_PARTS} elementos.` });
        }
        for (const part of media_parts) {
            if (!isPlainObject(part)) {
                return res.status(400).json({ error: 'Cada elemento de "media_parts" debe ser un objeto válido.' });
            }
            const hasInline = isPlainObject(part.inlineData)
                && typeof part.inlineData.mimeType === 'string'
                && typeof part.inlineData.data === 'string'
                && part.inlineData.mimeType.length > 0
                && part.inlineData.data.length > 0;
            const hasPartText = typeof part.text === 'string';
            if (!hasInline && !hasPartText) {
                return res.status(400).json({ error: 'Cada media_part debe incluir "inlineData" o "text".' });
            }
        }
    }

    if (history !== undefined && history !== null) {
        if (!Array.isArray(history) || history.length > MAX_HISTORY_TURNS) {
            return res.status(400).json({ error: `El campo "history" debe ser un arreglo de hasta ${MAX_HISTORY_TURNS} turnos.` });
        }
        for (const turn of history) {
            if (!isPlainObject(turn) || typeof turn.role !== 'string') {
                return res.status(400).json({ error: 'Cada turno en "history" debe incluir "role".' });
            }
            if (turn.text !== undefined && typeof turn.text !== 'string') {
                return res.status(400).json({ error: 'El campo "text" en "history" debe ser cadena.' });
            }
            if (turn.parts !== undefined && !Array.isArray(turn.parts)) {
                return res.status(400).json({ error: 'El campo "parts" en "history" debe ser arreglo.' });
            }
        }
    }

    return next();
}

function validateRoomQuery(req, res, next) {
    const room = normalizeRoomCode(req.query.room);
    if (!room) {
        return res.status(400).json({ error: 'Código de sala inválido.' });
    }
    req.telechatRoom = room;

    if (req.query.since !== undefined && req.query.since !== '') {
        const since = Number(req.query.since);
        if (!Number.isFinite(since) || since < 0) {
            return res.status(400).json({ error: 'El parámetro "since" debe ser un número >= 0.' });
        }
        req.telechatSince = since;
    } else {
        req.telechatSince = 0;
    }

    return next();
}

function validateTelechatPost(req, res, next) {
    if (!isPlainObject(req.body)) {
        return res.status(400).json({ error: 'Payload inválido.' });
    }

    const approxBytes = typeof req.rawBodyLength === 'number'
        ? req.rawBodyLength
        : Buffer.byteLength(JSON.stringify(req.body), 'utf8');

    if (approxBytes > MAX_TELECHAT_BYTES) {
        return res.status(413).json({ error: 'El payload excede el límite de 3.5 MB.' });
    }

    const room = normalizeRoomCode(req.body.room);
    if (!room) {
        return res.status(400).json({ error: 'Código de sala inválido.' });
    }

    const msg = req.body.message;
    if (!isPlainObject(msg) || typeof msg.id !== 'string' || !VALID_MSG_ID.test(msg.id)) {
        return res.status(400).json({ error: 'El mensaje debe incluir un "id" válido.' });
    }

    if (msg.senderColor !== undefined && msg.senderColor !== null && msg.senderColor !== '') {
        if (typeof msg.senderColor !== 'string' || !VALID_HEX_COLOR.test(msg.senderColor)) {
            return res.status(400).json({ error: 'El color del remitente debe ser un hexadecimal válido (#RGB o #RRGGBB).' });
        }
    }

    if (msg.text !== undefined && msg.text !== null && typeof msg.text !== 'string') {
        return res.status(400).json({ error: 'El texto del mensaje debe ser una cadena.' });
    }

    if (msg.encrypted !== undefined && msg.encrypted !== null && !isValidEncryptedBlob(msg.encrypted)) {
        return res.status(400).json({ error: 'El bloque cifrado E2E del mensaje no es válido.' });
    }

    if (msg.e2e !== undefined && msg.e2e !== null && !isValidEncryptedBlob(msg.e2e)) {
        return res.status(400).json({ error: 'El sobre cifrado E2E del mensaje no es válido.' });
    }

    if (msg.attachment !== undefined && msg.attachment !== null) {
        if (!isPlainObject(msg.attachment)) {
            return res.status(400).json({ error: 'El adjunto del mensaje debe ser un objeto.' });
        }
        const { dataUrl } = msg.attachment;
        if (dataUrl !== undefined && dataUrl !== null) {
            const validPlainDataUrl = typeof dataUrl === 'string' && VALID_DATA_URL.test(dataUrl);
            const validEncryptedDataUrl = isValidEncryptedBlob(dataUrl);
            if (!validPlainDataUrl && !validEncryptedDataUrl) {
                return res.status(400).json({ error: 'Formato de attachment.dataUrl no permitido o inseguro.' });
            }
        }
    }

    req.telechatRoom = room;
    return next();
}

function validateReactionRequest(req, res, next) {
    if (!isPlainObject(req.body)) {
        return res.status(400).json({ error: 'Payload inválido.' });
    }

    const room = normalizeRoomCode(req.body.room);
    if (!room) {
        return res.status(400).json({ error: 'Código de sala inválido.' });
    }

    const { messageId, emoji, userId } = req.body;
    if (typeof messageId !== 'string' || !VALID_MSG_ID.test(messageId)) {
        return res.status(400).json({ error: 'El campo "messageId" es inválido.' });
    }
    if (typeof emoji !== 'string' || emoji.trim().length === 0 || emoji.length > 32) {
        return res.status(400).json({ error: 'El campo "emoji" es inválido.' });
    }
    if (userId !== undefined && userId !== null && (typeof userId !== 'string' || userId.length > 128)) {
        return res.status(400).json({ error: 'El campo "userId" es inválido.' });
    }

    req.telechatRoom = room;
    return next();
}

function validateReceiptRequest(req, res, next) {
    if (!isPlainObject(req.body)) {
        return res.status(400).json({ error: 'Payload inválido.' });
    }

    const room = normalizeRoomCode(req.body.room);
    if (!room) {
        return res.status(400).json({ error: 'Código de sala inválido.' });
    }

    if (typeof req.body.messageId !== 'string' || !VALID_MSG_ID.test(req.body.messageId)) {
        return res.status(400).json({ error: 'El campo "messageId" es inválido.' });
    }

    req.telechatRoom = room;
    return next();
}

function validateClearRequest(req, res, next) {
    if (!isPlainObject(req.body)) {
        return res.status(400).json({ error: 'Payload inválido.' });
    }

    const room = normalizeRoomCode(req.body.room);
    if (!room) {
        return res.status(400).json({ error: 'Código de sala inválido.' });
    }

    req.telechatRoom = room;
    return next();
}

module.exports = {
    MAX_TELECHAT_BYTES,
    VALID_HEX_COLOR,
    VALID_DATA_URL,
    VALID_ROOM,
    VALID_MSG_ID,
    isValidEncryptedBlob,
    normalizeRoomCode,
    validateChatRequest,
    validateRoomQuery,
    validateTelechatPost,
    validateReactionRequest,
    validateReceiptRequest,
    validateClearRequest
};
