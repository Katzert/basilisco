const express = require('express');
const cors = require('cors');
const dotenv = require('dotenv');
const path = require('path');
const { GoogleGenerativeAI } = require('@google/generative-ai');

const { createRateLimiter } = require('./middleware/rateLimit');
const { fetchGoogleModels, CURATED_MODELS } = require('./services/models');
const { createQuotaTracker } = require('./services/quota');
const { createSessionStore } = require('./services/sessionStore');
const { createTelechatStore } = require('./services/telechatStore');
const { createChatRouter } = require('./routes/chat');
const { createTelechatRouter } = require('./routes/telechat');

dotenv.config();

function buildCorsOptions() {
    const configured = (process.env.ALLOWED_ORIGINS || '')
        .split(',')
        .map(s => s.trim())
        .filter(Boolean);

    return {
        origin(origin, callback) {
            if (!origin) return callback(null, true);
            if (configured.length > 0) {
                return callback(null, configured.includes(origin));
            }
            const isLocal = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin);
            const isVercel = /^https:\/\/[a-z0-9-]+\.vercel\.app$/i.test(origin);
            return callback(null, isLocal || isVercel);
        },
        credentials: false
    };
}

function createApp(options = {}) {
    const app = express();
    const publicDir = path.join(__dirname, '../public');

    const genAI = options.genAI || new GoogleGenerativeAI(process.env.GEMINI_API_KEY || '');
    const sessionStore = options.sessionStore || createSessionStore();
    const quotaTracker = options.quotaTracker || createQuotaTracker();
    const telechatStore = options.telechatStore || createTelechatStore();
    const modelsFetcher = options.modelsFetcher || (() => fetchGoogleModels(process.env.GEMINI_API_KEY));

    app.use(cors(buildCorsOptions()));
    app.use(express.json({
        limit: '10mb',
        verify: (req, _res, buf) => {
            req.rawBodyLength = buf.length;
        }
    }));
    app.use(express.urlencoded({ limit: '10mb', extended: true }));
    app.use(express.static(publicDir));

    const apiLimiter = createRateLimiter(options.rateLimitOptions || {
        windowMs: 60_000,
        max: 120,
        skip: (req) => req.path === '/stream'
    });
    const chatLimiter = createRateLimiter(options.chatRateLimitOptions || {
        windowMs: 60_000,
        max: options.rateLimitOptions?.max || 30
    });
    app.use('/api', apiLimiter);
    app.use('/api/chat', chatLimiter);

    app.get('/', (req, res) => {
        const host = req.headers.host || '';
        if (/^(chat|telechat|telegram)\./i.test(host)) {
            return res.sendFile(path.join(publicDir, 'telechat/index.html'));
        }
        return res.redirect('/index.html');
    });

    app.get(['/telechat', '/telechat/*', '/telegram', '/telegram/*'], (req, res) => {
        if (req.path === '/telechat' || req.path === '/telegram') {
            const qs = req.url.includes('?') ? req.url.slice(req.url.indexOf('?')) : '';
            return res.redirect(301, `${req.path}/${qs}`);
        }
        const subPath = req.params[0] || '';
        if (subPath && /\.(css|js|json|svg|png|webp|ico)$/i.test(subPath)) {
            return res.sendFile(path.join(publicDir, 'telechat', subPath));
        }
        return res.sendFile(path.join(publicDir, 'telechat/index.html'));
    });

    app.get('/api/models', async (_req, res) => {
        try {
            const catalog = await modelsFetcher();
            return res.json(catalog);
        } catch (err) {
            if (err.statusCode === 503) {
                return res.json({ count: 0, models: [], curated: CURATED_MODELS, live: false });
            }
            console.error('[models] Failed to load model catalog:', err.message);
            return res.status(err.statusCode || 502).json({
                error: 'No se pudo obtener el catálogo de modelos en este momento.',
                curated: CURATED_MODELS
            });
        }
    });

    app.get('/api/quota', (req, res) => {
        const model = typeof req.query.model === 'string' ? req.query.model : null;
        return res.json(quotaTracker.getSnapshot(model));
    });

    app.use('/api', createChatRouter({ genAI, sessionStore, quotaTracker }));
    app.use('/api', createTelechatRouter({ store: telechatStore }));

    app.use((err, _req, res, next) => {
        if (!err) return next();
        if (err.type === 'entity.too.large' || err.status === 413) {
            return res.status(413).json({ error: 'El payload supera el tamaño máximo permitido.' });
        }
        if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
            return res.status(400).json({ error: 'JSON malformado en el cuerpo de la petición.' });
        }
        return res.status(500).json({ error: 'Error interno del servidor.' });
    });

    return app;
}

const app = createApp();
app.createApp = createApp;

if (require.main === module) {
    const port = process.env.PORT || 3000;
    app.listen(port, () => {
        console.log(`Basilisco server running on http://localhost:${port}`);
    });
}

module.exports = app;
