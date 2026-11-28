/* Basilisco — Google AI Model Selector, Live Availability & Per-Model Quota */
import { $ } from "./state.js";

const QUOTA_STORAGE_KEY = "basilisco.quota.v1";
const WINDOW_MS = 60_000;

export const MODEL_LIMITS = {
    flash38:     { maxRpm: 15, maxTpm: "1M",   maxRpd: 1500 },
    gemini4h:    { maxRpm: 10, maxTpm: "500K", maxRpd: 500 },
    gemini4n:    { maxRpm: 10, maxTpm: "500K", maxRpd: 500 },
    gemini4c:    { maxRpm: 10, maxTpm: "500K", maxRpd: 500 },
    gemini4a:    { maxRpm: 10, maxTpm: "500K", maxRpd: 500 },
    thinking:    { maxRpm: 15, maxTpm: "1M",   maxRpd: 1500 },
    antigravity: { maxRpm: 15, maxTpm: "1M",   maxRpd: 1500 },
    gemma26:     { maxRpm: 30, maxTpm: "16K",  maxRpd: 14400 },
    gemma4:      { maxRpm: 30, maxTpm: "16K",  maxRpd: 14400 }
};

export const MODEL_CATALOG = {
    flash38:     { label: "Flash 3.8",            sub: "Google AI",    canonical: "gemini-3.8-flash" },
    gemini4h:    { label: "Gemini 4 Hydrogen",    sub: "Gemini 4",     canonical: "gemini-4-hydrogen" },
    gemini4n:    { label: "Gemini 4 Neon",        sub: "Gemini 4",     canonical: "gemini-4-neon" },
    gemini4c:    { label: "Gemini 4 Carbon",      sub: "Gemini 4",     canonical: "gemini-4-carbon" },
    gemini4a:    { label: "Gemini 4 Argon",       sub: "Gemini 4",     canonical: "gemini-4-argon" },
    thinking:    { label: "Reasoning / Thinking", sub: "Thinking",     canonical: "gemini-3.8-flash" },
    antigravity: { label: "Antigravity Agent",    sub: "Agente",       canonical: "antigravity-preview-latest" },
    gemma26:     { label: "Gemma 4 26B",          sub: "Gemma",        canonical: "gemma-4-26b-a4b-it" },
    gemma4:      { label: "Gemma 4 31B",          sub: "Gemma",        canonical: "gemma-4-31b-it" }
};

function getPacificDateKey() {
    try {
        return new Intl.DateTimeFormat("en-CA", {
            timeZone: "America/Los_Angeles",
            year: "numeric",
            month: "2-digit",
            day: "2-digit"
        }).format(new Date());
    } catch {
        return new Date().toISOString().slice(0, 10);
    }
}

function loadQuotaStore() {
    try {
        const raw = localStorage.getItem(QUOTA_STORAGE_KEY);
        const parsed = raw ? JSON.parse(raw) : null;
        const today = getPacificDateKey();
        if (!parsed || parsed.dayKey !== today || typeof parsed.byModel !== "object") {
            return { dayKey: today, byModel: {} };
        }
        return parsed;
    } catch {
        return { dayKey: getPacificDateKey(), byModel: {} };
    }
}

function saveQuotaStore(store) {
    try {
        localStorage.setItem(QUOTA_STORAGE_KEY, JSON.stringify(store));
    } catch {
        // Ignore storage errors
    }
}

function resolveCanonicalModel(modelKeyOrId) {
    if (!modelKeyOrId) return MODEL_CATALOG.flash38.canonical;
    return MODEL_CATALOG[modelKeyOrId]?.canonical || modelKeyOrId;
}

function getLimitsForModel(modelKeyOrId) {
    if (MODEL_LIMITS[modelKeyOrId]) return MODEL_LIMITS[modelKeyOrId];
    const m = String(modelKeyOrId || "").toLowerCase();
    if (m.includes("gemma")) return MODEL_LIMITS.gemma4;
    if (m.includes("2.5-pro") || m.includes("gemini-4")) return MODEL_LIMITS.gemini4h;
    return MODEL_LIMITS.flash38;
}

function persistLocalUsage(usage) {
    const canonical = resolveCanonicalModel(usage.actualModel);
    const store = loadQuotaStore();
    const now = Date.now();
    const cutoff = now - WINDOW_MS;
    const prev = store.byModel[canonical] || { rpd: 0, lastTurnTokens: 0, log: [] };
    const prunedLog = (Array.isArray(prev.log) ? prev.log : []).filter((e) => e.ts >= cutoff);

    if (usage._fromServer) {
        const turnTokens = Number(usage.lastTurnTokens) || 0;
        prunedLog.push({ ts: now, tokens: turnTokens });
        store.byModel[canonical] = {
            rpd: Math.max(prev.rpd + 1, Number(usage.rpd) || 0),
            lastTurnTokens: turnTokens,
            log: prunedLog
        };
    } else {
        store.byModel[canonical] = {
            rpd: Math.max(prev.rpd, Number(usage.rpd) || 0),
            lastTurnTokens: Number(usage.lastTurnTokens) || prev.lastTurnTokens || 0,
            log: prunedLog
        };
    }

    saveQuotaStore(store);
    return store.byModel[canonical];
}

