/* Basilisco — Markdown, KaTeX, Deterministic Code Blocks & Flicker-Free Streaming */
import { escapeHtml } from "./state.js";
import { COPY_ICON_SVG, CHECK_ICON_SVG } from "./icons.js";

let katexReady = false;
let katexPromise = null;

export function isKatexReady() {
    return katexReady;
}

export function hasMathSyntax(text) {
    return /(\$\$?.+?\$\$?)/s.test(text || "");
}

export function ensureKatex() {
    if (katexPromise) return katexPromise;
    katexPromise = new Promise((resolve) => {
        const css = document.createElement("link");
        css.rel = "stylesheet";
        css.href = "https://cdn.jsdelivr.net/npm/katex@0.16.8/dist/katex.min.css";
        document.head.appendChild(css);

        const s1 = document.createElement("script");
        s1.src = "https://cdn.jsdelivr.net/npm/katex@0.16.8/dist/katex.min.js";
        s1.onload = () => {
            const s2 = document.createElement("script");
            s2.src = "https://cdn.jsdelivr.net/npm/marked-katex-extension/lib/index.umd.js";
            s2.onload = () => {
                if (typeof window.marked !== "undefined" && typeof window.markedKatex !== "undefined") {
                    window.marked.use(window.markedKatex({ throwOnError: false }));
                }
                katexReady = true;
                resolve();
            };
            s2.onerror = () => resolve();
            document.head.appendChild(s2);
        };
        s1.onerror = () => resolve();
        document.head.appendChild(s1);
    });
    return katexPromise;
}

