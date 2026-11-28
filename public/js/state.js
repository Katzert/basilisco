/* Basilisco — Shared State, Storage & Accessible Dialogs */

export const STORAGE_KEY = "basilisco.conversations.v2";
export const THEME_KEY = "basilisco.theme";
export const PIN_KEY = "basilisco.pin";
export const MAX_CONVS = 50;
export const MAX_MSGS_PER_CONV = 100;

export const $ = (id) => document.getElementById(id);

export const state = {
    conversations: loadConversations(),
    activeConvId: null,
    currentController: null,
    editingIndex: null,
    selectedFiles: [],
    attachmentObjectUrls: [],
    userScrolledUp: false,
    chatSearchResults: [],
    currentSearchIndex: -1,
    allThoughtsExpanded: true
};

state.activeConvId = state.conversations[0]?.id || null;

export function loadConversations() {
    try {
        const list = JSON.parse(localStorage.getItem(STORAGE_KEY));
        return Array.isArray(list) ? list : [];
    } catch {
        return [];
    }
}

export function saveConversations() {
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(state.conversations.slice(0, MAX_CONVS)));
    } catch (e) {
        console.warn("Error al guardar en localStorage:", e);
    }
}

export function activeConv() {
    return state.conversations.find((c) => c.id === state.activeConvId) || null;
}

export function escapeHtml(s) {
    return String(s ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

export function formatTime(ts) {
    if (!ts) return "";
    const d = new Date(ts);
    const h = String(d.getHours()).padStart(2, "0");
    const m = String(d.getMinutes()).padStart(2, "0");
    return `${h}:${m}`;
}

let toastTimer = null;
export function showToast(msg) {
    const toastEl = $("toast");
    if (!toastEl) return;
    toastEl.textContent = msg;
    toastEl.classList.remove("hidden");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.add("hidden"), 3500);
}

export function showConfirmModal(title, desc) {
    const confirmModal = $("confirmModal");
    const confirmModalTitle = $("confirmModalTitle");
    const confirmModalText = $("confirmModalText");
    const acceptBtn = $("acceptConfirmBtn");
    const cancelBtn = $("cancelConfirmBtn");
    const closeBtn = $("closeConfirmModalBtn");

    if (!confirmModal) return Promise.resolve(false);

    return new Promise((resolve) => {
        confirmModalTitle.textContent = title;
        confirmModalText.textContent = desc;
        confirmModal.showModal();

        let settled = false;
        const finish = (result) => {
            if (settled) return;
            settled = true;
            cleanup();
            if (confirmModal.open) confirmModal.close();
            resolve(result);
        };

        const onOk = () => finish(true);
        const onCancel = () => finish(false);
        const onNativeCancel = (e) => {
            e.preventDefault();
            finish(false);
        };

        const cleanup = () => {
            acceptBtn?.removeEventListener("click", onOk);
            cancelBtn?.removeEventListener("click", onCancel);
            closeBtn?.removeEventListener("click", onCancel);
            confirmModal.removeEventListener("cancel", onNativeCancel);
        };

        acceptBtn?.addEventListener("click", onOk);
        cancelBtn?.addEventListener("click", onCancel);
        closeBtn?.addEventListener("click", onCancel);
        confirmModal.addEventListener("cancel", onNativeCancel);
    });
}

export function showRenameModal(currentTitle) {
    const renameModal = $("renameModal");
    const renameInput = $("renameInput");
    const renameForm = $("renameForm");
    const cancelBtn = $("cancelRenameBtn");
    const closeBtn = $("closeRenameModalBtn");

    if (!renameModal || !renameInput) return Promise.resolve(null);

    return new Promise((resolve) => {
        renameInput.value = currentTitle;
        renameModal.showModal();
        renameInput.select();

        let settled = false;
        const finish = (result) => {
            if (settled) return;
            settled = true;
            cleanup();
            if (renameModal.open) renameModal.close();
            resolve(result);
        };

        const onSubmit = (e) => {
            e.preventDefault();
            const val = renameInput.value.trim();
            finish(val || null);
        };
        const onCancel = () => finish(null);
        const onNativeCancel = (e) => {
            e.preventDefault();
            finish(null);
        };

        const cleanup = () => {
            renameForm?.removeEventListener("submit", onSubmit);
            cancelBtn?.removeEventListener("click", onCancel);
            closeBtn?.removeEventListener("click", onCancel);
            renameModal.removeEventListener("cancel", onNativeCancel);
        };

        renameForm?.addEventListener("submit", onSubmit);
        cancelBtn?.addEventListener("click", onCancel);
        closeBtn?.addEventListener("click", onCancel);
        renameModal.addEventListener("cancel", onNativeCancel);
    });
}
