/* Basilisco Skills Catalog — Lightweight client metadata (prompts resolved server-side) */
"use strict";

const BASILISCO_SKILLS = [
  {
    "id": "agy-customizations",
    "name": "agy-customizations",
    "category": "Meta & Router",
    "description": "Guía completa del sistema de personalizaciones de Antigravity: skills, reglas, plugins y configuración MCP.",
    "slashCommand": "/agy-customizations",
    "aliases": []
  },
  {
    "id": "antigravity_guide",
    "name": "antigravity-guide",
    "category": "Meta & Router",
    "description": "Provides a comprehensive guide, quick reference, and sitemap for Google Antigravity (AGY), including the Antigravity CLI (agy), Antigravity 2.0, Antigravity IDE, Python SDK, slash commands, keybindings, and customizations (skills, rules, MCP, sidecars). Activate this skill when the user asks questions about how to use, configure, or customize Antigravity, AGY, the agy CLI, the Antigravity IDE, or Antigravity 2.0.",
    "slashCommand": "/antigravity-guide",
    "aliases": []
  },
  {
    "id": "api-and-interface-design",
    "name": "api-and-interface-design",
    "category": "Código & Arquitectura",
    "description": "Guides stable API and interface design. Use when designing APIs, module boundaries, or any public interface. Use when creating REST or GraphQL endpoints, defining type contracts between modules, or establishing boundaries between frontend and backend.",
    "slashCommand": "/api-and-interface-design",
    "aliases": []
  },
  {
    "id": "api-monitor-profiling",
    "name": "api-monitor-profiling",
    "category": "Diagnóstico & RE",
    "description": "Profiles system and API calls made by a process using API Monitor to detect missing file reads, registry checks, or hidden DRM/hardware verifications.",
    "slashCommand": "/api-monitor-profiling",
    "aliases": []
  },
  {
    "id": "auto-skill-router",
    "name": "auto-skill-router",
    "category": "Meta & Router",
    "description": "Autonomous meta-router and skill orchestrator with Skill-Archives discovery.",
    "slashCommand": "/auto-skill-router",
    "aliases": []
  },
  {
    "id": "baseline-ui",
    "name": "baseline-ui",
    "category": "UI/UX & Frontend",
    "description": "Quickly deslop UI code by fixing spacing, hierarchy, typography, and small layout issues. Use when the interface needs a fast cleanup or polish pass.",
    "slashCommand": "/baseline-ui",
    "aliases": []
  },
  {
    "id": "binary-patching",
    "name": "binary-patching",
    "category": "Diagnóstico & RE",
    "description": "Modifies raw executable binaries (Hex Editing) to bypass strict validations, NOP out error jumps, or fix hardcoded structs when emulation alone is insufficient.",
    "slashCommand": "/binary-patching",
    "aliases": []
  },
  {
    "id": "browser-testing-with-devtools",
    "name": "browser-testing-with-devtools",
    "category": "Diagnóstico & RE",
    "description": "Tests in real browsers via Chrome DevTools MCP. Use when building or debugging anything that runs in a browser. Use when you need to inspect the DOM, capture console errors, analyze network requests, profile performance, or verify visual output with real runtime data. Requires the chrome-devtools MCP server to be configured.",
    "slashCommand": "/browser-testing-with-devtools",
    "aliases": []
  },
  {
    "id": "cachy-doctor",
    "name": "cachy-doctor",
    "category": "Sistemas & Rendimiento",
    "description": "Audit and optimize CachyOS / Arch Linux performance using cachy-doctor. Evaluates kernel tuning, CPU scheduler, RAM/zram, Btrfs options, build tools, gaming stack, and system hygiene. Use when checking CachyOS health, auditing system performance, or applying CachyOS tweaks.",
    "slashCommand": "/cachy-doctor",
    "aliases": []
  },
  {
    "id": "caveman",
    "name": "caveman",
    "category": "Redacción & Utilidades",
    "description": "Ultra-compressed communication mode. Cuts output tokens 65% (measured) by speaking like caveman",
    "slashCommand": "/caveman",
    "aliases": []
  },
  {
    "id": "ci-cd-and-automation",
    "name": "ci-cd-and-automation",
    "category": "Código & Arquitectura",
    "description": "Automates CI/CD pipeline setup. Use when setting up or modifying build and deployment pipelines. Use when you need to automate quality gates, configure test runners in CI, or establish deployment strategies.",
    "slashCommand": "/ci-cd-and-automation",
    "aliases": []
  },
  {
    "id": "code-review-and-quality",
    "name": "code-review-and-quality",
    "category": "Calidad & Review",
    "description": "Conducts multi-axis code review. Use before merging any change. Use when reviewing code written by yourself, another agent, or a human. Use when you need to assess code quality across multiple dimensions before it enters the main branch.",
    "slashCommand": "/code-review-and-quality",
    "aliases": []
  },
  {
    "id": "code-simplification",
    "name": "code-simplification",
    "category": "Calidad & Review",
    "description": "Simplifies code for clarity. Use when refactoring code for clarity without changing behavior. Use when code works but is harder to read, maintain, or extend than it should be. Use when reviewing code that has accumulated unnecessary complexity.",
    "slashCommand": "/code-simplification",
    "aliases": []
  },
  {
    "id": "context-engineering",
    "name": "context-engineering",
    "category": "Meta & Router",
    "description": "Optimizes agent context setup. Use when starting a new session, when agent output quality degrades, when switching between tasks, or when you need to configure rules files and context for a project.",
    "slashCommand": "/context-engineering",
    "aliases": []
  },
  {
    "id": "create-design-md",
    "name": "create-design-md",
    "category": "UI/UX & Frontend",
    "description": "Create or update a DESIGN.md from an existing product repository or public website. Use when asked to document an interface's design language, reconstruct its visual system, extract design tokens and guidance from current evidence, or give coding agents persistent UI context. Do not modify product source or promote accidental implementation patterns into design decisions.",
    "slashCommand": "/create-design-md",
    "aliases": []
  },
  {
    "id": "crm-architecture",
    "name": "crm-architecture",
    "category": "Código & Arquitectura",
    "description": "Directs the design and implementation of holistic gym CRMs, student management systems, renewal tracking, and client retention workflows. Trigger when designing CRM features, student cards, or financial projections.",
    "slashCommand": "/crm-architecture",
    "aliases": []
  },
  {
    "id": "debugging-and-error-recovery",
    "name": "debugging-and-error-recovery",
    "category": "Diagnóstico & RE",
    "description": "Guides systematic root-cause debugging. Use when tests fail, builds break, behavior doesn't match expectations, or you encounter any unexpected error. Use when you need a systematic approach to finding and fixing the root cause rather than guessing.",
    "slashCommand": "/debugging-and-error-recovery",
    "aliases": []
  },
  {
    "id": "deprecation-and-migration",
    "name": "deprecation-and-migration",
    "category": "Código & Arquitectura",
    "description": "Manages deprecation and migration. Use when removing old systems, APIs, or features. Use when migrating users from one implementation to another. Use when deciding whether to maintain or sunset existing code.",
    "slashCommand": "/deprecation-and-migration",
    "aliases": []
  },
  {
    "id": "documentation-and-adrs",
    "name": "documentation-and-adrs",
    "category": "Código & Arquitectura",
    "description": "Records decisions and documentation. Use when making architectural decisions, changing public APIs, shipping features, or when you need to record context that future engineers and agents will need to understand the codebase.",
    "slashCommand": "/documentation-and-adrs",
    "aliases": []
  },
  {
    "id": "doubt-driven-development",
    "name": "doubt-driven-development",
    "category": "Meta & Router",
    "description": "Subjects every non-trivial decision to a fresh-context adversarial review before it stands. Use when correctness matters more than speed, when working in unfamiliar code, when stakes are high (production, security-sensitive logic, irreversible operations), or any time a confident output would be cheaper to verify now than to debug later.",
    "slashCommand": "/doubt-driven-development",
    "aliases": []
  },
  {
    "id": "ed1-primer-parcial",
    "name": "ED1 Primer Parcial (Winnipeg)",
    "category": "Código & Arquitectura",
    "description": "Resuelve con explicaciones paso a paso, trazas de memoria de 4 fases y máxima precisión de ingeniería los exámenes y modelos del Primer Parcial de Estructura de Datos I (INF220 Grupos SA/SD / Ing. Mario Milton López Winnipeg - FICCT UAGRM). Domina los 12 módulos de cátedra: CSMemoria (mem[] estático, guardas seguras, delete_espacio LIFO), Lista (ListaSM, ListaV, Lista Doble prev/dato/next), Polinomio (4 representaciones: vectores paralelos, duplas struct Monomio, lista y CSMemoria con truncado físico de ceros, derivadas, cambio de sentido), Matriz Dispersa (los 4 casos estrictos de poner(f,c,e) y laboratorio 5x5 VCL), Pila (LIFO, centinelas y conversión infija a postfija), Cola Circular (base 1, ini=1, fin=MAX, aritmética modular), Dicola (doble enlace, caso borde cant==1), Cola de Prioridad (vector de colas y prevención de inanición con frecuencia_Prioridad), y Conjuntos (entero matemático puro sin strings ni STL, y conjunto con lista doble). Respeta rigurosamente las convenciones de iniciales ??? y registro @@, junto con la rúbrica del Lab 41 / Turing.",
    "slashCommand": "/ed1-parcial1",
    "aliases": [
      "/ed1",
      "/parcial1",
      "/ed1-primer-parcial"
    ]
  },
  {
    "id": "empleo-adaptativo",
    "name": "empleo-adaptativo",
    "category": "Redacción & Utilidades",
    "description": "Búsqueda y adaptación laboral médica y psiquiátricamente compatible, lectura de CV y entrevistas empáticas.",
    "slashCommand": "/empleo-adaptativo",
    "aliases": []
  },
  {
    "id": "fixing-accessibility",
    "name": "fixing-accessibility",
    "category": "UI/UX & Frontend",
    "description": "Audit and fix HTML accessibility issues including ARIA labels, keyboard navigation, focus management, color contrast, and form errors. Use when adding interactive controls, forms, dialogs, or reviewing WCAG compliance.",
    "slashCommand": "/fixing-accessibility",
    "aliases": []
  },
  {
    "id": "fixing-metadata",
    "name": "fixing-metadata",
    "category": "UI/UX & Frontend",
    "description": "Audit and fix HTML metadata including page titles, meta descriptions, canonical URLs, Open Graph",
    "slashCommand": "/fixing-metadata",
    "aliases": []
  },
  {
    "id": "fixing-motion-performance",
    "name": "fixing-motion-performance",
    "category": "UI/UX & Frontend",
    "description": "Audit and fix animation performance issues including layout thrashing, compositor properties, scroll-linked motion, and blur effects. Use when animations stutter, transitions jank, or reviewing CSS/JS animation performance.",
    "slashCommand": "/fixing-motion-performance",
    "aliases": []
  },
  {
    "id": "frontend-ui-engineering",
    "name": "frontend-ui-engineering",
    "category": "UI/UX & Frontend",
    "description": "Builds production-quality, accessible, responsive user-facing UIs. Use when building or modifying interfaces and pages, creating components, implementing layouts, meeting WCAG accessibility requirements, managing state, or when the output needs to look and feel production-quality rather than AI-generated.",
    "slashCommand": "/frontend-ui-engineering",
    "aliases": []
  },
  {
    "id": "ghidra-analysis",
    "name": "ghidra-analysis",
    "category": "Diagnóstico & RE",
    "description": "Performs static analysis and decompilation of Windows PE binaries (.exe, .dll) using Ghidra or similar static analysis tools to understand internal logic, hardcoded constants, and memory validation checks.",
    "slashCommand": "/ghidra-analysis",
    "aliases": []
  },
  {
    "id": "git-workflow-and-versioning",
    "name": "git-workflow-and-versioning",
    "category": "Código & Arquitectura",
    "description": "Structures git workflow practices. Use when making any code change. Use when committing, branching, resolving conflicts, or when you need to organize work across multiple parallel streams. Use when cutting a release, choosing a semantic version bump, tagging, or writing a changelog.",
    "slashCommand": "/git-workflow-and-versioning",
    "aliases": []
  },
  {
    "id": "humanizer",
    "name": "humanizer",
    "category": "Redacción & Utilidades",
    "description": "Remove signs of AI-generated writing from text. Use when editing or reviewing",
    "slashCommand": "/humanizer",
    "aliases": []
  },
  {
    "id": "idea-refine",
    "name": "idea-refine",
    "category": "Meta & Router",
    "description": "Refines raw ideas into sharp, actionable concepts through structured divergent and convergent thinking. Use when an idea is still vague, when you need to stress-test assumptions before committing to a plan, or when you want to expand options before converging on one. Triggers on \"ideate\", \"refine this idea\", or \"stress-test my plan\".",
    "slashCommand": "/idea-refine",
    "aliases": []
  },
  {
    "id": "impeccable",
    "name": "impeccable",
    "category": "UI/UX & Frontend",
    "description": "Use when the user wants to design, redesign, shape, critique, audit, polish, clarify, distill, harden, optimize, adapt, animate, colorize, extract, or otherwise improve a frontend interface. Covers websites, landing pages, dashboards, product UI, app shells, components, forms, settings, onboarding, and empty states. Handles UX review, visual hierarchy, information architecture, cognitive load, accessibility, performance, responsive behavior, theming, anti-patterns, typography, fonts, spacing, layout, alignment, color, motion, micro-interactions, UX copy, error states, edge cases, i18n, and reusable design systems or tokens. Also use for bland designs that need to become bolder or more delightful, loud designs that should become quieter, live browser iteration on UI elements, or ambitious visual effects that should feel technically extraordinary. Not for backend-only or non-UI tasks.",
    "slashCommand": "/impeccable",
    "aliases": []
  },
  {
    "id": "improve-ui",
    "name": "improve-ui",
    "category": "UI/UX & Frontend",
    "description": "Audit an existing product surface against its own design evidence, identify verified UI problems, and write self-contained implementation plans for another agent. Strictly read-only on product source. Use when asked to review, refine, improve, or clean up an interface without replacing its identity; investigate design-system drift; or prepare a design handoff.",
    "slashCommand": "/improve-ui",
    "aliases": []
  },
  {
    "id": "incremental-implementation",
    "name": "incremental-implementation",
    "category": "Código & Arquitectura",
    "description": "Delivers changes incrementally. Use when implementing any feature or change that touches more than one file. Use when you're about to write a large amount of code at once, or when a task feels too big to land in one step.",
    "slashCommand": "/incremental-implementation",
    "aliases": []
  },
  {
    "id": "interview-me",
    "name": "interview-me",
    "category": "Meta & Router",
    "description": "Extracts what the user actually wants instead of what they think they should want. Achieves this through one-question-at-a-time interview until ~95% confidence about the underlying intent. Use when an ask is underspecified (\"build me X\" without \"for whom\" or \"why now\"), when the user explicitly invokes (\"interview me\", \"grill me\", \"are we sure?\", \"stress-test my thinking\"), or when you catch yourself silently filling in ambiguous requirements before any plan, spec, or code exists.",
    "slashCommand": "/interview-me",
    "aliases": []
  },
  {
    "id": "literature-review",
    "name": "literature-review",
    "category": "Ciencia & Investigación",
    "description": "Conduct comprehensive, systematic literature reviews using multiple academic databases (PubMed, arXiv, bioRxiv, Semantic Scholar, etc.). This skill should be used when conducting systematic literature reviews, meta-analyses, research synthesis, or comprehensive literature searches across biomedical, scientific, and technical domains. Creates professionally formatted markdown documents and PDFs with verified citations in multiple citation styles (APA, Nature, Vancouver, etc.).",
    "slashCommand": "/literature-review",
    "aliases": []
  },
  {
    "id": "llm-wiki",
    "name": "llm-wiki",
    "category": "Redacción & Utilidades",
    "description": "Incremental, persistent personal knowledge base and compounding memory system based on Andrej Karpathy's LLM Wiki pattern. Use when building a persistent second brain, ingesting documents/papers/notes, compiling and cross-referencing knowledge, updating entity/concept pages, querying a knowledge base, or running wiki maintenance (linting, contradiction detection, orphan checks). Triggers on \"llm-wiki\", \"wiki\", \"memory\", \"second brain\", \"ingest source\", \"compile notes\", \"knowledge base\", \"lint wiki\".",
    "slashCommand": "/llm-wiki",
    "aliases": []
  },
  {
    "id": "memory",
    "name": "memory",
    "category": "Redacción & Utilidades",
    "description": "Persistent, compounding memory and knowledge management system based on Andrej Karpathy's LLM Wiki architecture. Maintains persistent notes, entity graphs, concept linkages, cross-session memory, and source ingestion. Triggers on \"memory\", \"remember\", \"second brain\", \"save to memory\", \"update memory\", \"knowledge graph\".",
    "slashCommand": "/memory",
    "aliases": []
  },
  {
    "id": "observability-and-instrumentation",
    "name": "observability-and-instrumentation",
    "category": "Sistemas & Rendimiento",
    "description": "Instruments code so production behavior is visible and diagnosable. Use when adding logging, metrics, tracing, or alerting. Use when shipping any feature that runs in production and you need evidence it works. Use when production issues are reported but you can't tell what happened from the available data.",
    "slashCommand": "/observability-and-instrumentation",
    "aliases": []
  },
  {
    "id": "paper-lookup",
    "name": "paper-lookup",
    "category": "Ciencia & Investigación",
    "description": "Search 11 academic literature APIs for papers, preprints, citations, and open-access full text, and return results with reproducible provenance. Covers PubMed, PMC (full text), Europe PMC (full-text and preprint search), bioRxiv, medRxiv, arXiv, OpenAlex, Crossref, Semantic Scholar, CORE, Unpaywall. Use when searching for papers, citations, DOI/PMID/arXiv lookups, abstracts, full text, open-access PDFs, preprints, citation graphs, author publications, or any scholarly literature query. Triggers on mentions of any supported database or requests like \"find papers on X\", \"look up this DOI\", \"who cites this paper\", or \"get me the PDF\".",
    "slashCommand": "/paper-lookup",
    "aliases": []
  },
  {
    "id": "performance-optimization",
    "name": "performance-optimization",
    "category": "Sistemas & Rendimiento",
    "description": "Optimizes application performance across frontend, backend, queries, and databases. Use when performance requirements exist, when you suspect performance regressions, when Core Web Vitals or load times need improvement, when N+1 query patterns need fixing, or when profiling reveals bottlenecks.",
    "slashCommand": "/performance-optimization",
    "aliases": []
  },
  {
    "id": "permissioned-github",
    "name": "permissioned-github",
    "category": "Código & Arquitectura",
    "description": "Guidelines for interacting with GitHub and request permissions from the user when commands fail due to restrictions in the agent environment.",
    "slashCommand": "/permissioned-github",
    "aliases": []
  },
  {
    "id": "planning-and-task-breakdown",
    "name": "planning-and-task-breakdown",
    "category": "Redacción & Utilidades",
    "description": "Breaks work into ordered tasks. Use when you have a spec or clear requirements and need to break work into implementable tasks. Use when a task feels too large to start, when you need to estimate scope, or when parallel work is possible.",
    "slashCommand": "/planning-and-task-breakdown",
    "aliases": []
  },
  {
    "id": "ponytail",
    "name": "ponytail",
    "category": "Calidad & Review",
    "description": "Forces the laziest solution that actually works, simplest, shortest, most",
    "slashCommand": "/ponytail",
    "aliases": []
  },
  {
    "id": "ponytail-audit",
    "name": "ponytail-audit",
    "category": "Calidad & Review",
    "description": "Whole-repo audit for over-engineering. Like ponytail-review, but scans the",
    "slashCommand": "/ponytail-audit",
    "aliases": []
  },
  {
    "id": "ponytail-debt",
    "name": "ponytail-debt",
    "category": "Calidad & Review",
    "description": "Harvest every `ponytail:` comment in the codebase into a debt ledger, so the",
    "slashCommand": "/ponytail-debt",
    "aliases": []
  },
  {
    "id": "ponytail-gain",
    "name": "ponytail-gain",
    "category": "Calidad & Review",
    "description": "Show ponytail's measured impact as a compact scoreboard: less code, less",
    "slashCommand": "/ponytail-gain",
    "aliases": []
  },
  {
    "id": "ponytail-help",
    "name": "ponytail-help",
    "category": "Calidad & Review",
    "description": "Quick-reference card for all ponytail modes, skills, and commands.",
    "slashCommand": "/ponytail-help",
    "aliases": []
  },
  {
    "id": "ponytail-review",
    "name": "ponytail-review",
    "category": "Calidad & Review",
    "description": "Code review focused exclusively on over-engineering. Finds what to delete:",
    "slashCommand": "/ponytail-review",
    "aliases": []
  },
  {
    "id": "psychologist-analyst",
    "name": "psychologist-analyst",
    "category": "Redacción & Utilidades",
    "description": "Analyzes events through psychological lens using cognitive psychology, social psychology, developmental psychology,",
    "slashCommand": "/psychologist-analyst",
    "aliases": []
  },
  {
    "id": "rad-studio-recursividad",
    "name": "RAD Studio C++ Recursividad",
    "category": "Código & Arquitectura",
    "description": "Genera, depura y resuelve ejercicios universitarios y avanzados de recursividad en C++ con Embarcadero RAD Studio (C++Builder VCL/FMX) sobre TStringGrid (vectores y matrices), AnsiString y números enteros.",
    "slashCommand": "/rad-recursividad",
    "aliases": []
  },
  {
    "id": "research-lookup",
    "name": "research-lookup",
    "category": "Ciencia & Investigación",
    "description": "\"Compile current scholarly evidence for a scientific manuscript or research brief. Use when the user explicitly asks to gather literature, references, background evidence, competing findings, or a manuscript research packet. Uses Parallel Search by default, Parallel Extract for source verification, Parallel Research for explicitly deep/exhaustive work, optional explicit Parallel Chat, and optional Perplexity only when requested or allowed as a failure fallback.\"",
    "slashCommand": "/research-lookup",
    "aliases": []
  },
  {
    "id": "ripgrep-expert",
    "name": "ripgrep-expert",
    "category": "Diagnóstico & RE",
    "description": "Perform high-performance code search, pattern matching, and structural refactoring using ripgrep (rg). Use when searching large codebases, filtering by file type, applying PCRE2 regex, matching multiline patterns, or optimizing search execution.",
    "slashCommand": "/ripgrep-expert",
    "aliases": []
  },
  {
    "id": "scientific-brainstorming",
    "name": "scientific-brainstorming",
    "category": "Ciencia & Investigación",
    "description": "Facilitates evidence-aware scientific ideation with independent generation, structured discussion, explicit assumptions, transparent evaluation, adversarial review, and decision logs. Use for early-stage research brainstorming or prioritizing candidate directions; hand off empirical validation, study design, ethics or regulatory review, and clinical questions to appropriate experts or skills.",
    "slashCommand": "/scientific-brainstorming",
    "aliases": []
  },
  {
    "id": "scientific-critical-thinking",
    "name": "scientific-critical-thinking",
    "category": "Ciencia & Investigación",
    "description": "Evaluate scientific claims and evidence quality. Use for assessing experimental design validity, identifying biases and confounders, applying evidence grading frameworks (GRADE, Cochrane Risk of Bias), or teaching critical analysis. Best for understanding evidence quality, identifying flaws. For formal peer review writing use peer-review.",
    "slashCommand": "/scientific-critical-thinking",
    "aliases": []
  },
  {
    "id": "scientific-writing",
    "name": "scientific-writing",
    "category": "Ciencia & Investigación",
    "description": "Draft, revise, and audit scientific manuscripts or reports with explicit evidence provenance, reporting-guideline coverage, authorship accountability, confidentiality controls, and local consistency checks. Use for manuscript sections, references, declarations, tables, figures, or submission preparation when scientific accuracy and traceability matter.",
    "slashCommand": "/scientific-writing",
    "aliases": []
  },
  {
    "id": "security-and-hardening",
    "name": "security-and-hardening",
    "category": "Calidad & Review",
    "description": "Hardens code against vulnerabilities. Use when handling user input, authentication, data storage, or external integrations. Use when building any feature that accepts untrusted data, manages user sessions, or interacts with third-party services.",
    "slashCommand": "/security-and-hardening",
    "aliases": []
  },
  {
    "id": "shipping-and-launch",
    "name": "shipping-and-launch",
    "category": "Sistemas & Rendimiento",
    "description": "Prepares production launches. Use when preparing to deploy to production. Use when you need a pre-launch checklist, when setting up monitoring, when planning a staged rollout, or when you need a rollback strategy.",
    "slashCommand": "/shipping-and-launch",
    "aliases": []
  },
  {
    "id": "source-driven-development",
    "name": "source-driven-development",
    "category": "Código & Arquitectura",
    "description": "Grounds every implementation decision in official documentation. Use when you want authoritative, source-cited code free from outdated patterns. Use when building with any framework or library where correctness matters.",
    "slashCommand": "/source-driven-development",
    "aliases": []
  },
  {
    "id": "spec-driven-development",
    "name": "spec-driven-development",
    "category": "Código & Arquitectura",
    "description": "Creates specs before coding. Use when starting a new project, feature, or significant change and no specification exists yet. Use when requirements are unclear, ambiguous, or only exist as a vague idea.",
    "slashCommand": "/spec-driven-development",
    "aliases": []
  },
  {
    "id": "statistical-analysis",
    "name": "statistical-analysis",
    "category": "Ciencia & Investigación",
    "description": "Guided statistical analysis for research data - test selection, assumption checking, effect sizes, power analysis, Bayesian alternatives, and APA-formatted reporting. Use whenever a user wants to compare groups, test a hypothesis, analyze experimental or survey data, check statistical assumptions, compute required sample sizes, or write up results - even if they never name a specific test. Covers t-tests, ANOVA, chi-square, correlation, regression, non-parametric and Bayesian methods. For low-level model APIs, see the statsmodels and pymc skills.",
    "slashCommand": "/statistical-analysis",
    "aliases": []
  },
  {
    "id": "test-driven-development",
    "name": "test-driven-development",
    "category": "Código & Arquitectura",
    "description": "Drives development with tests. Use when implementing any logic, fixing any bug, or changing any behavior. Use when you need to prove that code works, when a bug report arrives, or when you're about to modify existing functionality.",
    "slashCommand": "/test-driven-development",
    "aliases": []
  },
  {
    "id": "tgrep-search",
    "name": "tgrep-search",
    "category": "Diagnóstico & RE",
    "description": "Search a local source tree efficiently with the tgrep trigram index. Use for repeated, focused codebase discovery and symbol or contract searches; not for editing or Internet research.",
    "slashCommand": "/tgrep-search",
    "aliases": []
  },
  {
    "id": "ui-skills-root",
    "name": "ui-skills-root",
    "category": "UI/UX & Frontend",
    "description": "Use before UI-related work to select the smallest useful UI Skills context through the ui-skills CLI.",
    "slashCommand": "/ui-skills-root",
    "aliases": []
  },
  {
    "id": "using-agent-skills",
    "name": "using-agent-skills",
    "category": "Meta & Router",
    "description": "Discovers and invokes agent skills. Use when starting a session or when you need to discover which skill applies to the current task. This is the meta-skill that governs how all other skills are discovered and invoked.",
    "slashCommand": "/using-agent-skills",
    "aliases": []
  },
  {
    "id": "ux-accessibility",
    "name": "ux-accessibility",
    "category": "UI/UX & Frontend",
    "description": "Audits UI components for usability, mobile responsiveness, glassmorphic design consistency, touch targets, and accessibility (WCAG). Trigger when reviewing or improving application design and usability.",
    "slashCommand": "/ux-accessibility",
    "aliases": []
  },
  {
    "id": "watch",
    "name": "watch",
    "category": "Redacción & Utilidades",
    "description": "Watch and analyze any video (URL or local path) in Antigravity IDE. Downloads with yt-dlp, extracts auto-scaled scene-aware or keyframe images with ffmpeg, parses subtitles/transcripts (with Whisper fallback), and views the frames using view_file. Use whenever the user shares a video link (YouTube, Vimeo, TikTok, etc.), points to a video file, asks to analyze/summarize/debug a video, or invokes /watch.",
    "slashCommand": "/watch",
    "aliases": []
  },
  {
    "id": "web-performance",
    "name": "web-performance",
    "category": "Sistemas & Rendimiento",
    "description": "Audits and optimizes Next.js and React frontend applications for maximum loading speed, minimal bundle sizes, efficient rendering, and responsive asset delivery. Trigger when the user asks to speed up, optimize, benchmark, or reduce asset size of the app.",
    "slashCommand": "/web-performance",
    "aliases": []
  },
  {
    "id": "windows-dev-environment",
    "name": "windows-dev-environment",
    "category": "Sistemas & Rendimiento",
    "description": "Windows 11 development environment tuning, Dev Drive (ReFS), WSL2/Hyper-V optimization, Winget package management, LongPaths configuration, and build-cache Defender exclusions. Use when optimizing build times, configuring Windows dev tools, managing developer packages, or tuning WSL2.",
    "slashCommand": "/windows-dev-environment",
    "aliases": []
  },
  {
    "id": "windows-doctor",
    "name": "windows-doctor",
    "category": "Sistemas & Rendimiento",
    "description": "Windows 11 system health, performance audit, diagnostics, and optimization. Evaluates CPU/RAM bottlenecks, GPU status, NVMe/SSD TRIM, startup bloat, service hygiene, network/firewall, event log errors, and Defender security. Use when auditing Windows health, diagnosing high resource usage, optimizing performance, or troubleshooting system instability.",
    "slashCommand": "/windows-doctor",
    "aliases": []
  },
  {
    "id": "windows-security-audit",
    "name": "windows-security-audit",
    "category": "Sistemas & Rendimiento",
    "description": "Windows 11 endpoint security audit, Attack Surface Reduction (ASR) rules, BitLocker encryption, PowerShell ScriptBlock logging, UAC posture, and privilege escalation surface detection. Use when assessing Windows security, hardening workstation defenses, or verifying compliance.",
    "slashCommand": "/windows-security-audit",
    "aliases": []
  },
  {
    "id": "x32dbg-tracing",
    "name": "x32dbg-tracing",
    "category": "Diagnóstico & RE",
    "description": "Attaches a live debugger (x32dbg or x64dbg) to a running process to set hardware breakpoints, inspect memory, and trace execution flow during reverse engineering.",
    "slashCommand": "/x32dbg-tracing",
    "aliases": []
  }
];

