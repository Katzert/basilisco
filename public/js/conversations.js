/* Basilisco — Conversation CRUD, Sidebar List, Empty Dashboard & RAD Studio Template */
import {
    $, state, MAX_CONVS, activeConv, saveConversations, escapeHtml,
    showToast, showConfirmModal, showRenameModal
} from "./state.js";
import { EDIT_ICON_SVG, TRASH_ICON_SVG } from "./icons.js";
import { appendMessage, addMessageActions } from "./messages-dom.js";

let convHooks = {
    scrollToBottom: () => {},
    updateCounters: () => {},
    closeChatSearch: () => {},
    closeSidebar: () => {}
};

export function registerConversationHooks(hooks) {
    convHooks = { ...convHooks, ...hooks };
}

export function newConversation() {
    const conv = { id: crypto.randomUUID(), title: "Nueva conversación", interactionId: null, messages: [] };
    state.conversations.unshift(conv);
    state.conversations = state.conversations.slice(0, MAX_CONVS);
    state.activeConvId = conv.id;
    state.editingIndex = null;
    saveConversations();
    renderConvList();
    loadActiveConv();
    $("messageInput")?.focus();
}

export async function clearCurrentConversation() {
    const conv = activeConv();
    if (!conv || !conv.messages.length) return;
    const ok = await showConfirmModal("Limpiar chat actual", "¿Deseas vaciar todos los mensajes de esta conversación?");
    if (!ok) return;
    conv.messages = [];
    conv.interactionId = null;
    saveConversations();
    loadActiveConv();
    showToast("Historial del chat limpiado.");
}

export async function clearAllConversations() {
    if (!state.conversations.length) return;
    const ok = await showConfirmModal(
        "Borrar todas las conversaciones",
        "¿Estás seguro de que deseas eliminar TODO el historial de chats?"
    );
    if (!ok) return;
    state.conversations = [];
    state.activeConvId = null;
    saveConversations();
    renderConvList();
    loadActiveConv();
    showToast("Historial completo eliminado.");
}

export function renderConvList(filterQuery = "") {
    const convList = $("convList");
    if (!convList) return;
    convList.innerHTML = "";

    const q = filterQuery.toLowerCase().trim();
    const filtered = q
        ? state.conversations.filter((c) => c.title.toLowerCase().includes(q))
        : state.conversations;

    if (filtered.length === 0) {
        const empty = document.createElement("div");
        empty.className = "conv-list-empty";
        empty.textContent = q ? "No se encontraron chats." : "Sin conversaciones.";
        convList.appendChild(empty);
        return;
    }

    for (const conv of filtered) {
        const item = document.createElement("div");
        item.className = "conv-item" + (conv.id === state.activeConvId ? " active" : "");
        item.dataset.id = conv.id;

        const titleBtn = document.createElement("button");
        titleBtn.type = "button";
        titleBtn.className = "conv-title-btn";
        titleBtn.title = conv.title;
        const titleSpan = document.createElement("span");
        titleSpan.className = "conv-title";
        titleSpan.textContent = conv.title;
        titleBtn.appendChild(titleSpan);
        titleBtn.addEventListener("click", () => switchConversation(conv.id));

        const actions = document.createElement("div");
        actions.className = "conv-actions-group";

        const editBtn = document.createElement("button");
        editBtn.type = "button";
        editBtn.className = "conv-edit";
        editBtn.title = "Renombrar conversación";
        editBtn.setAttribute("aria-label", "Renombrar conversación");
        editBtn.innerHTML = EDIT_ICON_SVG;
        editBtn.addEventListener("click", (e) => {
            e.stopPropagation();
            renameConversation(conv.id);
        });

        const delBtn = document.createElement("button");
        delBtn.type = "button";
        delBtn.className = "conv-del";
        delBtn.title = "Borrar conversación";
        delBtn.setAttribute("aria-label", "Borrar conversación");
        delBtn.innerHTML = TRASH_ICON_SVG;
        delBtn.addEventListener("click", (e) => {
            e.stopPropagation();
            deleteConversation(conv.id);
        });

        actions.appendChild(editBtn);
        actions.appendChild(delBtn);

        item.appendChild(titleBtn);
        item.appendChild(actions);
        convList.appendChild(item);
    }
}

export async function renameConversation(id) {
    const conv = state.conversations.find((c) => c.id === id);
    if (!conv) return;
    const newName = await showRenameModal(conv.title);
    if (newName && newName.trim()) {
        conv.title = newName.trim();
        saveConversations();
        renderConvList($("convSearchInput")?.value || "");
        showToast("Conversación renombrada.");
    }
}

export function switchConversation(id) {
    state.activeConvId = id;
    state.editingIndex = null;
    convHooks.closeSidebar();
    renderConvList($("convSearchInput")?.value || "");
    loadActiveConv();
    const searchBar = $("chatSearchBar");
    if (searchBar && !searchBar.classList.contains("hidden")) {
        convHooks.closeChatSearch();
    }
}

export async function deleteConversation(id) {
    const ok = await showConfirmModal("Borrar conversación", "¿Deseas eliminar permanentemente esta conversación?");
    if (!ok) return;
    state.conversations = state.conversations.filter((c) => c.id !== id);
    if (state.activeConvId === id) {
        state.activeConvId = state.conversations[0]?.id || null;
        state.editingIndex = null;
    }
    saveConversations();
    renderConvList($("convSearchInput")?.value || "");
    loadActiveConv();
    showToast("Conversación eliminada.");
}

