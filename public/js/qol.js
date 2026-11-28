/* Basilisco — Quality of Life Suite (Scroll, Sidebar Search, Export, Voice, Paste, Drag&Drop) */
import { $, state, activeConv, showToast } from "./state.js";
import { initChatSearch } from "./chat-search.js";

export function scrollToBottom(force = false) {
    const chatBox = $("chatBox");
    const scrollUnreadDot = $("scrollUnreadDot");
    if (!chatBox) return;
    if (!state.userScrolledUp || force) {
        chatBox.scrollTop = chatBox.scrollHeight;
    } else {
        scrollUnreadDot?.classList.remove("hidden");
    }
}

export function updateCounters() {
    const messageInput = $("messageInput");
    const charCounter = $("charCounter");
    if (!messageInput || !charCounter) return;
    const text = messageInput.value;
    const chars = text.length;
    const words = text.trim() ? text.trim().split(/\s+/).length : 0;
    charCounter.textContent = `${chars} car. · ${words} pal.`;
}

function initSmartScroll() {
    const chatBox = $("chatBox");
    const scrollToBottomBtn = $("scrollToBottomBtn");
    const scrollUnreadDot = $("scrollUnreadDot");
    if (!chatBox) return;

    chatBox.addEventListener("scroll", () => {
        const threshold = 70;
        const isAtBottom = chatBox.scrollHeight - chatBox.scrollTop - chatBox.clientHeight <= threshold;
        state.userScrolledUp = !isAtBottom;
        if (isAtBottom) {
            scrollToBottomBtn?.classList.add("hidden");
            scrollUnreadDot?.classList.add("hidden");
        } else {
            scrollToBottomBtn?.classList.remove("hidden");
        }
    });

    scrollToBottomBtn?.addEventListener("click", () => {
        state.userScrolledUp = false;
        scrollToBottom(true);
        scrollToBottomBtn.classList.add("hidden");
        scrollUnreadDot?.classList.add("hidden");
    });
}

function initSidebarSearch(onRenderConvList) {
    const convSearchInput = $("convSearchInput");
    const clearConvSearchBtn = $("clearConvSearchBtn");

    convSearchInput?.addEventListener("input", (e) => {
        const q = e.target.value.toLowerCase().trim();
        clearConvSearchBtn?.classList.toggle("hidden", !q);
        onRenderConvList(q);
    });

    clearConvSearchBtn?.addEventListener("click", () => {
        if (!convSearchInput) return;
        convSearchInput.value = "";
        clearConvSearchBtn.classList.add("hidden");
        onRenderConvList("");
        convSearchInput.focus();
    });
}

function initClipboardPaste(onRenderAttachments) {
    window.addEventListener("paste", (e) => {
        const items = e.clipboardData?.items;
        if (!items) return;
        for (const item of items) {
            if (item.type.startsWith("image/")) {
                const file = item.getAsFile();
                if (file) {
                    state.selectedFiles.push(file);
                    onRenderAttachments();
                    showToast("Imagen pegada del portapapeles.");
                }
            }
        }
    });
}

function initDragAndDrop(onRenderAttachments) {
    const dragDropOverlay = $("dragDropOverlay");
    let dragCounter = 0;

    ["dragenter", "dragover"].forEach((name) => {
        window.addEventListener(name, (e) => {
            e.preventDefault();
            dragCounter++;
            dragDropOverlay?.classList.remove("hidden");
        });
    });

    ["dragleave", "drop"].forEach((name) => {
        window.addEventListener(name, (e) => {
            e.preventDefault();
            dragCounter--;
            if (dragCounter <= 0) {
                dragCounter = 0;
                dragDropOverlay?.classList.add("hidden");
            }
        });
    });

    window.addEventListener("drop", (e) => {
        e.preventDefault();
        dragCounter = 0;
        dragDropOverlay?.classList.add("hidden");
        if (e.dataTransfer?.files?.length) {
            Array.from(e.dataTransfer.files).forEach((f) => state.selectedFiles.push(f));
            onRenderAttachments();
            showToast(`${e.dataTransfer.files.length} archivo(s) añadido(s).`);
        }
    });
}