function getLocalUsageSnapshot(modelKeyOrId) {
    const canonical = resolveCanonicalModel(modelKeyOrId);
    const limits = getLimitsForModel(modelKeyOrId);
    const store = loadQuotaStore();
    const entry = store.byModel[canonical];
    if (!entry) {
        return {
            rpm: 0,
            tpm: 0,
            rpd: 0,
            lastTurnTokens: 0,
            ...limits,
            actualModel: canonical
        };
    }

    const cutoff = Date.now() - WINDOW_MS;
    const recent = (Array.isArray(entry.log) ? entry.log : []).filter((e) => e.ts >= cutoff);
    return {
        rpm: recent.length,
        tpm: recent.reduce((sum, e) => sum + (Number(e.tokens) || 0), 0),
        rpd: entry.rpd || 0,
        lastTurnTokens: entry.lastTurnTokens || 0,
        ...limits,
        actualModel: canonical
    };
}

function formatCompactCount(n) {
    const num = Number(n) || 0;
    if (num >= 1000) return `${(num / 1000).toFixed(1)}K`;
    return String(num);
}

export function renderQuotaMeter(usage) {
    if (!usage) return;
    const meter = $("quotaMeter");
    if (!meter) return;

    meter.classList.remove("hidden");
    $("valRPM").textContent = `${usage.rpm ?? 0}/${usage.maxRpm ?? "-"}`;
    $("valTPM").textContent = `${formatCompactCount(usage.tpm)}/${usage.maxTpm ?? "-"}`;
    $("valRPD").textContent = `${formatCompactCount(usage.rpd)}/${formatCompactCount(usage.maxRpd)}`;

    const tknSpan = $("tknSpan");
    const lastTurn = Number(usage.lastTurnTokens) || 0;
    if (lastTurn > 0) {
        tknSpan?.classList.remove("hidden");
        $("valTKN").textContent = formatCompactCount(lastTurn);
    } else {
        tknSpan?.classList.add("hidden");
    }
}

export function updateQuota(usage) {
    if (!usage) return;
    const mergedServer = { ...usage, _fromServer: true };
    const localEntry = persistLocalUsage(mergedServer);
    const recent = localEntry.log.filter((e) => e.ts >= Date.now() - WINDOW_MS);
    const limits = getLimitsForModel(usage.actualModel);

    renderQuotaMeter({
        rpm: Math.max(Number(usage.rpm) || 0, recent.length),
        tpm: Math.max(Number(usage.tpm) || 0, recent.reduce((s, e) => s + (Number(e.tokens) || 0), 0)),
        rpd: Math.max(Number(usage.rpd) || 0, localEntry.rpd || 0),
        lastTurnTokens: Number(usage.lastTurnTokens) || 0,
        maxRpm: usage.maxRpm ?? limits.maxRpm,
        maxTpm: usage.maxTpm ?? limits.maxTpm,
        maxRpd: usage.maxRpd ?? limits.maxRpd,
        actualModel: usage.actualModel
    });
}

export async function refreshQuotaForModel(modelKeyOrId) {
    const localSnap = getLocalUsageSnapshot(modelKeyOrId);
    if (localSnap.rpd > 0 || localSnap.rpm > 0) {
        renderQuotaMeter(localSnap);
    } else {
        const limits = getLimitsForModel(modelKeyOrId);
        renderQuotaMeter({ rpm: 0, tpm: 0, rpd: 0, lastTurnTokens: 0, ...limits, actualModel: localSnap.actualModel });
    }

    try {
        const res = await fetch(`/api/quota?model=${encodeURIComponent(modelKeyOrId)}`, {
            headers: { Accept: "application/json" }
        });
        if (!res.ok) return;
        const serverSnap = await res.json();
        const combined = {
            rpm: Math.max(Number(serverSnap.rpm) || 0, localSnap.rpm),
            tpm: Math.max(Number(serverSnap.tpm) || 0, localSnap.tpm),
            rpd: Math.max(Number(serverSnap.rpd) || 0, localSnap.rpd),
            lastTurnTokens: Number(serverSnap.lastTurnTokens) || localSnap.lastTurnTokens || 0,
            maxRpm: serverSnap.maxRpm ?? localSnap.maxRpm,
            maxTpm: serverSnap.maxTpm ?? localSnap.maxTpm,
            maxRpd: serverSnap.maxRpd ?? localSnap.maxRpd,
            actualModel: serverSnap.actualModel || localSnap.actualModel
        };
        if (combined.rpd > 0 || combined.rpm > 0) {
            renderQuotaMeter(combined);
        }
    } catch {
        // Offline / static fallback already rendered from localSnap
    }
}

