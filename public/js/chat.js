/* Basilisco — Chat Send Pipeline: preparePayload, streamResponse, finalizeMessage */
import { $, state, PIN_KEY, MAX_MSGS_PER_CONV, activeConv, saveConversations, formatTime, showToast } from "./state.js";
import { updateStreamingBody, ensureKatex, isKatexReady, hasMathSyntax } from "./markdown.js";
import { updateQuota } from "./models-ui.js";
import { selectSkill } from "./skills-ui.js";
import { newConversation, renderConvList, loadActiveConv } from "./conversations.js";
import { appendMessage, addMessageActions, renderAttachments, fileToBase64 } from "./messages-dom.js";

let chatHooks = {
    scrollToBottom: () => {},
    updateCounters: () => {}
};

export function registerChatHooks(hooks) {
    chatHooks = { ...chatHooks, ...hooks };
}

function setBusy(busy) {
    $("sendBtn")?.classList.toggle("hidden", busy);
    $("stopBtn")?.classList.toggle("hidden", !busy);
    const input = $("messageInput");
    const fileInput = $("fileInput");
    if (input) input.disabled = busy;
    if (fileInput) fileInput.disabled = busy;
}

export async function sendMessage() {
    const messageInput = $("messageInput");
    if (!messageInput) return;

    const text = messageInput.value.trim();
    if (!text && state.selectedFiles.length === 0) return;

    if (text.startsWith("/")) {
        const parts = text.split(" ");
        const cmd = parts[0];
        const remainingText = parts.slice(1).join(" ");

        if (window.skillManager) {
            const skill = window.skillManager.getBySlashCommand(cmd);
            if (skill) {
                selectSkill(skill.id);
                if (!remainingText && state.selectedFiles.length === 0) {
                    messageInput.value = "";
                    chatHooks.updateCounters();
                    return;
                }
                return processAndSend(remainingText);
            }
        }
    }

    await processAndSend(text);
}

async function processAndSend(text) {
    const messageInput = $("messageInput");
    const fileInput = $("fileInput");
    const files = state.selectedFiles.slice();

    if (messageInput) {
        messageInput.value = "";
        messageInput.style.height = "auto";
    }
    state.selectedFiles = [];
    renderAttachments();
    if (fileInput) fileInput.value = "";
    chatHooks.updateCounters();
    await doSend(text, files);
}

export async function preparePayload(text, files, conv, baseMessages, truncate) {
    const modelSelect = $("modelSelect");
    const useSearch = $("useSearch");
    const useThinking = $("useThinking");

    let mediaParts = null;
    if (files.length) {
        mediaParts = await Promise.all(files.map(async (f) => {
            const b64 = await fileToBase64(f);
            return { inlineData: { data: b64.split(",")[1], mimeType: f.type } };
        }));
    }

    // Zero Prompt Echoing: solo enviamos skill_id y strict_mode, nunca reglas en message
    const resolved = window.skillManager
        ? window.skillManager.resolveForQuery(text)
        : { skillId: null, strictMode: true };

    // Historial compacto para tolerar cold starts de Vercel
    const compactHistory = baseMessages.slice(-24).map((m) => ({
        role: m.role === "ai" ? "model" : "user",
        text: m.text
    }));

    const pin = sessionStorage.getItem(PIN_KEY);
    return {
        headers: {
            "Content-Type": "application/json",
            ...(pin ? { "X-Auth-PIN": pin } : {})
        },
        body: JSON.stringify({
            message: text,
            skill_id: resolved.skillId,
            strict_mode: resolved.strictMode,
            history: compactHistory,
            interaction_id: conv.interactionId,
            model: modelSelect?.value || "flash38",
            use_search: useSearch?.checked ?? true,
            use_thinking: useThinking?.checked ?? true,
            truncate_history_at_index: truncate,
            media_parts: mediaParts
        })
    };
}

