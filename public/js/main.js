/* Basilisco — Entry Point, Theme, PIN Auth & Unified Global Event Listeners */
import { $, state, THEME_KEY, PIN_KEY } from "./state.js";
import { SUN_ICON_SVG, MOON_ICON_SVG } from "./icons.js";
import { initModelsUI, initChipControls, closeModelDropdown } from "./models-ui.js";
import { initMarkdownDelegation } from "./markdown.js";
import { initSkillsUI } from "./skills-ui.js";
import { handleSlashInput, handleSlashKeydown, closeSlashMenu } from "./slash-menu.js";
import {
    registerConversationHooks, newConversation, clearCurrentConversation,
    clearAllConversations, renderConvList, loadActiveConv
} from "./conversations.js";
import { registerMessageDomHooks, renderAttachments, initChatActionsDelegation } from "./messages-dom.js";
import { registerChatHooks, sendMessage, doSend } from "./chat.js";
import { closeChatSearch, openChatSearch } from "./chat-search.js";
import { initQoL, scrollToBottom, updateCounters, exportConversation } from "./qol.js";

function setTheme(theme) {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem(THEME_KEY, theme);
    const themeBtn = $("themeBtn");
    if (themeBtn) themeBtn.innerHTML = theme === "dark" ? SUN_ICON_SVG : MOON_ICON_SVG;
}

function initTheme() {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === "light") setTheme("light");
    $("themeBtn")?.addEventListener("click", () =>
        setTheme(document.documentElement.dataset.theme === "dark" ? "light" : "dark")
    );
}

function closeSidebar() {
    $("sidebar")?.classList.remove("open");
    $("sidebarBackdrop")?.remove();
}

function initSidebarToggle() {
    const sidebar = $("sidebar");
    $("sidebarToggle")?.addEventListener("click", () => {
        if (!sidebar) return;
        sidebar.classList.toggle("open");
        if (sidebar.classList.contains("open")) {
            const bd = document.createElement("div");
            bd.className = "sidebar-backdrop";
            bd.id = "sidebarBackdrop";
            bd.addEventListener("click", closeSidebar);
            document.body.appendChild(bd);
        } else {
            closeSidebar();
        }
    });
}

function initPinModal() {
    const pinModal = $("pinModal");
    const pinInput = $("pinInput");
    const pinError = $("pinError");
    if (!pinModal) return;

    pinModal.addEventListener("close", () => {
        if (pinModal.returnValue === "ok") {
            const pin = pinInput?.value.trim();
            if (pin) {
                sessionStorage.setItem(PIN_KEY, pin);
                if (pinInput) pinInput.value = "";
                sendMessage();
            }
        } else {
            if (pinInput) pinInput.value = "";
            pinError?.classList.add("hidden");
        }
    });

    pinModal.addEventListener("submit", (e) => {
        e.preventDefault();
        if (!pinInput?.value.trim()) return;
        pinModal.close("ok");
    });
}

function initUnifiedInputAndGlobalEvents() {
    const messageInput = $("messageInput");
    const fileInput = $("fileInput");

    $("newChatBtn")?.addEventListener("click", newConversation);
    $("clearAllBtn")?.addEventListener("click", clearAllConversations);
    $("sendBtn")?.addEventListener("click", sendMessage);
    $("stopBtn")?.addEventListener("click", () => state.currentController?.abort());

    fileInput?.addEventListener("change", (e) => {
        Array.from(e.target.files || []).forEach((f) => state.selectedFiles.push(f));
        renderAttachments();
    });

    // Un único listener input y un único listener keydown en messageInput
    messageInput?.addEventListener("input", () => {
        messageInput.style.height = "auto";
        messageInput.style.height = Math.min(messageInput.scrollHeight, 160) + "px";
        updateCounters();
        handleSlashInput();
    });

    messageInput?.addEventListener("keydown", (e) => {
        if (handleSlashKeydown(e)) return;
        if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            sendMessage();
        }
    });

    // Un único listener global de click para cerrar menús emergentes
    document.addEventListener("click", (e) => {
        const target = e.target;
        if (!target.closest("#customModelSelectWrapper")) {
            closeModelDropdown(false);
        }
        const slashMenu = $("slashMenu");
        if (slashMenu && !slashMenu.contains(target) && target !== messageInput) {
            closeSlashMenu();
        }
        const exportDropdown = $("exportDropdown");
        const exportBtn = $("exportMenuBtn");
        if (exportDropdown && !exportDropdown.contains(target) && !exportBtn?.contains(target)) {
            exportDropdown.classList.add("hidden");
            exportBtn?.setAttribute("aria-expanded", "false");
        }
    });

    // Un único listener global de atajos de teclado y Escape
    window.addEventListener("keydown", (e) => {
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
            e.preventDefault();
            $("convSearchInput")?.focus();
            return;
        }
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "f") {
            e.preventDefault();
            openChatSearch();
            return;
        }
        if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === "o") {
            e.preventDefault();
            newConversation();
            return;
        }
        if ((e.ctrlKey || e.metaKey) && e.key === "/") {
            e.preventDefault();
            $("shortcutsModal")?.showModal();
            return;
        }
        if (e.key === "Escape") {
            if (state.currentController) {
                state.currentController.abort();
                return;
            }
            closeModelDropdown(false);
            closeSlashMenu();
            const exportDropdown = $("exportDropdown");
            if (exportDropdown && !exportDropdown.classList.contains("hidden")) {
                exportDropdown.classList.add("hidden");
                $("exportMenuBtn")?.setAttribute("aria-expanded", "false");
            }
            const chatSearchBar = $("chatSearchBar");
            if (chatSearchBar && !chatSearchBar.classList.contains("hidden")) {
                closeChatSearch();
            }
            ["shortcutsModal", "skillsModal", "confirmModal", "renameModal"].forEach((id) => {
                const dlg = $(id);
                if (dlg?.open) dlg.close();
            });
        }
    });
}

function bootstrap() {
    registerConversationHooks({
        scrollToBottom,
        updateCounters,
        closeChatSearch,
        closeSidebar
    });
    registerMessageDomHooks({
        scrollToBottom,
        updateCounters,
        onSendText: (txt) => doSend(txt)
    });
    registerChatHooks({
        scrollToBottom,
        updateCounters
    });

    initModelsUI();
    initChipControls();
    initTheme();
    initSidebarToggle();
    initPinModal();
    initSkillsUI({
        onNewChat: newConversation,
        onClearChat: clearCurrentConversation,
        onExport: exportConversation,
        onCounterUpdate: updateCounters
    });
    initMarkdownDelegation($("chatBox"));
    initChatActionsDelegation();
    renderConvList();
    loadActiveConv();
    initQoL({
        onRenderConvList: renderConvList,
        onRenderAttachments: renderAttachments
    });
    initUnifiedInputAndGlobalEvents();
    updateCounters();
}

if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", bootstrap);
} else {
    bootstrap();
}