export function syncCustomSelectFromValue(val) {
    if (!val) return;
    const label = $("currentModelLabel");
    const sub = $("currentModelSub");
    const options = document.querySelectorAll("#customModelDropdown .custom-option");
    const meta = MODEL_CATALOG[val];

    options.forEach((opt) => {
        const isMatch = opt.dataset.value === val;
        opt.classList.toggle("active", isMatch);
        opt.setAttribute("aria-selected", isMatch ? "true" : "false");
        if (isMatch) {
            const nameEl = opt.querySelector(".option-name");
            if (nameEl && label) label.textContent = nameEl.textContent.trim();
            if (sub) sub.textContent = meta?.sub || "Google AI";
        }
    });
}

export function closeModelDropdown(restoreFocus = false) {
    const trigger = $("customModelTrigger");
    const dropdown = $("customModelDropdown");
    if (!dropdown || dropdown.classList.contains("hidden")) return;
    dropdown.classList.add("hidden");
    trigger?.setAttribute("aria-expanded", "false");
    if (restoreFocus) trigger?.focus();
}

export async function fetchAvailableModels() {
    try {
        const res = await fetch("/api/models", { headers: { Accept: "application/json" } });
        if (!res.ok) return;
        const data = await res.json();

        if (Array.isArray(data?.curated)) {
            data.curated.forEach((entry) => {
                if (entry?.id && entry?.quota) {
                    MODEL_LIMITS[entry.id] = entry.quota;
                }
            });
        }

        const rawList = Array.isArray(data?.models) ? data.models : [];
        if (!rawList.length) return;

        const availableNames = new Set(
            rawList.map((m) => (typeof m === "string" ? m : m?.name || "").toLowerCase()).filter(Boolean)
        );

        const options = document.querySelectorAll("#customModelDropdown .custom-option");
        options.forEach((opt) => {
            const key = opt.dataset.value;
            const info = MODEL_CATALOG[key];
            const tagEl = opt.querySelector(".option-tag");
            if (!info || !tagEl) return;

            const isLive = availableNames.has(info.canonical.toLowerCase());
            tagEl.classList.toggle("is-live", isLive);
            tagEl.classList.toggle("is-unavailable", !isLive);
            opt.title = isLive
                ? `Disponible en API (${info.canonical})`
                : `Con respaldo automático (${info.canonical})`;
        });
    } catch {
        // Modo offline/estático: mantener selector sin cambios
    }
}

export function initChipControls() {
    const useSearch = $("useSearch");
    const useThinking = $("useThinking");
    const syncChip = (cb) => {
        if (!cb) return;
        const parent = cb.closest(".control-chip-btn");
        if (parent) parent.classList.toggle("active", cb.checked);
    };
    [useSearch, useThinking].forEach((cb) => {
        if (!cb) return;
        syncChip(cb);
        cb.addEventListener("change", () => syncChip(cb));
    });
}

export function initModelsUI() {
    const trigger = $("customModelTrigger");
    const dropdown = $("customModelDropdown");
    const modelSelect = $("modelSelect");
    const useThinking = $("useThinking");

    if (trigger && dropdown) {
        const openDropdown = () => {
            dropdown.classList.remove("hidden");
            trigger.setAttribute("aria-expanded", "true");
        };

        trigger.addEventListener("click", (e) => {
            e.preventDefault();
            e.stopPropagation();
            if (dropdown.classList.contains("hidden")) openDropdown();
            else closeModelDropdown(false);
        });

        const options = Array.from(dropdown.querySelectorAll(".custom-option"));
        options.forEach((opt) => {
            opt.addEventListener("click", (e) => {
                e.preventDefault();
                e.stopPropagation();
                const val = opt.dataset.value;
                if (val && modelSelect) {
                    modelSelect.value = val;
                    modelSelect.dispatchEvent(new Event("change"));
                }
                syncCustomSelectFromValue(val);
                closeModelDropdown(true);
            });
        });

        dropdown.addEventListener("keydown", (e) => {
            const currentIdx = options.indexOf(document.activeElement);
            if (e.key === "ArrowDown") {
                e.preventDefault();
                options[(currentIdx + 1) % options.length]?.focus();
            } else if (e.key === "ArrowUp") {
                e.preventDefault();
                options[(currentIdx - 1 + options.length) % options.length]?.focus();
            } else if (e.key === "Escape") {
                e.preventDefault();
                closeModelDropdown(true);
            }
        });
    }

    modelSelect?.addEventListener("change", () => {
        if (modelSelect.value === "thinking" && useThinking) {
            useThinking.checked = true;
            useThinking.closest(".control-chip-btn")?.classList.add("active");
        }
        syncCustomSelectFromValue(modelSelect.value);
        refreshQuotaForModel(modelSelect.value);
    });

    const initialModel = modelSelect?.value || "flash38";
    syncCustomSelectFromValue(initialModel);
    fetchAvailableModels().then(() => {
        const snap = getLocalUsageSnapshot(initialModel);
        if (snap.rpd > 0 || snap.rpm > 0) renderQuotaMeter(snap);
    });
}
