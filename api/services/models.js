/**
 * Google AI model routing, capabilities, quota specs, and live catalog lookup.
 */

const DIRECT_GOOGLE_MODEL_RE = /^(gemini-|gemma-|antigravity-|deep-research-)[a-z0-9._-]+$/i;

const CURATED_MODELS_BASE = [
    {
        id: 'flash38',
        model: 'gemini-3.8-flash',
        label: 'Gemini 3.8 Flash',
        group: 'Gemini',
        supportsThinking: true,
        supportsSearch: true
    },
    {
        id: 'gemini4h',
        model: 'gemini-4-hydrogen',
        label: 'Gemini 4 Hydrogen',
        group: 'Gemini 4',
        supportsThinking: true,
        supportsSearch: true
    },
    {
        id: 'gemini4n',
        model: 'gemini-4-neon',
        label: 'Gemini 4 Neon',
        group: 'Gemini 4',
        supportsThinking: true,
        supportsSearch: true
    },
    {
        id: 'gemini4c',
        model: 'gemini-4-carbon',
        label: 'Gemini 4 Carbon',
        group: 'Gemini 4',
        supportsThinking: true,
        supportsSearch: true
    },
    {
        id: 'gemini4a',
        model: 'gemini-4-argon',
        label: 'Gemini 4 Argon',
        group: 'Gemini 4',
        supportsThinking: true,
        supportsSearch: true
    },
    {
        id: 'thinking',
        model: 'gemini-3.8-flash',
        label: 'Reasoning / Thinking',
        group: 'Reasoning',
        supportsThinking: true,
        supportsSearch: true
    },
    {
        id: 'antigravity',
        model: 'antigravity-preview-latest',
        label: 'Antigravity Agent',
        group: 'Agent',
        supportsThinking: true,
        supportsSearch: true
    },
    {
        id: 'gemma26',
        model: 'gemma-4-26b-a4b-it',
        label: 'Gemma 4 26B',
        group: 'Gemma 4',
        supportsThinking: false,
        supportsSearch: false
    },
    {
        id: 'gemma4',
        model: 'gemma-4-31b-it',
        label: 'Gemma 4 31B',
        group: 'Gemma 4',
        supportsThinking: false,
        supportsSearch: false
    }
];

function getQuotaSpecs(modelName) {
    const m = (modelName || '').toLowerCase();
    if (m.includes('gemma')) {
        return { maxRpm: 30, maxTpm: '16K', maxRpd: 14400 };
    }
    if (m.includes('2.5-pro') || m.includes('gemini-4')) {
        return { maxRpm: 10, maxTpm: '500K', maxRpd: 500 };
    }
    return { maxRpm: 15, maxTpm: '1M', maxRpd: 1500 };
}

const CURATED_MODELS = CURATED_MODELS_BASE.map((entry) => ({
    ...entry,
    quota: getQuotaSpecs(entry.model)
}));

function dedupe(list) {
    return Array.from(new Set(list.filter(Boolean)));
}

function getModelCandidates(requestedModel) {
    const raw = typeof requestedModel === 'string' ? requestedModel.trim() : '';
    const m = raw.toLowerCase();

    switch (m) {
        case 'flash38':
        case 'flash3':
        case 'flash':
            return ['gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-2.5-flash', 'gemini-2.0-flash'];
        case 'gemini4h':
        case 'gemini-4-hydrogen':
            return ['gemini-4-hydrogen', 'gemini-3.8-flash', 'gemini-2.5-flash'];
        case 'gemini4n':
        case 'gemini-4-neon':
            return ['gemini-4-neon', 'gemini-4-hydrogen', 'gemini-3.8-flash'];
        case 'gemini4c':
        case 'gemini-4-carbon':
            return ['gemini-4-carbon', 'gemini-4-hydrogen', 'gemini-3.8-flash'];
        case 'gemini4a':
        case 'gemini-4-argon':
            return ['gemini-4-argon', 'gemini-4-hydrogen', 'gemini-3.8-flash'];
        case 'thinking':
            return ['gemini-3.8-flash', 'gemini-2.5-pro', 'gemini-2.5-flash'];
        case 'antigravity':
        case 'agent':
            return ['antigravity-preview-latest', 'gemini-3.8-flash', 'gemini-2.5-flash'];
        case 'gemma26':
        case 'gemma-26b':
            return ['gemma-4-26b-a4b-it', 'gemma-4-31b-it', 'gemini-2.5-flash-lite'];
        case 'gemma4':
        case 'gemma-31b':
            return ['gemma-4-31b-it', 'gemma-4-26b-a4b-it', 'gemini-2.5-flash'];
        default:
            if (DIRECT_GOOGLE_MODEL_RE.test(raw)) {
                return dedupe([raw, 'gemini-3.8-flash', 'gemini-2.5-flash']);
            }
            return ['gemini-3.8-flash', 'gemini-2.5-flash', 'gemini-2.0-flash'];
    }
}

function supportsNativeThinking(modelName) {
    const m = (modelName || '').toLowerCase();
    return (
        m.startsWith('gemini-2.5')
        || m.startsWith('gemini-3')
        || m.startsWith('gemini-4')
        || m.startsWith('antigravity')
    );
}

function supportsGoogleSearch(modelName) {
    const m = (modelName || '').toLowerCase();
    return !m.startsWith('gemma-');
}

async function fetchGoogleModels(apiKey, fetchFn = fetch) {
    if (!apiKey) {
        const err = new Error('GEMINI_API_KEY_MISSING');
        err.statusCode = 503;
        throw err;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
        const resp = await fetchFn(
            `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey)}`,
            { signal: controller.signal }
        );
        if (!resp.ok) {
            const err = new Error(`UPSTREAM_HTTP_${resp.status}`);
            err.statusCode = 502;
            throw err;
        }
        const data = await resp.json();
        const models = (data.models || [])
            .filter(m => Array.isArray(m.supportedGenerationMethods) && m.supportedGenerationMethods.includes('generateContent'))
            .map(m => ({
                name: String(m.name || '').replace(/^models\//, ''),
                displayName: m.displayName || String(m.name || '').replace(/^models\//, '')
            }));

        return {
            count: models.length,
            models,
            curated: CURATED_MODELS
        };
    } finally {
        clearTimeout(timer);
    }
}

module.exports = {
    CURATED_MODELS,
    DIRECT_GOOGLE_MODEL_RE,
    getModelCandidates,
    supportsNativeThinking,
    supportsGoogleSearch,
    getQuotaSpecs,
    fetchGoogleModels
};