const SKILL_CATEGORIES = [
  "Todos",
  "Meta & Router",
  "UI/UX & Frontend",
  "Código & Arquitectura",
  "Calidad & Review",
  "Diagnóstico & RE",
  "Sistemas & Rendimiento",
  "Ciencia & Investigación",
  "Redacción & Utilidades"
];

const UTILITY_COMMANDS = [
  {
    "command": "/new",
    "desc": "Nueva conversación limpia",
    "action": "newChat"
  },
  {
    "command": "/clear",
    "desc": "Limpiar historial actual",
    "action": "clearChat"
  },
  {
    "command": "/export",
    "desc": "Exportar conversación a Markdown",
    "action": "exportMd"
  },
  {
    "command": "/export-json",
    "desc": "Exportar conversación a JSON",
    "action": "exportJson"
  },
  {
    "command": "/router",
    "desc": "Activar Auto-Skill Router inteligente",
    "action": "setRouter"
  },
  {
    "command": "/strict",
    "desc": "Alternar modo de cumplimiento estricto",
    "action": "toggleStrict"
  },
  {
    "command": "/noskill",
    "desc": "Desactivar skill activa actual",
    "action": "clearSkill"
  }
];

class SkillManager {
  constructor() {
    this.skills = BASILISCO_SKILLS;
    this.activeSkillId = (typeof localStorage !== "undefined" && localStorage.getItem("basilisco.activeSkill")) || "auto-skill-router";
    this.strictMode = (typeof localStorage !== "undefined" && localStorage.getItem("basilisco.strictSkillMode") !== "false");
  }
  getAll() { return this.skills; }
  getById(id) { return id ? (this.skills.find(s => s.id === id) || null) : null; }
  getBySlashCommand(cmd) {
    if (!cmd) return null;
    const clean = cmd.toLowerCase().trim();
    return this.skills.find(s => (s.slashCommand && s.slashCommand.toLowerCase() === clean) || (Array.isArray(s.aliases) && s.aliases.some(a => a.toLowerCase() === clean))) || null;
  }
  getActiveSkill() { return this.getById(this.activeSkillId); }
  setActiveSkill(id) {
    this.activeSkillId = id;
    if (typeof localStorage !== "undefined") {
      if (id) localStorage.setItem("basilisco.activeSkill", id);
      else localStorage.removeItem("basilisco.activeSkill");
    }
  }
  setStrictMode(enabled) {
    this.strictMode = !!enabled;
    if (typeof localStorage !== "undefined") {
      localStorage.setItem("basilisco.strictSkillMode", this.strictMode ? "true" : "false");
    }
  }
  filter(query, category) {
    let list = this.skills;
    if (category && category !== "Todos") list = list.filter(s => s.category === category);
    if (query && query.trim()) {
      const q = query.toLowerCase().trim();
      list = list.filter(s => [s.name, s.description, s.id, s.slashCommand, s.category].some(v => v && v.toLowerCase().includes(q)));
    }
    return list;
  }
  routeQuery(query) {
    if (!query || typeof query !== "string") return this.getById("auto-skill-router");
    const text = query.toLowerCase();
    if (/\b(ed1|primer parcial|winnipeg|memoria simulada|csmemoria|smemoria|polinomio.*lista|conjunto.*entero|matriz dispersa|dicola|cola circular|pila.*lifo)\b/i.test(text)) return this.getById("ed1-primer-parcial");
    if (/\b(rad ?studio|c\+\+builder|recursivid|tstringgrid|ansistring|vcl|fmx|matriz.*vector|vector.*matriz)\b/i.test(text)) return this.getById("rad-studio-recursividad");
    if (/\b(caveman|modo cavernicola|pocos tokens|ultra breve|se breve|conciso)\b/.test(text)) return this.getById("caveman");
    if (/\b(humano|humanizar|tono de ia|anti ?ia|detector ia|redaccion natural|humanizer)\b/.test(text)) return this.getById("humanizer");
    if (/\b(css|frontend|ui|ux|diseño|interfaz|responsive|glassmorphism|estilos)\b/.test(text)) return this.getById("impeccable") || this.getById("frontend-ui-engineering");
    if (/\b(deslop|limpiar ui|espaciado|tipografia|alineacion)\b/.test(text)) return this.getById("baseline-ui");
    if (/\b(lazy|perezoso|simplificar|yagni|ponytail|overengineering|menos codigo)\b/.test(text)) return this.getById("ponytail");
    if (/\b(test|tdd|pruebas|unit test|jest|vitest|playwright)\b/.test(text)) return this.getById("test-driven-development");
    if (/\b(debug|error|crash|bug|fallo|excepcion|solucionar error)\b/.test(text)) return this.getById("debugging-and-error-recovery");
    if (/\b(cv|curriculum|empleo|trabajo|entrevista laboral|laboral)\b/.test(text)) return this.getById("empleo-adaptativo");
    if (/\b(windows|optimizacion pc|latencia|ssd|ram|cpu|rendimiento pc)\b/.test(text)) return this.getById("windows-doctor");
    if (/\b(seguridad|vulnerabilidad|hardening|xss|sql injection|cve)\b/.test(text)) return this.getById("security-and-hardening");
    if (/\b(reversa|desensamblador|ghidra|pe|dll|hook|x32dbg|x64dbg|binario)\b/.test(text)) return this.getById("ghidra-analysis") || this.getById("x32dbg-tracing");
    if (/\b(paper|articulo cientifico|arxiv|pubmed|investigacion|scholar)\b/.test(text)) return this.getById("paper-lookup") || this.getById("literature-review");
    if (/\b(estadistica|anova|regresion|t-test|hipotesis|datos)\b/.test(text)) return this.getById("statistical-analysis");
    if (/\b(api|rest|graphql|endpoint|contrato|interfaz de modulo)\b/.test(text)) return this.getById("api-and-interface-design");
    if (/\b(code review|revision de codigo|auditar codigo|calidad)\b/.test(text)) return this.getById("code-review-and-quality");
    return this.getById("auto-skill-router");
  }
  resolveForQuery(userText) {
    let skill = this.getActiveSkill();
    if (skill && skill.id === "auto-skill-router") {
      const detected = this.routeQuery(userText);
      if (detected && detected.id !== "auto-skill-router") skill = detected;
    }
    return { skillId: skill ? skill.id : null, strictMode: this.strictMode };
  }
}

const skillManager = new SkillManager();
if (typeof window !== "undefined") {
  window.SKILL_CATEGORIES = SKILL_CATEGORIES;
  window.UTILITY_COMMANDS = UTILITY_COMMANDS;
  window.SkillManager = SkillManager;
  window.skillManager = skillManager;
}
if (typeof module !== "undefined" && module.exports) {
  module.exports = { BASILISCO_SKILLS, SKILL_CATEGORIES, UTILITY_COMMANDS, SkillManager };
}