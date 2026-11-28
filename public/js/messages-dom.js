/* Basilisco — Message DOM Rendering, Delegated Actions, TTS & Attachments */
import { $, state, activeConv, escapeHtml, formatTime, showToast } from "./state.js";
import {
    COPY_ICON_SVG, EDIT_ICON_SVG, RETRY_ICON_SVG, SPEAK_ICON_SVG, STOP_SPEAK_ICON_SVG
} from "./icons.js";
import { parseMarkdown } from "./markdown.js";

let domHooks = {
    scrollToBottom: () => {},
    updateCounters: () => {},
    onSendText: () => {}
};

export function registerMessageDomHooks(hooks) {
    domHooks = { ...domHooks, ...hooks };
}

export function appendMessage(sender, text, doParse = true, timestamp = Date.now(), msgId = "0", modelLabel = null) {
    const chatBox = $("chatBox");
    const div = document.createElement("div");
    div.className = `message ${sender}`;

    const meta = document.createElement("div");
    meta.className = "message-meta";
    const author = sender === "user" ? "Tú" : (modelLabel ? `Basilisco · ${modelLabel}` : "Basilisco");
    meta.textContent = `${author} · ${formatTime(timestamp)}`;
    div.appendChild(meta);

    const body = document.createElement("div");
    body.className = "message-body";
    body.innerHTML = (sender === "ai" && doParse !== false) ? parseMarkdown(text, msgId) : escapeHtml(text);
    div.appendChild(body);

    chatBox.appendChild(div);
    domHooks.scrollToBottom();
    return div;
}

export function addMessageActions(div, index, role) {
    const actions = document.createElement("div");
    actions.className = "message-actions";

    const makeBtn = (action, icon, label) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "action-btn";
        btn.dataset.msgAction = action;
        btn.dataset.msgIndex = String(index);
        btn.innerHTML = `${icon}<span>${label}</span>`;
        return btn;
    };

    actions.appendChild(makeBtn("copy", COPY_ICON_SVG, "Copiar"));
    if (role === "user") {
        actions.appendChild(makeBtn("edit", EDIT_ICON_SVG, "Editar"));
        actions.appendChild(makeBtn("retry", RETRY_ICON_SVG, "Reintentar"));
    } else if (role === "ai") {
        actions.appendChild(makeBtn("regen", RETRY_ICON_SVG, "Regenerar"));
        actions.appendChild(makeBtn("tts", SPEAK_ICON_SVG, "Escuchar"));
    }

    div.appendChild(actions);
}

export function initChatActionsDelegation() {
    const chatBox = $("chatBox");
    if (!chatBox) return;

    chatBox.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-msg-action]");
        if (!btn) return;
        const action = btn.dataset.msgAction;
        const index = parseInt(btn.dataset.msgIndex, 10);
        const conv = activeConv();
        if (!conv || Number.isNaN(index)) return;
        const msg = conv.messages[index];
        if (!msg) return;

        if (action === "copy") {
            navigator.clipboard?.writeText(msg.text).then(() => showToast("Mensaje copiado al portapapeles."));
        } else if (action === "edit") {
            const input = $("messageInput");
            if (input) {
                input.value = msg.text;
                state.editingIndex = index;
                input.focus();
                domHooks.updateCounters();
            }
        } else if (action === "retry") {
            state.editingIndex = index;
            domHooks.onSendText(msg.text);
        } else if (action === "regen" && index > 0) {
            const prevUserMsg = conv.messages[index - 1];
            if (prevUserMsg && prevUserMsg.role === "user") {
                state.editingIndex = index - 1;
                domHooks.onSendText(prevUserMsg.text);
            }
        } else if (action === "tts") {
            speakMessage(msg.text, btn);
        }
    });
}

function speakMessage(text, btn) {
    if (!window.speechSynthesis) {
        showToast("Text-to-Speech no soportado.");
        return;
    }
    if (window.speechSynthesis.speaking) {
        window.speechSynthesis.cancel();
        btn.innerHTML = `${SPEAK_ICON_SVG}<span>Escuchar</span>`;
        return;
    }

    const clean = text.replace(/<think>[\s\S]*?<\/think>/g, "").replace(/[`#*_\[\]()]/g, "");
    const utter = new SpeechSynthesisUtterance(clean);
    utter.lang = "es-ES";
    btn.innerHTML = `${STOP_SPEAK_ICON_SVG}<span>Detener</span>`;

    const resetBtn = () => {
        btn.innerHTML = `${SPEAK_ICON_SVG}<span>Escuchar</span>`;
    };
    utter.onend = resetBtn;
    utter.onerror = resetBtn;
    window.speechSynthesis.speak(utter);
}

export function renderAttachments() {
    const preview = $("attachmentsPreview");
    if (!preview) return;

    state.attachmentObjectUrls.forEach((url) => URL.revokeObjectURL(url));
    state.attachmentObjectUrls = [];
    preview.innerHTML = "";

    state.selectedFiles.forEach((file, index) => {
        const thumb = document.createElement("div");
        thumb.className = "attachment-thumb";
        if (file.type.startsWith("image/")) {
            const img = document.createElement("img");
            const objUrl = URL.createObjectURL(file);
            state.attachmentObjectUrls.push(objUrl);
            img.src = objUrl;
            img.alt = file.name;
            thumb.appendChild(img);
        } else {
            const nameSpan = document.createElement("span");
            nameSpan.textContent = file.name.length > 14 ? file.name.slice(0, 14) + "…" : file.name;
            thumb.title = file.name;
            thumb.appendChild(nameSpan);
        }
        const remove = document.createElement("button");
        remove.type = "button";
        remove.className = "remove-thumb";
        remove.textContent = "✕";
        remove.setAttribute("aria-label", `Quitar ${file.name}`);
        remove.addEventListener("click", () => {
            state.selectedFiles.splice(index, 1);
            renderAttachments();
        });
        thumb.appendChild(remove);
        preview.appendChild(thumb);
    });
}

export const fileToBase64 = (file) => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
});