export async function streamResponse(payload, { signal, onMeta, onDelta, onDone }) {
    const res = await fetch("/api/chat", {
        method: "POST",
        headers: payload.headers,
        signal,
        body: payload.body
    });

    if (res.status === 401) {
        const authErr = new Error("Autenticación requerida");
        authErr.status = 401;
        throw authErr;
    }

    if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || `HTTP ${res.status}`);
    }

    const contentType = res.headers.get("content-type") || "";
    if (contentType.includes("application/json")) {
        const data = await res.json();
        onMeta?.({ active_model: data.active_model, fallback_used: data.fallback_used });
        onDelta?.(data.text || data.message || "");
        onDone?.(data);
        return;
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buf = "";

    const handleEvent = (raw) => {
        if (!raw.trim()) return;
        let event = "message";
        const dataLines = [];
        for (const line of raw.split("\n")) {
            if (line.startsWith("event:")) event = line.slice(6).trim();
            else if (line.startsWith("data:")) dataLines.push(line.slice(5).trim());
        }
        const data = dataLines.join("\n");
        if (!data) return;
        const obj = JSON.parse(data);
        if (event === "meta") {
            onMeta?.(obj);
        } else if (event === "delta") {
            if (obj.delta) onDelta?.(obj.delta);
        } else if (event === "done") {
            if (obj.delta) onDelta?.(obj.delta);
            onDone?.(obj);
        } else if (event === "error") {
            throw new Error(obj.error || "Error en respuesta del servidor");
        }
    };

    while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true }).replace(/\r\n/g, "\n");
        let sep;
        while ((sep = buf.indexOf("\n\n")) !== -1) {
            handleEvent(buf.slice(0, sep));
            buf = buf.slice(sep + 2);
        }
    }
    if (buf.trim()) handleEvent(buf);
}

export async function finalizeMessage(conv, aiDiv, bodyDiv, fullText, userIdx, originalText, metaInfo = {}) {
    aiDiv.classList.remove("streaming");
    const msgId = `${conv.id}-${userIdx + 1}`;
    const renderFinal = () => {
        updateStreamingBody(bodyDiv, fullText, msgId);
        chatHooks.scrollToBottom();
    };

    if (isKatexReady() || !hasMathSyntax(fullText)) {
        renderFinal();
    } else {
        await ensureKatex();
        renderFinal();
    }

    const aiTs = Date.now();
    conv.messages.push({
        role: "ai",
        text: fullText,
        ts: aiTs,
        ...(metaInfo.activeModel ? { model: metaInfo.activeModel } : {})
    });
    addMessageActions(aiDiv, userIdx + 1, "ai");

    if (conv.title === "Nueva conversación" && originalText) {
        conv.title = originalText.slice(0, 40) + (originalText.length > 40 ? "…" : "");
    }
    conv.messages = conv.messages.slice(-MAX_MSGS_PER_CONV);
    saveConversations();
    renderConvList($("convSearchInput")?.value || "");
}