export async function loadRadStudioTemplate() {
    try {
        const res = await fetch("./data/rad-studio-template.json");
        if (!res.ok) throw new Error("No se pudo cargar la plantilla");
        const template = await res.json();
        const existing = state.conversations.find((c) => c.id === template.id);
        if (!existing) {
            state.conversations.unshift(template);
            state.conversations = state.conversations.slice(0, MAX_CONVS);
        }
        state.activeConvId = template.id;
        state.editingIndex = null;
        saveConversations();
        renderConvList($("convSearchInput")?.value || "");
        loadActiveConv();
        showToast("Plantilla RAD Studio C++ cargada.");
    } catch (e) {
        showToast(e.message || "Error al cargar plantilla.");
    }
}

export function loadActiveConv() {
    const chatBox = $("chatBox");
    if (!chatBox) return;
    chatBox.innerHTML = "";
    state.userScrolledUp = false;
    $("scrollToBottomBtn")?.classList.add("hidden");
    $("scrollUnreadDot")?.classList.add("hidden");

    const conv = activeConv();
    if (!conv || !conv.messages.length) {
        renderEmptyDashboard();
        return;
    }
    conv.messages.forEach((m, i) => {
        const msgId = `${conv.id}-${i}`;
        const div = appendMessage(m.role, m.text, true, m.ts, msgId, m.model);
        div.dataset.index = String(i);
        addMessageActions(div, i, m.role);
    });
    convHooks.scrollToBottom(true);
}

export function renderEmptyDashboard() {
    const chatBox = $("chatBox");
    const modelSelect = $("modelSelect");
    if (!chatBox) return;

    const sm = window.skillManager;
    const activeSkill = sm ? sm.getActiveSkill() : null;
    const skillName = activeSkill ? activeSkill.name : "Auto-Skill Router";
    const totalSkills = sm ? sm.getAll().length : 0;
    const modelName = modelSelect?.options[modelSelect.selectedIndex]?.text || modelSelect?.value || "Flash 3.8";

    const div = document.createElement("div");
    div.className = "empty-dashboard";
    div.innerHTML = `
        <div class="empty-header">
            <div class="empty-logo-box" aria-hidden="true">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M12 2L2 7l10 5 10-5-10-5z"></path><path d="M2 17l10 5 10-5"></path><path d="M2 12l10 5 10-5"></path></svg>
            </div>
            <h2 class="empty-title">Basilisco</h2>
            <p class="empty-subtitle">Asistente técnico para modelos Google AI con ${totalSkills} skills disponibles, búsqueda web y razonamiento analítico.</p>
            <div class="empty-status-row">
                <span class="status-tag"><span class="status-dot" aria-hidden="true"></span> Motor: ${escapeHtml(modelName)}</span>
                <span class="status-tag">Skill: ${escapeHtml(skillName)}</span>
                <button type="button" id="loadRadTemplateBtn" class="template-load-btn">Cargar plantilla RAD Studio</button>
            </div>
        </div>
        <div class="starters-grid">
            <button type="button" class="starter-card" data-prompt="Analiza la arquitectura del proyecto y propón mejoras de desacoplamiento modular.">
                <div class="starter-title"><span>Auditoría de Arquitectura</span><span class="starter-cmd">/ponytail</span></div>
                <div class="starter-desc">Identifica complejidad accidental, dependencias innecesarias y contratos de interfaz.</div>
            </button>
            <button type="button" class="starter-card" data-prompt="Diseña una interfaz web accesible con jerarquía visual limpia y soporte responsive.">
                <div class="starter-title"><span>Ingeniería UI/UX</span><span class="starter-cmd">/frontend-ui</span></div>
                <div class="starter-desc">Estructura componentes accesibles WCAG, tokens consistentes y contraste verificado.</div>
            </button>
            <button type="button" class="starter-card" data-prompt="Aplica Doubt-Driven Development para auditar supuestos críticos y fallos silenciosos.">
                <div class="starter-title"><span>Revisión Adversarial</span><span class="starter-cmd">/doubt-driven</span></div>
                <div class="starter-desc">Somete decisiones clave a escrutinio antes de aterrizar implementaciones costosas.</div>
            </button>
            <button type="button" class="starter-card" data-prompt="Resume de forma ultra-comprimida y técnica los conceptos clave.">
                <div class="starter-title"><span>Modo Ultra-Comprimido</span><span class="starter-cmd">/caveman</span></div>
                <div class="starter-desc">Reduce tokens de salida manteniendo precisión técnica y diagnósticos directos.</div>
            </button>
        </div>
    `;

    div.querySelector("#loadRadTemplateBtn")?.addEventListener("click", loadRadStudioTemplate);

    div.querySelectorAll(".starter-card").forEach((card) => {
        card.addEventListener("click", () => {
            const input = $("messageInput");
            if (!input) return;
            input.value = card.dataset.prompt || "";
            input.focus();
            convHooks.updateCounters();
        });
    });

    chatBox.appendChild(div);
}
