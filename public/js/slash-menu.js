/* Basilisco — Slash Command Menu (/) */
import { $, escapeHtml, showToast } from "./state.js";
import { getSkillIconSvg, UTILITY_ICON_SVG } from "./icons.js";

let slashSelectedIndex = 0;
let slashFilteredItems = [];
let slashHooks = {};

export function initSlashMenu(hooks = {}) {
    slashHooks = hooks;
}

export function isSlashMenuOpen() {
    const menu = $("slashMenu");
    return Boolean(menu && !menu.classList.contains("hidden"));
}

export function handleSlashInput() {
    const messageInput = $("messageInput");
    const slashMenu = $("slashMenu");
    if (!messageInput || !slashMenu) return;

    const text = messageInput.value;
    if (text.startsWith("/")) {
        const query = text.slice(1).toLowerCase().trim();
        const items = [];

        if (Array.isArray(window.UTILITY_COMMANDS)) {
            window.UTILITY_COMMANDS.forEach((u) => {
                if (u.command.toLowerCase().includes(query) || u.desc.toLowerCase().includes(query)) {
                    items.push({
                        type: "util",
                        cmd: u.command,
                        name: u.command,
                        desc: u.desc,
                        action: u.action,
                        icon: UTILITY_ICON_SVG
                    });
                }
            });
        }

        if (window.skillManager) {
            window.skillManager.getAll().forEach((s) => {
                if (s.slashCommand.toLowerCase().includes(query) || s.name.toLowerCase().includes(query) || s.id.includes(query)) {
                    items.push({
                        type: "skill",
                        cmd: s.slashCommand,
                        name: s.name,
                        desc: s.description,
                        skillId: s.id,
                        icon: getSkillIconSvg(s)
                    });
                }
            });
        }

        if (items.length > 0) {
            slashFilteredItems = items.slice(0, 8);
            slashSelectedIndex = 0;
            renderSlashMenu();
            slashMenu.classList.remove("hidden");
            return;
        }
    }
    closeSlashMenu();
}

export function handleSlashKeydown(e) {
    if (!isSlashMenuOpen()) return false;

    if (e.key === "ArrowDown") {
        e.preventDefault();
        slashSelectedIndex = (slashSelectedIndex + 1) % slashFilteredItems.length;
        renderSlashMenu();
        return true;
    }
    if (e.key === "ArrowUp") {
        e.preventDefault();
        slashSelectedIndex = (slashSelectedIndex - 1 + slashFilteredItems.length) % slashFilteredItems.length;
        renderSlashMenu();
        return true;
    }
    if (e.key === "Enter" || e.key === "Tab") {
        if (slashFilteredItems.length > 0) {
            e.preventDefault();
            executeSlashItem(slashFilteredItems[slashSelectedIndex]);
            return true;
        }
    }
    if (e.key === "Escape") {
        e.preventDefault();
        closeSlashMenu();
        return true;
    }
    return false;
}

function renderSlashMenu() {
    const container = $("slashMenuItems");
    if (!container) return;
    container.innerHTML = "";

    slashFilteredItems.forEach((item, idx) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "slash-item" + (idx === slashSelectedIndex ? " selected" : "");
        btn.setAttribute("role", "option");
        btn.setAttribute("aria-selected", idx === slashSelectedIndex ? "true" : "false");
        btn.innerHTML = `
            <span class="slash-item-icon">${item.icon}</span>
            <span class="slash-cmd-tag">${escapeHtml(item.cmd)}</span>
            <span class="slash-item-name">${escapeHtml(item.name)}</span>
            <span class="slash-item-desc">${escapeHtml(item.desc)}</span>
        `;
        btn.addEventListener("mousedown", (e) => {
            e.preventDefault();
            executeSlashItem(item);
        });
        container.appendChild(btn);
    });
}

function executeSlashItem(item) {
    const messageInput = $("messageInput");
    const strictSkillCheckbox = $("strictSkillCheckbox");
    const modalStrictCheckbox = $("modalStrictCheckbox");

    closeSlashMenu();
    if (messageInput) {
        messageInput.value = "";
        messageInput.style.height = "auto";
    }
    slashHooks.onCounterUpdate?.();

    if (item.type === "util") {
        if (item.action === "newChat") slashHooks.onNewChat?.();
        else if (item.action === "clearChat") slashHooks.onClearChat?.();
        else if (item.action === "exportMd") slashHooks.onExport?.("md");
        else if (item.action === "exportJson") slashHooks.onExport?.("json");
        else if (item.action === "setRouter") slashHooks.onSelectSkill?.("auto-skill-router");
        else if (item.action === "toggleStrict" && window.skillManager) {
            const next = !window.skillManager.strictMode;
            if (strictSkillCheckbox) strictSkillCheckbox.checked = next;
            if (modalStrictCheckbox) modalStrictCheckbox.checked = next;
            window.skillManager.setStrictMode(next);
            showToast(next ? "Modo Obligatorio activado" : "Modo Obligatorio desactivado");
        } else if (item.action === "clearSkill") {
            slashHooks.onSelectSkill?.(null);
        }
    } else if (item.type === "skill") {
        slashHooks.onSelectSkill?.(item.skillId);
    }
    messageInput?.focus();
}

export function closeSlashMenu() {
    $("slashMenu")?.classList.add("hidden");
    slashFilteredItems = [];
    slashSelectedIndex = 0;
}