export async function doSend(text, files = []) {
    let conv = activeConv();
    if (!conv) {
        newConversation();
        conv = activeConv();
    }

    const chatBox = $("chatBox");
    const prevMessages = conv.messages.slice();
    const prevInteractionId = conv.interactionId;
    const prevEditingIndex = state.editingIndex;
    const truncate = state.editingIndex;
    const baseMessages = truncate !== null ? prevMessages.slice(0, truncate) : prevMessages.slice();

    if (baseMessages.length === 0 && chatBox) chatBox.innerHTML = "";
    if (truncate !== null) {
        chatBox?.querySelectorAll(".message[data-index]").forEach((msg) => {
            const idx = parseInt(msg.dataset.index, 10);
            if (!Number.isNaN(idx) && idx >= truncate) msg.remove();
        });
        conv.messages = baseMessages.slice();
    }
    state.editingIndex = null;

    const userIdx = conv.messages.length;
    const now = Date.now();
    conv.messages.push({ role: "user", text: text || "Adjunto(s)", ts: now });
    const userDiv = appendMessage("user", text || `${files.length} adjunto(s)`, false, now, `${conv.id}-${userIdx}`);
    userDiv.dataset.index = String(userIdx);
    addMessageActions(userDiv, userIdx, "user");

    setBusy(true);
    state.currentController = new AbortController();

    const aiMsgId = `${conv.id}-${userIdx + 1}`;
    const aiDiv = document.createElement("div");
    aiDiv.className = "message ai streaming";
    aiDiv.dataset.index = String(userIdx + 1);

    const metaEl = document.createElement("div");
    metaEl.className = "message-meta";
    metaEl.textContent = `Basilisco · ${formatTime(now)}`;
    aiDiv.appendChild(metaEl);

    const bodyDiv = document.createElement("div");
    bodyDiv.className = "message-body";
    aiDiv.appendChild(bodyDiv);

    chatBox?.appendChild(aiDiv);
    chatHooks.scrollToBottom(true);

    let fullText = "";
    let rafPending = false;
    const metaInfo = { activeModel: null, fallbackNotified: false };

    const scheduleRender = () => {
        if (rafPending) return;
        rafPending = true;
        requestAnimationFrame(() => {
            rafPending = false;
            updateStreamingBody(bodyDiv, fullText, aiMsgId);
            chatHooks.scrollToBottom();
        });
    };

    try {
        const payload = await preparePayload(text, files, conv, baseMessages, truncate);

        await streamResponse(payload, {
            signal: state.currentController.signal,
            onMeta: (m) => {
                if (m.active_model) {
                    metaInfo.activeModel = m.active_model;
                    metaEl.textContent = `Basilisco · ${m.active_model} · ${formatTime(now)}`;
                }
                if (m.fallback_used && m.active_model && !metaInfo.fallbackNotified) {
                    metaInfo.fallbackNotified = true;
                    showToast(`Respaldo activo: ${m.active_model}`);
                }
            },
            onDelta: (chunk) => {
                fullText += chunk;
                scheduleRender();
            },
            onDone: (d) => {
                if (d.interaction_id) conv.interactionId = d.interaction_id;
                if (d.usage) updateQuota(d.usage);
                if (d.active_model) {
                    metaInfo.activeModel = d.active_model;
                    metaEl.textContent = `Basilisco · ${d.active_model} · ${formatTime(now)}`;
                }
                if (d.fallback_used && d.active_model && !metaInfo.fallbackNotified) {
                    metaInfo.fallbackNotified = true;
                    showToast(`Respaldo activo: ${d.active_model}`);
                }
            }
        });

        if (!fullText) throw new Error("Respuesta vacía del servidor.");
        await finalizeMessage(conv, aiDiv, bodyDiv, fullText, userIdx, text, metaInfo);
    } catch (err) {
        if (err.name === "AbortError") {
            if (fullText.trim()) {
                await finalizeMessage(conv, aiDiv, bodyDiv, `${fullText}\n\n*(Generación detenida)*`, userIdx, text, metaInfo);
            } else {
                aiDiv.remove();
                conv.messages.push({ role: "ai", text: "Generación detenida por el usuario.", ts: Date.now() });
                const sMsg = appendMessage("system", "Generación detenida.", false, Date.now());
                sMsg.dataset.index = String(userIdx + 1);
                saveConversations();
            }
        } else {
            // Restaurar estado completo sin perder historial previo tras 401 o error
            conv.messages = prevMessages;
            conv.interactionId = prevInteractionId;
            state.editingIndex = prevEditingIndex;
            loadActiveConv();

            const messageInput = $("messageInput");
            if (messageInput) messageInput.value = text;
            state.selectedFiles = files;
            renderAttachments();
            chatHooks.updateCounters();

            if (err.status === 401) {
                $("pinModal")?.showModal();
            } else {
                showToast(err.message || "Error al enviar el mensaje.");
            }
        }
    } finally {
        setBusy(false);
        state.currentController = null;
        $("messageInput")?.focus();
    }
}
