/**
 * Per-model RPM / TPM / RPD quota tracker with 60s sliding window and
 * America/Los_Angeles day rollover (matching Google AI Studio quota resets).
 */

const { getQuotaSpecs, getModelCandidates } = require('./models');

const WINDOW_MS = 60_000;
const PACIFIC_FORMATTER = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Los_Angeles',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
});

function getPacificDateKey(now = Date.now()) {
    return PACIFIC_FORMATTER.format(new Date(now));
}

function createQuotaTracker() {
    let currentDayKey = getPacificDateKey();
    const byModel = new Map();

    function ensureDayRollover(now) {
        const todayKey = getPacificDateKey(now);
        if (todayKey !== currentDayKey) {
            currentDayKey = todayKey;
            for (const entry of byModel.values()) {
                entry.rpd = 0;
            }
        }
    }

    function getOrCreateBucket(modelKey) {
        let bucket = byModel.get(modelKey);
        if (!bucket) {
            bucket = { log: [], rpd: 0, lastTurnTokens: 0 };
            byModel.set(modelKey, bucket);
        }
        return bucket;
    }

    function pruneBucket(bucket, now) {
        const cutoff = now - WINDOW_MS;
        bucket.log = bucket.log.filter(item => item.timestamp >= cutoff);
    }

    function formatBucketSnapshot(modelKey, bucket) {
        const specs = getQuotaSpecs(modelKey);
        const rpm = bucket.log.length;
        const tpm = bucket.log.reduce((sum, item) => sum + item.tokens, 0);
        return {
            rpm,
            tpm,
            rpd: bucket.rpd,
            lastTurnTokens: bucket.lastTurnTokens,
            maxRpm: specs.maxRpm,
            maxTpm: specs.maxTpm,
            maxRpd: specs.maxRpd,
            actualModel: modelKey,
            dayKey: currentDayKey
        };
    }

    function recordUsage(totalTokens, actualModel, now = Date.now()) {
        ensureDayRollover(now);
        const modelKey = (actualModel || 'gemini-3.8-flash').trim();
        const bucket = getOrCreateBucket(modelKey);
        pruneBucket(bucket, now);

        const safeTokens = Number.isFinite(Number(totalTokens)) && Number(totalTokens) > 0
            ? Number(totalTokens)
            : 0;

        bucket.rpd += 1;
        bucket.lastTurnTokens = safeTokens;
        bucket.log.push({ timestamp: now, tokens: safeTokens });

        return formatBucketSnapshot(modelKey, bucket);
    }

    function getSnapshot(requestedModel = null, now = Date.now()) {
        ensureDayRollover(now);

        if (requestedModel && typeof requestedModel === 'string') {
            const canonical = getModelCandidates(requestedModel)[0];
            const bucket = byModel.get(canonical);
            if (!bucket) {
                return formatBucketSnapshot(canonical, { log: [], rpd: 0, lastTurnTokens: 0 });
            }
            pruneBucket(bucket, now);
            return formatBucketSnapshot(canonical, bucket);
        }

        const models = {};
        let totalRpd = 0;
        let totalRpm = 0;
        let totalTpm = 0;
        for (const [key, bucket] of byModel.entries()) {
            pruneBucket(bucket, now);
            const snap = formatBucketSnapshot(key, bucket);
            models[key] = snap;
            totalRpd += snap.rpd;
            totalRpm += snap.rpm;
            totalTpm += snap.tpm;
        }
        return {
            dayKey: currentDayKey,
            totalRpm,
            totalTpm,
            totalRpd,
            models
        };
    }

    return {
        recordUsage,
        getSnapshot
    };
}

module.exports = {
    createQuotaTracker,
    getPacificDateKey
};
