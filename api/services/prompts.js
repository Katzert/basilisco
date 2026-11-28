/**
 * System instruction builder and skill prompt resolver (zero prompt echoing).
 */

const fs = require('fs');
const path = require('path');

const SKILLS_PATH = path.join(__dirname, '../data/skills.json');

let cachedSkills = null;

function loadSkillsMap() {
    if (cachedSkills) return cachedSkills;
    try {
        if (fs.existsSync(SKILLS_PATH)) {
            const raw = fs.readFileSync(SKILLS_PATH, 'utf8');
            const parsed = JSON.parse(raw);
            if (parsed && typeof parsed === 'object') {
                cachedSkills = parsed;
                return cachedSkills;
            }
        }
    } catch (err) {
        console.error('[prompts] Error loading skills.json:', err.message);
    }
    cachedSkills = {};
    return cachedSkills;
}

function getSkillById(skillId) {
    if (!skillId || typeof skillId !== 'string') return null;
    const skills = loadSkillsMap();
    const direct = skills[skillId];
    if (direct) return direct;

    // Fallback search by id field when key differs (e.g. antigravity_guide vs antigravity-guide)
    const normalized = skillId.trim().toLowerCase();
    for (const key of Object.keys(skills)) {
        const entry = skills[key];
        if (!entry) continue;
        if (
            String(entry.id || '').toLowerCase() === normalized
            || String(entry.name || '').toLowerCase() === normalized
        ) {
            return entry;
        }
    }
    return null;
}

function buildPersona(requestedModel, candidateModel) {
    const req = (requestedModel || '').toLowerCase();
    const cand = (candidateModel || '').toLowerCase();

    if (req === 'antigravity' || req === 'agent' || cand.startsWith('antigravity')) {
        return 'Eres el Agente Antigravity (Google DeepMind). Actúa como ingeniero senior de software y sistemas, priorizando soluciones elegantes, verificables, basadas en evidencia y libres de suposiciones no verificadas.';
    }
    if (cand.includes('26b') || req === 'gemma26') {
        return 'Eres Gemma 4 26B (Google DeepMind). Eres conciso, directo y especializado en programación, análisis de sintaxis y arquitectura técnica.';
    }
    if (cand.includes('31b') || req === 'gemma4') {
        return 'Eres Gemma 4 31B (Google DeepMind). Modelo abierto de alta capacidad deductiva, análisis formal y síntesis de patrones avanzados.';
    }
    if (cand.startsWith('gemini-4')) {
        return 'Eres un asistente avanzado de Google Gemini 4 especializado en ingeniería de software, algoritmia y análisis técnico preciso.';
    }
    if (req === 'thinking') {
        return 'Eres un asistente avanzado de razonamiento analítico y técnico profundo.';
    }
    return 'Eres un asistente experto de ingeniería de software, algoritmia y análisis técnico.';
}

function getSystemInstruction(options = {}) {
    const {
        requestedModel = '',
        candidateModel = '',
        isThinking = false,
        hasInternet = false,
        skillId = null,
        strictMode = false
    } = options;

    const sections = [buildPersona(requestedModel, candidateModel)];

    if (hasInternet) {
        sections.push(
            'ACCESO A INTERNET ACTIVO EN TIEMPO REAL: Cuentas con la herramienta Google Search conectada. Cuando el usuario pregunte por eventos recientes, documentación actualizada o datos fácticos verificables, consulta la web y cita las fuentes consultadas.'
        );
    }

    if (isThinking) {
        sections.push(
            'RAZONAMIENTO PROFUNDO ACTIVO: Analiza restricciones, casos borde y verifica cada paso antes de entregar tu respuesta final de forma clara y directa.'
        );
    }

    const skill = getSkillById(skillId);
    if (skill && skill.systemPrompt) {
        const header = strictMode
            ? `[SKILL ACTIVA: ${skill.name || skill.id} — MODO ESTRICTO]\nCumple rigurosamente todas las reglas e instrucciones de la siguiente skill:`
            : `[SKILL ACTIVA: ${skill.name || skill.id}]`;
        sections.push(`${header}\n${skill.systemPrompt}`);
    }

    return sections.join('\n\n');
}

module.exports = {
    loadSkillsMap,
    getSkillById,
    getSystemInstruction
};
