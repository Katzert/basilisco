/* Basilisco — Skills Explorer Modal & Active Skill Bar */
import { $, escapeHtml, showToast } from "./state.js";
import { getSkillIconSvg, CHECK_ICON_SVG } from "./icons.js";
import { initSlashMenu } from "./slash-menu.js";

let currentSkillCategory = "Todos";

export function initSkillsUI(actions = {}) {
    const sm = window.skillManager;
    if (!sm) return;

    initSlashMenu({ ...actions, onSelectSkill: selectSkill });

    const total = sm.getAll().length;
    const countTag = $("skillsCountTag");
    if (countTag) countTag.textContent = String(total);

    const modalTitle = $("skillsModalTitle");
    if (modalTitle) modalTitle.textContent = `Catálogo de ${total} Skills`;

    syncActiveSkillDisplay();

    const tabsEl = $("skillsCategoryTabs");
    if (tabsEl && Array.isArray(window.SKILL_CATEGORIES)) {
        tabsEl.innerHTML = "";
        window.SKILL_CATEGORIES.forEach((cat) => {
            const tab = document.createElement("button");
            tab.type = "button";
            tab.className = "category-tab" + (cat === currentSkillCategory ? " active" : "");
            tab.setAttribute("role", "tab");
            tab.setAttribute("aria-selected", cat === currentSkillCategory ? "true" : "false");
            tab.textContent = cat;
            tab.addEventListener("click", () => {
                currentSkillCategory = cat;
                tabsEl.querySelectorAll(".category-tab").forEach((t) => {
                    t.classList.remove("active");
                    t.setAttribute("aria-selected", "false");
                });
                tab.classList.add("active");
                tab.setAttribute("aria-selected", "true");
                renderSkillsGrid();
            });
            tabsEl.appendChild(tab);
        });
    }

    renderSkillsGrid();

    const skillsModal = $("skillsModal");
    const skillSearchInput = $("skillSearchInput");
    const clearSkillSearchBtn = $("clearSkillSearchBtn");
    const strictSkillCheckbox = $("strictSkillCheckbox");
    const modalStrictCheckbox = $("modalStrictCheckbox");

    $("skillsBtn")?.addEventListener("click", openSkillsModal);
    $("changeSkillBtn")?.addEventListener("click", openSkillsModal);
    $("subbarSkillName")?.addEventListener("click", openSkillsModal);
    $("closeSkillsModalBtn")?.addEventListener("click", closeSkillsModal);

    skillsModal?.addEventListener("click", (e) => {
        if (e.target === skillsModal) closeSkillsModal();
    });

    skillSearchInput?.addEventListener("input", (e) => {
        const val = e.target.value.trim();
        clearSkillSearchBtn?.classList.toggle("hidden", !val);
        renderSkillsGrid();
    });

    clearSkillSearchBtn?.addEventListener("click", () => {
        if (!skillSearchInput) return;
        skillSearchInput.value = "";
        clearSkillSearchBtn.classList.add("hidden");
        renderSkillsGrid();
        skillSearchInput.focus();
    });

    $("resetToRouterBtn")?.addEventListener("click", () => {
        selectSkill("auto-skill-router");
        closeSkillsModal();
    });

    $("clearSkillBtn")?.addEventListener("click", () => {
        selectSkill("auto-skill-router");
    });

    if (strictSkillCheckbox) strictSkillCheckbox.checked = sm.strictMode;
    if (modalStrictCheckbox) modalStrictCheckbox.checked = sm.strictMode;

    const handleStrictChange = (checked) => {
        sm.setStrictMode(checked);
        if (strictSkillCheckbox) strictSkillCheckbox.checked = checked;
        if (modalStrictCheckbox) modalStrictCheckbox.checked = checked;
        showToast(checked ? "Modo Obligatorio Estricto activado" : "Modo Obligatorio desactivado");
    };

    strictSkillCheckbox?.addEventListener("change", (e) => handleStrictChange(e.target.checked));
    modalStrictCheckbox?.addEventListener("change", (e) => handleStrictChange(e.target.checked));
}