export function parseMarkdown(text, msgId = "0") {
    if (!text) return "";
    try {
        if (hasMathSyntax(text) && !katexReady) {
            ensureKatex();
        }

        let processedText = text;
        if (/<think(?:\s+[^>]*)?>/i.test(processedText) && !/<\/think>/i.test(processedText)) {
            processedText += "\n</think>";
        }

        let html = "";
        let thoughtIdx = 0;
        const re = /<think(?:\s+[^>]*)?>([\s\S]*?)<\/think>/gi;
        let last = 0;
        let m;
        while ((m = re.exec(processedText)) !== null) {
            html += window.marked.parse(processedText.slice(last, m.index));
            const inner = m[1].trim();
            const innerHtml = inner ? window.marked.parse(inner) : "";
            const thoughtId = `thought-${msgId}-${thoughtIdx++}`;
            html += `<details class="thought-block" data-thought-id="${thoughtId}" open><summary>Pensamiento analítico</summary><div>${innerHtml}</div></details>`;
            last = m.index + m[0].length;
        }
        html += window.marked.parse(processedText.slice(last));

        html = window.DOMPurify.sanitize(html, {
            ADD_TAGS: [
                "details", "summary", "math", "semantics", "mrow", "mi", "mo", "mn", "ms", "mspace",
                "munderover", "mfrac", "msqrt", "mroot", "mstyle", "merror", "mpadded", "mphantom",
                "mfenced", "menclose", "msub", "msup", "msubsup", "mtable", "mtr", "mtd",
                "maligngroup", "malignmark", "mlabeledtr", "mstack", "mlongdiv", "msgroup",
                "msrow", "mscarries", "mscarry", "maction", "annotation", "annotation-xml"
            ],
            ADD_ATTR: [
                "open", "data-thought-id", "display", "xmlns", "href", "mathvariant",
                "mathcolor", "mathbackground", "mathsize", "dir", "fontfamily", "fontweight",
                "fontstyle", "fontsize", "color", "background", "class"
            ]
        });

        let codeIdx = 0;
        html = html.replace(/<pre><code(.*?)>([\s\S]*?)<\/code><\/pre>/gi, (_match, attrs, codeContent) => {
            const id = `code-${msgId}-${codeIdx++}`;
            const langMatch = attrs.match(/class=["'].*?language-([a-zA-Z0-9_\-+]+).*?["']/i);
            const lang = langMatch ? langMatch[1] : "código";

            return `
                <div class="code-block-wrapper" data-code-wrapper="${id}">
                    <div class="code-header">
                        <div class="code-header-left">
                            <span class="code-lang">${escapeHtml(lang)}</span>
                        </div>
                        <div class="code-actions">
                            <button type="button" class="code-btn code-wrap-btn" data-action="toggle-wrap" data-code-id="${id}">Ajustar</button>
                            <button type="button" class="code-btn copy-btn" data-action="copy-code" data-code-id="${id}">
                                ${COPY_ICON_SVG}
                                <span>Copiar</span>
                            </button>
                        </div>
                    </div>
                    <pre><code id="${id}"${attrs}>${codeContent}</code></pre>
                </div>
            `;
        });

        html = html.replace(/<a\s+(?:(?!(?:target=|_blank))[^>])+>/gi, (tag) =>
            tag.replace("<a ", '<a target="_blank" rel="noopener noreferrer" ')
        );

        return html;
    } catch (e) {
        console.error("Markdown parse error:", e);
        return `<pre class="markdown-fallback">${escapeHtml(text)}</pre>`;
    }
}

/**
 * Updates message body DOM incrementally during SSE streaming without
 * resetting completed <details> toggle state or code block copy/wrap UI.
 */
export function updateStreamingBody(bodyDiv, text, msgId) {
    const newHtml = parseMarkdown(text, msgId);
    const temp = document.createElement("div");
    temp.innerHTML = newHtml;

    const userThoughtStates = bodyDiv._thoughtStates || new Map();
    bodyDiv._thoughtStates = userThoughtStates;

    const wrappedCodes = new Set();
    const copiedCodes = new Set();
    bodyDiv.querySelectorAll(".code-block-wrapper[data-code-wrapper]").forEach((wrap) => {
        const cid = wrap.dataset.codeWrapper;
        if (wrap.querySelector("pre.wrapped")) wrappedCodes.add(cid);
        if (wrap.querySelector(".copy-btn.copied")) copiedCodes.add(cid);
    });

    const newChildren = Array.from(temp.children);
    const oldChildren = Array.from(bodyDiv.children);

    // Replace/append node-by-node, skipping completed prefix nodes whose content did not change
    let i = 0;
    for (; i < newChildren.length; i++) {
        const newNode = newChildren[i];
        const oldNode = oldChildren[i];
        const isLast = i === newChildren.length - 1;

        if (oldNode && !isLast) {
            if (oldNode.tagName === newNode.tagName) {
                if (oldNode.matches("details.thought-block") && newNode.matches("details.thought-block")) {
                    const oldInner = oldNode.querySelector("div")?.innerHTML;
                    const newInner = newNode.querySelector("div")?.innerHTML;
                    if (oldInner === newInner) continue;
                } else if (oldNode.matches(".code-block-wrapper") && newNode.matches(".code-block-wrapper")) {
                    const oldCode = oldNode.querySelector("code")?.textContent;
                    const newCode = newNode.querySelector("code")?.textContent;
                    if (oldCode === newCode) continue;
                } else if (oldNode.outerHTML === newNode.outerHTML) {
                    continue;
                }
            }
        }

        // Preserve user-controlled state before inserting newNode
        if (newNode.matches("details.thought-block")) {
            const tid = newNode.dataset.thoughtId;
            if (tid && userThoughtStates.has(tid)) {
                newNode.open = userThoughtStates.get(tid);
            }
        }
        newNode.querySelectorAll?.("details.thought-block").forEach((d) => {
            const tid = d.dataset.thoughtId;
            if (tid && userThoughtStates.has(tid)) d.open = userThoughtStates.get(tid);
        });

        const applyCodeStates = (wrap) => {
            const cid = wrap.dataset.codeWrapper;
            if (!cid) return;
            if (wrappedCodes.has(cid)) {
                wrap.querySelector("pre")?.classList.add("wrapped");
                const wb = wrap.querySelector(".code-wrap-btn");
                if (wb) wb.textContent = "Desajustar";
            }
            if (copiedCodes.has(cid)) {
                const cb = wrap.querySelector(".copy-btn");
                if (cb) {
                    cb.classList.add("copied");
                    cb.innerHTML = `${CHECK_ICON_SVG}<span>Copiado</span>`;
                }
            }
        };

        if (newNode.matches(".code-block-wrapper")) applyCodeStates(newNode);
        newNode.querySelectorAll?.(".code-block-wrapper").forEach(applyCodeStates);

        if (oldNode) {
            bodyDiv.replaceChild(newNode, oldNode);
        } else {
            bodyDiv.appendChild(newNode);
        }
    }

    while (bodyDiv.children.length > newChildren.length) {
        bodyDiv.lastElementChild.remove();
    }
}

export function initMarkdownDelegation(chatBox) {
    if (!chatBox) return;

    chatBox.addEventListener("click", (e) => {
        const summary = e.target.closest("details.thought-block > summary");
        if (summary) {
            const details = summary.parentElement;
            const bodyDiv = details.closest(".message-body");
            const tid = details.dataset.thoughtId;
            if (bodyDiv && tid) {
                if (!bodyDiv._thoughtStates) bodyDiv._thoughtStates = new Map();
                // Native toggle runs after click, so store the upcoming state
                bodyDiv._thoughtStates.set(tid, !details.open);
            }
            return;
        }

        const codeBtn = e.target.closest("[data-action]");
        if (!codeBtn) return;

        const action = codeBtn.dataset.action;
        const codeId = codeBtn.dataset.codeId;
        if (!codeId) return;

        if (action === "copy-code") {
            const el = document.getElementById(codeId);
            if (!el) return;
            navigator.clipboard?.writeText(el.innerText).then(() => {
                codeBtn.classList.add("copied");
                codeBtn.innerHTML = `${CHECK_ICON_SVG}<span>Copiado</span>`;
                clearTimeout(codeBtn._copyTimer);
                codeBtn._copyTimer = setTimeout(() => {
                    codeBtn.classList.remove("copied");
                    codeBtn.innerHTML = `${COPY_ICON_SVG}<span>Copiar</span>`;
                }, 2000);
            });
        } else if (action === "toggle-wrap") {
            const el = document.getElementById(codeId);
            const pre = el?.closest("pre");
            if (!pre) return;
            const isWrapped = pre.classList.toggle("wrapped");
            codeBtn.textContent = isWrapped ? "Desajustar" : "Ajustar";
        }
    });
}
