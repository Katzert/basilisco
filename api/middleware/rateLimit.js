/**
 * Soft in-memory per-IP rate limiter for API endpoints.
 */

const DEFAULT_WINDOW_MS = 60_000;
const DEFAULT_MAX_REQUESTS = 120;
const DEFAULT_MAX_BUCKETS = 5000;

function extractClientIp(req) {
    const forwarded = req.headers['x-forwarded-for'];
    if (typeof forwarded === 'string' && forwarded.length > 0) {
        return forwarded.split(',')[0].trim();
    }
    return req.ip || req.socket?.remoteAddress || 'unknown';
}

function createRateLimiter(options = {}) {
    const windowMs = Number(options.windowMs) > 0 ? Number(options.windowMs) : DEFAULT_WINDOW_MS;
    const max = Number(options.max) > 0 ? Number(options.max) : DEFAULT_MAX_REQUESTS;
    const maxBuckets = Number(options.maxBuckets) > 0 ? Number(options.maxBuckets) : DEFAULT_MAX_BUCKETS;
    const skip = typeof options.skip === 'function' ? options.skip : null;
    const buckets = new Map();

    const cleanupTimer = setInterval(() => {
        const now = Date.now();
        for (const [key, entry] of buckets.entries()) {
            if (now >= entry.resetAt) {
                buckets.delete(key);
            }
        }
    }, windowMs);
    if (cleanupTimer.unref) cleanupTimer.unref();

    return function rateLimitMiddleware(req, res, next) {
        if (skip && skip(req)) {
            return next();
        }

        const now = Date.now();
        const ip = extractClientIp(req);
        let entry = buckets.get(ip);

        if (!entry || now >= entry.resetAt) {
            if (!entry && buckets.size >= maxBuckets) {
                for (const [key, val] of buckets.entries()) {
                    if (now >= val.resetAt) buckets.delete(key);
                }
                if (buckets.size >= maxBuckets) {
                    const oldestKey = buckets.keys().next().value;
                    if (oldestKey !== undefined) buckets.delete(oldestKey);
                }
            }
            entry = { count: 0, resetAt: now + windowMs };
            buckets.set(ip, entry);
        }

        entry.count += 1;
        const remaining = Math.max(0, max - entry.count);
        const resetSeconds = Math.ceil((entry.resetAt - now) / 1000);

        res.setHeader('X-RateLimit-Limit', String(max));
        res.setHeader('X-RateLimit-Remaining', String(remaining));
        res.setHeader('X-RateLimit-Reset', String(Math.max(1, resetSeconds)));

        if (entry.count > max) {
            res.setHeader('Retry-After', String(Math.max(1, resetSeconds)));
            return res.status(429).json({
                error: 'Demasiadas peticiones. Intenta nuevamente en unos segundos.'
            });
        }

        return next();
    };
}

module.exports = {
    createRateLimiter,
    extractClientIp
};