export function openSkillsModal() {
    const skillsModal = $("skillsModal");
    if (!skillsModal) return;
    renderSkillsGrid();
    try {
        if (!skillsModal.open) skillsModal.showModal();
    } catch {
        skillsModal.setAttribute("open", "");
    }
    $("skillSearchInput")?.focus();
}

export function closeSkillsModal() {
    const skillsModal = $("skillsModal");
    if (skillsModal?.open) skillsModal.close();
}

export function renderSkillsGrid() {
    const sm = window.skillManager;
    const skillsGrid = $("skillsGrid");
    const skillsCountDisplay = $("skillsCountDisplay");
    const skillSearchInput = $("skillSearchInput");
    if (!sm || !skillsGrid) return;

    const query = skillSearchInput?.value || "";
    const skills = sm.filter(query, currentSkillCategory);
    const total = sm.getAll().length;

    if (skillsCountDisplay) {
        skillsCountDisplay.textContent = `Mostrando ${skills.length} de ${total} skills`;
    }
    skillsGrid.innerHTML = "";

    if (skills.length === 0) {
        const empty = document.createElement("div");
        empty.className = "skills-grid-empty";
        empty.textContent = "No se encontraron skills que coincidan con la búsqueda.";
        skillsGrid.appendChild(empty);
        return;
    }

    const activeId = sm.activeSkillId;
    skills.forEach((skill) => {
        const isActive = skill.id === activeId;
        const card = document.createElement("button");
        card.type = "button";
        card.className = "skill-card" + (isActive ? " active" : "");

        card.innerHTML = `
            <div class="skill-card-top">
                <span class="skill-card-icon">${getSkillIconSvg(skill)}</span>
                <span class="skill-card-name" title="${escapeHtml(skill.name)}">${escapeHtml(skill.name)}</span>
                <span class="skill-card-cat">${escapeHtml(skill.category)}</span>
            </div>
            <span class="skill-card-cmd">${escapeHtml(skill.slashCommand)}</span>
            <div class="skill-card-desc" title="${escapeHtml(skill.description)}">${escapeHtml(skill.description)}</div>
            <div class="skill-card-footer">
                <span class="skill-activate-badge">${isActive ? `${CHECK_ICON_SVG} Activa` : "Activar"}</span>
            </div>
        `;

        card.addEventListener("click", () => {
            selectSkill(skill.id);
            closeSkillsModal();
        });

        skillsGrid.appendChild(card);
    });
}

export function selectSkill(skillId) {
    const sm = window.skillManager;
    if (!sm) return;
    sm.setActiveSkill(skillId);
    syncActiveSkillDisplay();
    renderSkillsGrid();
    const skill = sm.getActiveSkill();
    showToast(`Skill activa: ${skill ? skill.name : "Ninguna"}`);
}

export function syncActiveSkillDisplay() {
    const sm = window.skillManager;
    if (!sm) return;
    const skill = sm.getActiveSkill();
    const topIcon = $("topSkillIcon");
    const topName = $("topSkillName");
    const subIcon = $("subbarSkillIcon");
    const subName = $("subbarSkillName");
    const clearSkillBtn = $("clearSkillBtn");

    const iconHtml = getSkillIconSvg(skill);
    if (topIcon) topIcon.innerHTML = iconHtml;
    if (subIcon) subIcon.innerHTML = iconHtml;

    if (skill) {
        if (topName) topName.textContent = skill.name;
        if (subName) subName.textContent = skill.name;
        clearSkillBtn?.classList.toggle("hidden", skill.id === "auto-skill-router");
    } else {
        if (topName) topName.textContent = "Sin Skill";
        if (subName) subName.textContent = "Sin Skill";
        clearSkillBtn?.classList.add("hidden");
    }
}
