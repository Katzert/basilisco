/* Basilisco — In-Chat Text Search & Highlight Navigation */
import { $, state } from "./state.js";

const prefersReducedMotion = () =>
    typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

export function closeChatSearch() {
    const chatSearchBar = $("chatSearchBar");
    const chatSearchInput = $("chatSearchInput");
    const chatSearchCount = $("chatSearchCount");
    chatSearchBar?.classList.add("hidden");
    if (chatSearchInput) chatSearchInput.value = "";
    clearChatHighlights();
    if (chatSearchCount) chatSearchCount.textContent = "0/0";
    state.chatSearchResults = [];
    state.currentSearchIndex = -1;
}

export function openChatSearch() {
    const chatSearchBar = $("chatSearchBar");
    chatSearchBar?.classList.remove("hidden");
    $("chatSearchInput")?.focus();
    runChatSearch();
}

export function runChatSearch() {
    const chatBox = $("chatBox");
    const chatSearchInput = $("chatSearchInput");
    const chatSearchCount = $("chatSearchCount");
    if (!chatBox || !chatSearchInput) return;

    clearChatHighlights();
    const query = chatSearchInput.value.trim().toLowerCase();
    state.chatSearchResults = [];
    state.currentSearchIndex = -1;

    if (!query) {
        if (chatSearchCount) chatSearchCount.textContent = "0/0";
        return;
    }

    chatBox.querySelectorAll(".message:not(.system)").forEach((msg) => highlightNodeText(msg, query));
    state.chatSearchResults = Array.from(chatBox.querySelectorAll("mark.chat-highlight"));

    if (state.chatSearchResults.length > 0) {
        state.currentSearchIndex = 0;
        updateSearchCurrentHighlight();
    } else if (chatSearchCount) {
        chatSearchCount.textContent = "0/0";
    }
}

function highlightNodeText(rootNode, query) {
    const walker = document.createTreeWalker(rootNode, NodeFilter.SHOW_TEXT, null, false);
    const textNodes = [];
    let node;
    while ((node = walker.nextNode())) {
        if (node.parentElement && !["SCRIPT", "STYLE", "BUTTON", "KBD"].includes(node.parentElement.tagName)) {
            textNodes.push(node);
        }
    }

    textNodes.forEach((textNode) => {
        const text = textNode.nodeValue;
        const lower = text.toLowerCase();
        let idx = lower.indexOf(query);
        if (idx === -1) return;

        const span = document.createElement("span");
        let last = 0;
        while (idx !== -1) {
            span.appendChild(document.createTextNode(text.slice(last, idx)));
            const mark = document.createElement("mark");
            mark.className = "chat-highlight";
            mark.textContent = text.slice(idx, idx + query.length);
            span.appendChild(mark);
            last = idx + query.length;
            idx = lower.indexOf(query, last);
        }
        span.appendChild(document.createTextNode(text.slice(last)));
        textNode.parentNode.replaceChild(span, textNode);
    });
}

function clearChatHighlights() {
    $("chatBox")?.querySelectorAll("mark.chat-highlight").forEach((mark) => {
        const parent = mark.parentNode;
        if (parent) {
            parent.replaceChild(document.createTextNode(mark.textContent), mark);
            parent.normalize();
        }
    });
}

function nextSearchResult() {
    if (!state.chatSearchResults.length) return;
    state.currentSearchIndex = (state.currentSearchIndex + 1) % state.chatSearchResults.length;
    updateSearchCurrentHighlight();
}

function prevSearchResult() {
    if (!state.chatSearchResults.length) return;
    state.currentSearchIndex = (state.currentSearchIndex - 1 + state.chatSearchResults.length) % state.chatSearchResults.length;
    updateSearchCurrentHighlight();
}

function updateSearchCurrentHighlight() {
    const chatSearchCount = $("chatSearchCount");
    state.chatSearchResults.forEach((mark, idx) => {
        mark.classList.toggle("current", idx === state.currentSearchIndex);
    });
    if (chatSearchCount) {
        chatSearchCount.textContent = `${state.currentSearchIndex + 1}/${state.chatSearchResults.length}`;
    }
    const target = state.chatSearchResults[state.currentSearchIndex];
    if (target) {
        target.scrollIntoView({
            behavior: prefersReducedMotion() ? "auto" : "smooth",
            block: "center"
        });
    }
}

export function initChatSearch() {
    const toggleBtn = $("chatSearchToggleBtn");
    const chatSearchBar = $("chatSearchBar");
    const chatSearchInput = $("chatSearchInput");

    toggleBtn?.addEventListener("click", () => {
        const isHidden = chatSearchBar?.classList.contains("hidden");
        if (isHidden) openChatSearch();
        else closeChatSearch();
    });

    $("closeChatSearchBtn")?.addEventListener("click", closeChatSearch);
    chatSearchInput?.addEventListener("input", runChatSearch);
    chatSearchInput?.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
            e.preventDefault();
            if (e.shiftKey) prevSearchResult();
            else nextSearchResult();
        } else if (e.key === "Escape") {
            closeChatSearch();
        }
    });

    $("chatSearchPrevBtn")?.addEventListener("click", prevSearchResult);
    $("chatSearchNextBtn")?.addEventListener("click", nextSearchResult);
}