export function exportConversation(format) {
    const conv = activeConv();
    if (!conv || !conv.messages.length) {
        showToast("No hay mensajes para exportar.");
        return;
    }

    const titleSlug = conv.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 30) || "chat";
    const dateStr = new Date().toISOString().slice(0, 10);

    if (format === "md") {
        let md = `# ${conv.title}\n\n`;
        md += `*Fecha de exportación: ${new Date().toLocaleString()}*\n\n---\n\n`;
        conv.messages.forEach((m) => {
            const roleName = m.role === "user" ? "### Usuario" : "### Basilisco AI";
            const d = m.ts ? new Date(m.ts) : null;
            const time = d ? ` (${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")})` : "";
            md += `${roleName}${time}\n\n${m.text}\n\n---\n\n`;
        });
        downloadFile(`${titleSlug}-${dateStr}.md`, "text/markdown", md);
        showToast("Chat exportado como Markdown.");
    } else {
        const json = JSON.stringify(conv, null, 2);
        downloadFile(`${titleSlug}-${dateStr}.json`, "application/json", json);
        showToast("Chat exportado como JSON.");
    }
}

function downloadFile(filename, type, content) {
    const blob = new Blob([content], { type: `${type};charset=utf-8` });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
}

function initExportMenu() {
    const exportMenuBtn = $("exportMenuBtn");
    const exportDropdown = $("exportDropdown");

    exportMenuBtn?.addEventListener("click", (e) => {
        e.stopPropagation();
        const isHidden = exportDropdown?.classList.toggle("hidden");
        exportMenuBtn.setAttribute("aria-expanded", String(!isHidden));
    });

    $("exportMdBtn")?.addEventListener("click", () => {
        exportConversation("md");
        exportDropdown?.classList.add("hidden");
        exportMenuBtn?.setAttribute("aria-expanded", "false");
    });

    $("exportJsonBtn")?.addEventListener("click", () => {
        exportConversation("json");
        exportDropdown?.classList.add("hidden");
        exportMenuBtn?.setAttribute("aria-expanded", "false");
    });
}

function initSpeechRecognition() {
    const micBtn = $("micBtn");
    const messageInput = $("messageInput");
    if (!micBtn) return;

    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec) {
        micBtn.title = "Dictado no soportado por este navegador";
        micBtn.classList.add("is-unsupported");
        micBtn.disabled = true;
        return;
    }

    const speechRecognizer = new SpeechRec();
    let isRecording = false;
    speechRecognizer.lang = "es-ES";
    speechRecognizer.continuous = false;
    speechRecognizer.interimResults = false;

    speechRecognizer.onstart = () => {
        isRecording = true;
        micBtn.classList.add("recording");
        showToast("Escuchando dictado...");
    };

    speechRecognizer.onresult = (e) => {
        const transcript = e.results?.[0]?.[0]?.transcript;
        if (transcript && messageInput) {
            messageInput.value = (messageInput.value + " " + transcript).trim();
            messageInput.style.height = "auto";
            messageInput.style.height = Math.min(messageInput.scrollHeight, 160) + "px";
            updateCounters();
        }
    };

    speechRecognizer.onerror = (e) => {
        console.warn("Speech recognition error:", e);
        showToast("Error en reconocimiento de voz.");
    };

    speechRecognizer.onend = () => {
        isRecording = false;
        micBtn.classList.remove("recording");
    };

    micBtn.addEventListener("click", () => {
        if (isRecording) speechRecognizer.stop();
        else speechRecognizer.start();
    });
}

function toggleAllThoughts() {
    const blocks = $("chatBox")?.querySelectorAll("details.thought-block");
    if (!blocks || !blocks.length) {
        showToast("No hay bloques de razonamiento en este chat.");
        return;
    }
    state.allThoughtsExpanded = !state.allThoughtsExpanded;
    blocks.forEach((b) => { b.open = state.allThoughtsExpanded; });
    showToast(state.allThoughtsExpanded ? "Razonamientos expandidos." : "Razonamientos colapsados.");
}

export function initQoL({ onRenderConvList, onRenderAttachments }) {
    initSmartScroll();
    initChatSearch();
    initSidebarSearch(onRenderConvList);
    initClipboardPaste(onRenderAttachments);
    initDragAndDrop(onRenderAttachments);
    initExportMenu();
    initSpeechRecognition();

    const shortcutsModal = $("shortcutsModal");
    $("shortcutsBtn")?.addEventListener("click", () => shortcutsModal?.showModal());
    $("closeShortcutsModalBtn")?.addEventListener("click", () => shortcutsModal?.close());
    $("toggleAllThoughtsBtn")?.addEventListener("click", toggleAllThoughts);
}
