/**
 * TeleChat real-time SSE, message sync (?since=), reactions, receipts, and clear routes.
 */

const crypto = require('crypto');
const express = require('express');
const zlib = require('zlib');
const {
    validateRoomQuery,
    validateTelechatPost,
    validateReactionRequest,
    validateReceiptRequest,
    validateClearRequest
} = require('../middleware/validate');

function deriveFallbackUserId(req) {
    const raw = `${req.ip || 'local'}|${req.headers['user-agent'] || ''}`;
    return 'anon_' + crypto.createHash('sha256').update(raw).digest('hex').slice(0, 12);
}

function createTelechatRouter({ store }) {
    const router = express.Router();
    const sseClients = new Map(); // roomCode -> Set<Response>

    function broadcast(roomCode, eventType, data) {
        const clients = sseClients.get(roomCode);
        if (!clients || clients.size === 0) return;
        const payload = `event: ${eventType}\ndata: ${JSON.stringify(data)}\n\n`;
        for (const clientRes of clients) {
            try {
                clientRes.write(payload);
            } catch {
                clients.delete(clientRes);
            }
        }
    }

    const keepaliveTimer = setInterval(() => {
        for (const [room, clients] of sseClients.entries()) {
            for (const clientRes of clients) {
                try {
                    clientRes.write(': keepalive\n\n');
                } catch {
                    clients.delete(clientRes);
                }
            }
            if (clients.size === 0) sseClients.delete(room);
        }
    }, 25_000);
    if (keepaliveTimer.unref) keepaliveTimer.unref();

    router.get('/stream', validateRoomQuery, (req, res) => {
        const room = req.telechatRoom;

        res.writeHead(200, {
            'Content-Type': 'text/event-stream; charset=utf-8',
            'Cache-Control': 'no-cache, no-transform',
            'Connection': 'keep-alive',
            'X-Accel-Buffering': 'no'
        });

        res.write(`event: connected\ndata: ${JSON.stringify({ status: 'connected', room })}\n\n`);

        if (!sseClients.has(room)) {
            sseClients.set(room, new Set());
        }
        const roomClients = sseClients.get(room);
        roomClients.add(res);

        res.on('close', () => {
            roomClients.delete(res);
            if (roomClients.size === 0) sseClients.delete(room);
        });
    });

    router.get('/messages', validateRoomQuery, async (req, res) => {
        try {
            const messages = await store.getMessages(req.telechatRoom, req.telechatSince);
            const jsonStr = JSON.stringify(messages);
            const acceptEncoding = req.headers['accept-encoding'] || '';

            if (acceptEncoding.includes('gzip') && jsonStr.length > 512) {
                return zlib.gzip(Buffer.from(jsonStr), (err, zipped) => {
                    if (err) {
                        res.setHeader('Content-Type', 'application/json');
                        return res.send(jsonStr);
                    }
                    res.writeHead(200, {
                        'Content-Type': 'application/json',
                        'Content-Encoding': 'gzip',
                        'Cache-Control': 'no-cache'
                    });
                    return res.end(zipped);
                });
            }

            res.setHeader('Content-Type', 'application/json');
            res.setHeader('Cache-Control', 'no-cache');
            return res.send(jsonStr);
        } catch {
            return res.status(500).json({ error: 'Error al recuperar mensajes de la sala.' });
        }
    });

    router.post('/messages', validateTelechatPost, async (req, res) => {
        try {
            const room = req.telechatRoom;
            const result = await store.addMessage(room, req.body.message);
            if (result.added && result.message) {
                broadcast(room, 'message', result.message);
            }
            return res.json({ success: true });
        } catch {
            return res.status(500).json({ error: 'Error al guardar el mensaje.' });
        }
    });

    router.post('/reaction', validateReactionRequest, async (req, res) => {
        try {
            const room = req.telechatRoom;
            const { messageId, emoji } = req.body;
            const userId = (typeof req.body.userId === 'string' && req.body.userId.trim())
                ? req.body.userId.trim()
                : deriveFallbackUserId(req);

            const result = await store.toggleReaction(room, messageId, emoji, userId);
            if (result.found) {
                broadcast(room, 'reaction', {
                    messageId: result.messageId,
                    emoji: result.emoji,
                    users: result.users
                });
            }

            return res.json({
                success: true,
                messageId,
                emoji,
                users: result.users
            });
        } catch {
            return res.status(500).json({ error: 'Error al actualizar la reacción.' });
        }
    });

    router.post('/receipt', validateReceiptRequest, async (req, res) => {
        try {
            const room = req.telechatRoom;
            const { messageId } = req.body;
            const result = await store.markReceipt(room, messageId);
            if (result.updated) {
                broadcast(room, 'receipt', { messageId });
            }
            return res.json({ success: true });
        } catch {
            return res.status(500).json({ error: 'Error al confirmar lectura.' });
        }
    });

    router.post('/clear', validateClearRequest, async (req, res) => {
        try {
            const room = req.telechatRoom;
            await store.clearRoom(room);
            broadcast(room, 'clear', { room });
            return res.json({ success: true });
        } catch {
            return res.status(500).json({ error: 'Error al limpiar la sala.' });
        }
    });

    return router;
}

module.exports = {
    createTelechatRouter
};
