# Plan de Auditoría y Mejora Arquitectónica: Basilisco + TeleChat

## 1. Resumen Ejecutivo e Insumo de Grafos (Graphify)

Auditoría ejecutada sobre `Katzert/basilisco` (commit `677ad5e`, despliegue en `https://basilisco-one.vercel.app`) tras generar el grafo de conocimiento con **Graphify**:
- **Métricas del grafo** (`graphify-out/GRAPH_REPORT.md`): **585 nodos · 1,251 aristas · 26 comunidades** (98% `EXTRACTED`, 2% `INFERRED`, 0% `AMBIGUOUS`).
- **Diagnóstico topológico:**
  - **Duplicación estructural masiva:** las comunidades `C0/C1`, `C2/C3/C4/C5`, `C9/C10`, `C12/C13`, `C15/C16`, `C17/C18`, `C19/C20`, `C21/C22` y `C24/C25` son clones exactos entre raíz vs `public/` y las 4 copias de TeleChat (`public/telechat`, `public/telegram`, `telechat`, `telegram`).
  - **Baja cohesión y God Nodes:** `public/script.js` (1,810 líneas) tiene cohesión `0.03` (`0.0263`). God Nodes: `doSend()` (21 aristas), `setupEvents()` (18 aristas) y `appendMessageToDOM()` (16 aristas).
  - **Código muerto:** `dummy.js` (8 líneas), `public/skills.data.json` (186 KB sin referencias), `const systemInstruction` sin usar (`api/index.js:53-63`), y `chat_memory.json` (57.7 KB con salas de prueba) versionado en Git.

---

## 2. Hallazgos Consolidados de la Auditoría (Swarm 3 Ejes)

### Eje A — Arquitectura Backend, Modelos Google y Seguridad (`arch-auditor`)
1. **Modelos Google desactualizados (`api/index.js:145-171`):** `getModelCandidates()` enruta todos los alias a `gemini-2.5-flash`, `gemini-2.0-flash` o `gemini-2.0-flash-lite` (ni `gemma26`/`gemma4` usan `gemma-4-26b-a4b-it`/`gemma-4-31b-it`, ni `antigravity` usa `antigravity-preview-latest`, ni existen rutas para `gemini-3.6-flash`, `gemini-3.8-flash` o `gemini-4-hydrogen/neon/carbon/argon`, aunque `GET /api/models` reporta 49 modelos reales en vivo).
2. **Ruteo OpenCode Zen roto y persona spoofing (`api/index.js:179-195, 306-316, 594-599`):** `zenLaguna` cae a `deepseek-v4-flash`, `zenMimo` mezcla V2.5 vs `mimo-v2.6-flash-free`, `zenNorth` usa `big-pickle`; en fallback Gemini suplanta identidad del modelo original y promete `googleSearch` donde no existe; `convertHistoryToOpenAiMessages` (`L83-101`) descarta `media_parts`.
3. **Sin SSE streaming real y riesgo de 504 (`api/index.js:105, 429-464`, `vercel.json:4`):** `public/script.js:1559-1603` soporta SSE (`delta`, `done`, `error`), pero `/api/chat` responde `res.json()` bloqueante con timeouts acumulados mayores a `maxDuration: 30`.
4. **Conflicto `thinkingConfig` + `googleSearch` (`api/index.js:407`, `public/index.html:195, 202`):** ambos switches están `checked` por defecto, por lo que `shouldThink && !hasInternet` evalúa `false` y bloquea el pensamiento nativo.
5. **Estado volátil en Vercel y fallos de seguridad (`api/index.js:16-46, 251-831`):** `sessionsHistory`, `usageLog` y `telechatRooms` viven solo en RAM; `X-Auth-PIN` (`public/script.js:1531`) no se valida en backend; falta rate limit, validación de esquemas y CORS restringido.

### Eje B — UI Unslop, Espagueti y Prompt Echoing (`ui-unslop-auditor`)
1. **Hard Floor `design-unslop` (FAIL):**
   - `public/style.css`: 14x `transition: all` + `transition: margin-left .22s`; `--radius-md` indefinido; ~28 colores hex/rgba fuera de `:root`; `.app { width: 100vw; overflow: hidden; }` y `html, body { overflow: hidden; }` (rompe `sticky` y genera scroll horizontal en Windows); `.starters-grid` sin `minmax(0, 1fr)`; 6x `outline: none` sin `:focus-visible`; checkboxes con `display: none`; 0 reglas `prefers-reduced-motion: reduce`.
   - Tells visuales: monocultura `Inter`, pills (`--radius-pill`) en 5 componentes, emoji slop (`🐍`, `⚡`, `⚙️`, `🧭`), glassmorphism/glows innecesarios y copy inflado en `renderEmptyDashboard()`.
2. **Espagueti y bugs en `public/script.js` (1,810 líneas):** `doSend()` monolítico (`L1462-1647`); bug en retry/401/abort (`L1469, L1546, L1633`) que borra el turno previo tras `splice`; re-render completo en streaming con IDs aleatorios `code-${Math.random()}` (`L1177, L1515`); listeners duplicados en `messageInput` (`L344-345` vs `L1801-1810`) y `document`/`window`; `onclick` inline en código; `RAD_STUDIO_CONV` hardcodeada.
3. **Prompt Echoing y Skills bloat (`public/skills.js`, `api/index.js`):**
   - **54 de 71 skills** truncadas con `...[Reglas continuadas de la skill]`.
   - `formatPrompt()` (`skills.js:768-796`) inyecta toda la skill dentro de `req.body.message` en vez de `systemInstruction`, contaminando `sessionsHistory`; además `auto-skill-router` filtra rutas Windows locales (`C:/Users/katze/.gemini/...`).
   - `getSystemInstruction()` (`api/index.js:203-217`) fuerza plantilla literal `<think>(Escribe aquí tu monólogo interno...)</think>` causando echoing; la UI mezcla `69`, `70` y `71` skills.

### Eje C — Chat Interno / TeleChat (`telechat-auditor`)
1. **Incompatibilidad Serverless (`api/index.js:641-772`, `vercel.json:4`, `public/telechat/app.js:438-477`):** `telechatSseClients` y `telechatRooms` en RAM se rompen con multi-instancia y cold starts en Vercel; SSE cae cada 30s y `setupServerSSE()` no tiene `onerror`/re-sync (`?since=`); PeerJS es STUN-only sin TURN y reintenta infinito cada 150ms si no carga `Peer`.
2. **Seguridad y privacidad (`public/telechat/index.html:196-202`, `app.js:823-858`, `api/index.js:712-831`):** aviso falso `"Cifrado P2P & Memoria en la Nube"` frente a JSON en claro; XSS potencial en `att.dataUrl` (`<img>`, `<a href>`, lightbox) y `msg.senderColor` (`style=`); `/api/stream` interpola `room` sin `JSON.stringify`; `/api/messages`, `/api/reaction` y `/api/clear` sin auth ni rate limit.
3. **Bugs y UX (`public/telechat/app.js`, `index.html`, `styles.css`):** reacciones `{ emoji: count }` sin identidad y con doble conteo (`applyReaction` + `broadcastPacket`); Base64 sin cota >4.5MB (límite Vercel) saturando `localStorage` (~5MB); `URL.createObjectURL` sin revocar; `#search-input` dice `"Buscar mensajes..."` pero filtra salas; `handleInChatSearch` oculta filas sin resaltar; `confirm()` nativo; `user-scalable=no` en viewport; `styles.css` con 9x `--transition: all`, `100vw`, `outline: none` sin `:focus-visible` y sin `prefers-reduced-motion`.

---

## 3. Grafo de Dependencias e Hitos

```text
[Fase 1: Saneamiento y Contratos Base]
  T1 (Limpieza repo/duplicados) ──┬──> T2 (Modularizar api/index.js + Auth/RateLimit/CORS)
                                  └──> T5 (Modularizar public/script.js + eliminar bloat skills.data.json)
                                         │
[Fase 2: Motores IA, Modelos, Streaming y Prompt Echoing]
  T2 ──> T3 (Catálogo real 49 modelos Google + OpenCode Zen)
  T3 ──> T4 (SSE Streaming real /api/chat + fix thinkingConfig/Search)
  T5 ──> T6 (Skills completas en systemInstruction + eliminar prompt echoing <think>)
                                         │
[Fase 3: TeleChat Resiliente, Seguro y E2E]
  T1 + T2 ──> T7 (TeleChat Hardening XSS/Auth + Reacciones con identidad + Deduplicación)
  T7      ──> T8 (TeleChat Resiliencia SSE/re-sync, cota <3.5MB, IndexedDB y cifrado/aviso honesto)
                                         │
[Fase 4: Design Unslop & Pulido Final]
  T5 ──> T9  (Basilisco UI: Hard Floor CSS + Unslop + Accesibilidad + Conteo dinámico)
  T7 ──> T10 (TeleChat UI/UX: Hard Floor CSS + Búsqueda real + Modal accesible)
```

---

## 4. Decisiones de Arquitectura

1. **Fuente única de verdad en `public/`:** eliminar copias en raíz (`index.html`, `script.js`, `style.css`, `skills.js`, `telechat/`, `telegram/`) y `public/telegram/`, sirviendo todo desde `public/` y `public/telechat/`.
2. **Protocolo de Skills en Backend (cero Prompt Echoing):** el cliente enviará `{ message, skill_id, strict_mode, history? }` y **nunca** el prompt de la skill dentro de `message`. El servidor resolverá el `systemPrompt` completo (sin truncamientos ni rutas Windows locales) dentro de `systemInstruction`.
2. **Catálogo de modelos Google vigente (sin OpenCode Zen):** eliminar por completo OpenCode Zen, DeepSeek externo y el aviso `globalRegionWarning` (por indisponibilidad del servicio). Actualizar `getModelCandidates()` y la UI a los modelos verificados en `/api/models` (`gemini-3.6-flash`, `gemini-3.8-flash`, `gemini-4-hydrogen`, `gemini-4-neon`, `gemini-4-carbon`, `gemini-4-argon`, `gemma-4-26b-a4b-it`, `gemma-4-31b-it`, `antigravity-preview-latest`), evitando persona spoofing en fallbacks.
3. **Acceso abierto temporal (sin bloqueo por PIN a API keys):** por decisión explícita del usuario, **no** se activará aún el bloqueo por `X-Auth-PIN` ni protección de API keys hasta realizar pruebas adversas de la página para tener el panorama general. Sí se aplicará validación de esquemas, límites de tamaño, rate limiting suave anti-abuso y sanitización XSS.
4. **Persistencia stateless-safe en Vercel:**
   - Para **Basilisco Chat**: enviar historial reciente sanitizado (solo texto) desde el cliente o respaldar en KV/Redis si se habilita almacenamiento externo, evitando depender de `sessionsHistory` en RAM tras cold starts.
   - Para **TeleChat**: soportar store externo pluggable (Upstash Redis / Vercel KV) mediante adaptador de almacenamiento; si no hay KV configurado, implementar reconexión SSE automática con `?since=` + `Last-Event-ID`, fallback de polling ligero y cifrado opcional cliente-a-cliente (Web Crypto AES-GCM derivado del código de sala) o aviso transparente.
5. **Modularización sin bundler innecesario:** dividir `api/index.js` en módulos CommonJS limpios (`api/routes/`, `api/services/`, `api/middleware/`) y `public/script.js` en módulos ES nativos (`public/js/*.js`) cargados con `<script type="module">`, sin añadir Webpack/Vite.

---

## 5. Desglose de Tareas (Verticales, Tamaño S/M)

### Fase 1: Saneamiento Estructural y Contratos Base

#### Task 1: Consolidar archivos duplicados y limpiar Git
- **Scope:** S (eliminación de clones + `.gitignore` + verificación `vercel.json`)
- **Dependencies:** Ninguna
- **Files likely touched:** `.gitignore`, `vercel.json`, eliminación de `index.html`, `script.js`, `style.css`, `skills.js`, `dummy.js`, `telechat/`, `telegram/`, `public/telegram/`, `public/skills.data.json`, untracking de `chat_memory.json`.
- **Description:** Eliminar las copias duplicadas en raíz y en `public/telegram/`, retirar `dummy.js` y `public/skills.data.json` (sin uso), des-trackear `chat_memory.json` e incluirlo junto a `sessions_db.json` en `.gitignore`. Verificar que `vercel.json` y Express sirvan únicamente `public/` y `public/telechat/`.
- **Acceptance criteria:**
  - [ ] No existen archivos HTML/CSS/JS de app en la raíz ni carpetas `telechat/`, `telegram/`, `public/telegram/`.
  - [ ] `dummy.js` y `public/skills.data.json` eliminados; `chat_memory.json` ignorado por Git.
  - [ ] Rutas `/`, `/telechat/`, `/telegram/` responden `200` en servidor local sirviendo `public/`.
- **Verification:**
  - `git ls-files` no muestra duplicados; `node -e` / `curl` local verifica HTTP 200 en `/`, `/telechat/` y `/telegram/`.

#### Task 2: Modularizar `api/index.js` y endurecer seguridad base (PIN, Rate Limit, CORS, Validación)
- **Scope:** M (4–5 archivos en `api/`)
- **Dependencies:** Task 1
- **Files likely touched:** `api/index.js`, `api/middleware/auth.js`, `api/middleware/rateLimit.js`, `api/services/quota.js`, `package.json`
- **Description:** Extraer middlewares y utilidades de `api/index.js` (<150 líneas en el entrypoint). Implementar verificación real de `X-Auth-PIN` (cuando `process.env.AUTH_PIN` esté configurado, devolviendo `401` para activar `pinModal`), rate limiting por IP en `/api/*`, CORS restringido por `ALLOWED_ORIGINS` (con soporte local), validación estricta de payloads/tamaños y escape seguro (`JSON.stringify`) en SSE `/api/stream`.
- **Acceptance criteria:**
  - [ ] `api/index.js` queda <150 líneas delegando en rutas/servicios.
  - [ ] Peticiones a `/api/chat` o `/api/clear` sin `X-Auth-PIN` válido (con `AUTH_PIN` activo) responden `401`.
  - [ ] Exceder el límite de peticiones responde `429`; payloads inválidos devuelven `400/422` sin exponer stack traces.
  - [ ] Código muerto (`const systemInstruction` líneas 53–63, ramas muertas de cuota) eliminado y `usageLog` unificado.
- **Verification:**
  - Pruebas automatizadas con `node --test` contra los middlewares y endpoints (`401`, `429`, `400`, `200`).

#### Checkpoint 1: Fundación Limpia y Segura
- [ ] Cero archivos duplicados en el repositorio
- [ ] `api/index.js` modularizado y con pruebas de auth/rate-limit/validación en verde
- [ ] Revisar diff antes de iniciar cambios en modelos e IA

---

### Fase 2: Modelos de Google, Streaming SSE y Reducción de Prompt Echoing

#### Task 3: Actualizar catálogo de modelos Google (49 reales) y corregir rutas OpenCode Zen
- **Scope:** M (3 archivos)
- **Dependencies:** Task 2
- **Files likely touched:** `api/services/models.js`, `api/index.js`, `public/index.html`, `public/script.js` (o `public/js/models.js`)
- **Description:** Reemplazar la matriz obsoleta en `getModelCandidates()` para mapear correctamente los modelos verificados en `/api/models`: `gemini-3.6-flash`, `gemini-3.8-flash`, `gemini-4-hydrogen`, `gemini-4-neon`, `gemini-4-carbon`, `gemini-4-argon`, `gemma-4-26b-a4b-it`, `gemma-4-31b-it` y `antigravity-preview-latest` (más soporte directo por ID exacto). Corregir OpenCode Zen (`zenLaguna` con su propio `else if`, unificar versión MiMo, validar `zenNorth`) y eliminar el persona spoofing y la promesa falsa de `googleSearch` en proveedores externos.
- **Acceptance criteria:**
  - [ ] `gemma26`/`gemma4` ejecutan `gemma-4-26b-a4b-it` y `gemma-4-31b-it`; `antigravity` usa `antigravity-preview-latest`; modelos Gemini 3.6/3.8/4.x disponibles seleccionables desde la UI.
  - [ ] `active_model` reporta siempre el modelo real que respondió (sin etiquetar Gemini como `OpenCode Zen Free`).
  - [ ] `getSystemInstruction()` para OpenCode/DeepSeek no afirma tener `Google Search` conectado.
- **Verification:**
  - Test unitario sobre `resolveModelConfig()` para todos los alias y fallback; prueba de `/api/models` y selección en UI.

#### Task 4: Implementar Streaming SSE real en `/api/chat` y resolver conflicto `thinkingConfig` + `googleSearch`
- **Scope:** M (3 archivos)
- **Dependencies:** Task 3
- **Files likely touched:** `api/routes/chat.js`, `api/services/gemini.js`, `vercel.json`, `public/script.js`
- **Description:** Convertir `POST /api/chat` a emisión real `text/event-stream` (`event: delta`, `event: meta`, `event: done`, `event: error`) usando `sendMessageStream()` en Gemini y `stream: true` en OpenCode/DeepSeek, ajustando timeouts por candidato para respetar `maxDuration: 30` en Vercel. Resolver el conflicto `shouldThink && !hasInternet` aplicando `thinkingConfig` nativo según capacidades reales del modelo y permitiendo fallback explícito sin ocultar al usuario cuándo búsqueda o pensamiento se desactivan. Hacer `/api/chat` tolerante a cold starts aceptando historial compacto enviado por el cliente.
- **Acceptance criteria:**
  - [ ] `/api/chat` emite chunks progresivos `event: delta` consumidos por `public/script.js` sin esperar la respuesta completa.
  - [ ] `thinkingConfig` se activa correctamente en modelos `2.5`/`3.x`/`4.x` compatibles con pensamientos nativos y no falla silenciosamente por tener `useSearch` activo.
  - [ ] Una conversación en curso continúa tras reiniciar el servidor Node (cold start simulado) usando historial del cliente.
- **Verification:**
  - Prueba de streaming SSE con `curl`/script Node y prueba de cold start simulado entre 2 turnos consecutivos.

#### Task 5: Desacoplar `public/script.js` en módulos ES y corregir bugs de estado/streaming
- **Scope:** M (4–5 archivos)
- **Dependencies:** Task 1
- **Files likely touched:** `public/index.html`, `public/js/main.js`, `public/js/chat.js`, `public/js/markdown.js`, `public/js/skills-ui.js`, `public/js/qol.js`
- **Description:** Dividir `public/script.js` (1,810 líneas, cohesión 0.03) en módulos ES enfocados (`chat.js`, `markdown.js`, `skills-ui.js`, `qol.js`). Dividir `doSend()` en `preparePayload()`, `streamResponse()` y `finalizeMessage()`. Corregir: (a) pérdida del turno de usuario tras `401`/error en modo edición/retry; (b) listeners duplicados en `messageInput` y globales (`document`/`window`); (c) `onclick` inline en bloques de código reemplazado por delegación de eventos e IDs deterministas que no parpadeen en streaming; (d) sacar `RAD_STUDIO_CONV` a un JSON/plantilla opcional en vez de inyectarla forzada al cargar.
- **Acceptance criteria:**
  - [ ] Ningún archivo JS frontend supera ~350 líneas; 0 `onclick=` inline en HTML generado.
  - [ ] Un único listener `input`/`keydown` en `messageInput`; 0 listeners duplicados.
  - [ ] Abortar o recibir `401` tras editar/reintentar restaura el mensaje y estado sin borrar historial previo.
  - [ ] Durante streaming, expandir/colapsar `<details>` o copiar código mantiene estabilidad de DOM.
- **Verification:**
  - Prueba funcional en navegador (DevTools/Playwright): envío SSE, abortar (`Esc`), editar/reintentar con error simulado y copiar código.

#### Task 6: Completar catálogo de Skills y eliminar Prompt Echoing
- **Scope:** M (3 archivos)
- **Dependencies:** Task 4, Task 5
- **Files likely touched:** `public/skills.js` (o `api/data/skills.json` + catálogo ligero UI), `api/services/prompts.js`, `api/routes/chat.js`
- **Description:** Eliminar los 54 truncamientos `...[Reglas continuadas de la skill]` reconstruyendo prompts concisos y completos desde los `SKILL.md` reales (sin rutas locales Windows `C:/Users/katze/.gemini/...`). Dejar de concatenar el `systemPrompt` de la skill dentro de `req.body.message` en `formatPrompt()`: enviar `{ skill_id, strict_mode }` para que el backend lo resuelva en `systemInstruction`. Eliminar el `const systemInstruction` muerto y retirar la plantilla textual `<think>(Escribe aquí tu monólogo interno...)</think>` en modelos que ya producen pensamientos nativos o cuando `thinking` está desactivado, evitando echoing de etiquetas y relleno.
- **Acceptance criteria:**
  - [ ] 0 ocurrencias de `...[Reglas continuadas de la skill]` y 0 rutas `C:/Users/katze` en el catálogo de skills.
  - [ ] `req.body.message` y `sessionsHistory` guardan únicamente el mensaje del usuario, reduciendo tokens repetidos por turno.
  - [ ] La respuesta del modelo no repite ni filtra plantillas `<think>` cuando usa `thinkingConfig` nativo o modo estándar.
- **Verification:**
  - Script de auditoría Node verificando 0 truncamientos/rutas locales en skills y payload de `/api/chat` libre de wrappers de skill.

#### Checkpoint 2: Motor Basilisco Actualizado y Modular
- [ ] Modelos 3.6/3.8/4.x/Gemma 4 funcionando con streaming SSE real
- [ ] Cero prompt echoing de skills o `<think>` en historial
- [ ] Frontend modular sin bugs de retry/abort/listeners duplicados

---

### Fase 3: Optimización, Seguridad y Resiliencia de TeleChat

#### Task 7: Hardening XSS, autenticación de sala y reacciones con identidad en TeleChat
- **Scope:** M (3 archivos)
- **Dependencies:** Task 2
- **Files likely touched:** `public/telechat/app.js`, `public/telechat/index.html`, `api/routes/telechat.js`
- **Description:** Sanitizar estrictamente `msg.senderColor` (regex hex `#([0-9a-f]{3}|[0-9a-f]{6})`), `att.dataUrl` (whitelist `data:image/(png|jpeg|webp|gif);base64,...`, `data:audio/...`, `data:application/pdf;base64,...`) y `lightboxImage.src`/`href` antes de renderizar. Exigir token/clave de sala o `X-Auth-PIN` en `/api/messages`, `/api/reaction`, `/api/receipt`, `/api/clear` y `/api/stream`. Cambiar reacciones a `{ emoji: [userId] }` con toggle por usuario y eliminar la doble emisión SSE + WebRTC/BroadcastChannel en `applyReaction()` y `markMessageAsRead()`. Reemplazar el aviso engañoso `"Cifrado P2P & Memoria en la Nube"` por estado real (o cifrado E2E AES-GCM opcional).
- **Acceptance criteria:**
  - [ ] Payloads con `javascript:` o SVG/HTML embebido en `dataUrl` o estilos inyectados en `senderColor` son rechazados/neutralizados.
  - [ ] Reaccionar con `❤️` hace toggle (1 por usuario) sin duplicar incremento entre pestañas.
  - [ ] `POST /api/clear` sin credenciales válidas responde `401`.
- **Verification:**
  - Pruebas unitarias/integración con payloads XSS simulados y dos pestañas conectadas verificando reacciones y `401` en `/api/clear`.

#### Task 8: Resiliencia SSE/WebRTC, almacenamiento en IndexedDB y límite de payload en TeleChat
- **Scope:** M (3 archivos)
- **Dependencies:** Task 7
- **Files likely touched:** `public/telechat/app.js`, `api/routes/telechat.js`, `api/services/telechatStore.js`
- **Description:** Añadir reconexión automática con backoff + `onerror` en `setupServerSSE()` y parámetro `?since=<timestamp>` en `/api/messages` para re-sincronizar mensajes perdidos tras el corte de 30s en Vercel. Crear adaptador `telechatStore.js` (soporte Upstash Redis/KV por env vars con fallback en memoria local + limpieza por TTL/máximo de mensajes). Limitar tamaño de adjuntos (<3.5 MB antes de Base64 para respetar el tope de 4.5 MB de Vercel), migrar historial y blobs de `localStorage` a `IndexedDB`, revocar `URL.createObjectURL` tras cargar la imagen, acotar reintentos de `Peer` y añadir soporte configurable de servidores ICE/TURN. Corregir `HANDSHAKE` para no sobreescribir el código de sala en `#header-room-name`.
- **Acceptance criteria:**
  - [ ] Tras cierre de `/api/stream` (simulado a 30s), el cliente reconecta y recupera mensajes nuevos vía `?since=` sin duplicados ni recargar la página.
  - [ ] Adjuntos >3.5 MB muestran toast de límite en vez de fallar silenciosamente con 413 en Vercel.
  - [ ] Historial multimedia persiste en `IndexedDB` sin disparar `QuotaExceededError` en `localStorage`.
- **Verification:**
  - Prueba manual/Playwright simulando corte de SSE y envío de imagen/nota de voz entre dos pestañas.

#### Checkpoint 3: TeleChat Seguro y Estable en Vercel
- [ ] 0 vectores XSS en `dataUrl` / `senderColor` / SSE `room`
- [ ] Reconexión SSE con re-sync incremental verificada
- [ ] Sin saturación de `localStorage` ni duplicación de reacciones

---

### Fase 4: Design Unslop, Hard Floor CSS y Pulido UX

#### Task 9: Aplicar Design Unslop y Hard Floor CSS en Basilisco UI
- **Scope:** M (3 archivos)
- **Dependencies:** Task 5
- **Files likely touched:** `public/index.html`, `public/style.css`, `public/js/skills-ui.js` (y `public/js/chat.js`)
- **Description:** Cumplir los 8 invariantes del Hard Floor de `design-unslop`: eliminar los 14 `transition: all` y `transition: margin-left` (solo `transform`/`opacity`), reemplazar `100vw` y `html, body { overflow: hidden }` por `100%` y `overflow-x: clip`, añadir `minmax(0, 1fr)` en `.starters-grid` y `min-width: 0` en contenedores flex/grid, definir `--radius-md` y tokenizar los ~28 hex/rgba sueltos, sustituir `display: none` en inputs por `.sr-only` + `:focus-visible`, y añadir `@media (prefers-reduced-motion: reduce)`. Purgar AI slop: quitar emojis decorativos (`🐍`, `⚡`, `⚙️`, `🧭`), reducir uso excesivo de `--radius-pill`, acotar ancho de lectura de mensajes (`~72ch`), podar copy promocional en `renderEmptyDashboard()` y unificar dinámicamente el conteo real de skills (eliminando inconsistencias `69`/`70`/`71`).
- **Acceptance criteria:**
  - [ ] `grep` devuelve 0 ocurrencias de `transition:\s*all`, `100vw`, `69 skills`, `70 Skills` y estilos inline en `public/index.html`.
  - [ ] Navegación completa con `Tab` muestra anillo `:focus-visible` en todos los botones, inputs y chips.
  - [ ] Existe bloque `@media (prefers-reduced-motion: reduce)` cubriendo animaciones y scroll.
- **Verification:**
  - Auditoría CSS/HTML automatizada + inspección visual en navegador (1280×800 y 375×812) en tema oscuro y claro.

#### Task 10: Aplicar Design Unslop, Hard Floor CSS y arreglar UX de búsqueda/modales en TeleChat
- **Scope:** M (3 archivos)
- **Dependencies:** Task 7, Task 8
- **Files likely touched:** `public/telechat/index.html`, `public/telechat/styles.css`, `public/telechat/app.js`
- **Description:** Corregir `styles.css` eliminando las 9 reglas que usan `--transition: all`, reemplazar `100vw; height: 100vh` por `100%; height: 100dvh`, añadir `:focus-visible`, `min-width: 0` en `.chat-viewport` y `@media (prefers-reduced-motion: reduce)`. Eliminar `maximum-scale=1.0, user-scalable=no` en `public/telechat/index.html:5` y estilos inline (`L150, L364-369`). Corregir UX: cambiar placeholder lateral `#search-input` a `"Buscar salas recientes..."`, reescribir `handleInChatSearch()` para resaltar coincidencias (`<mark>`) y navegar (`N/M`) sin ocultar mensajes, y reemplazar `confirm()` nativo por un modal accesible coherente.
- **Acceptance criteria:**
  - [ ] 0 ocurrencias de `transition: all`, `100vw`, `user-scalable=no` y `confirm(` en `public/telechat/`.
  - [ ] Búsqueda in-chat resalta coincidencias con contador `1/N` y desplazamiento al resultado sin ocultar el hilo.
  - [ ] Modal accesible reemplaza a `confirm()` al limpiar conversación.
- **Verification:**
  - Auditoría estática + prueba en navegador (desktop y móvil) con búsqueda in-chat, limpieza de sala y navegación por teclado.

#### Checkpoint 4: Release Readiness (Final)
- [ ] Todas las pruebas backend y flujos E2E en navegador pasan
- [ ] Re-ejecutar `/graphify --update` para verificar aumento de cohesión y desaparición de comunidades clonadas
- [ ] Deploy de prueba en Vercel Preview antes de promover a `main`

---

## 6. Riesgos y Mitigaciones

| Riesgo | Impacto | Mitigación |
|--------|---------|------------|
| **Sin Redis/KV configurado en Vercel**, las salas de TeleChat entre 2 instancias Lambda distintas no comparten RAM | Alto | Diseñar adaptador `telechatStore.js` listo para Upstash Redis/Vercel KV por env vars, y en modo sin KV mantener reconexión SSE con `?since=` + WebRTC P2P directo con STUN/TURN. |
| **Cambio de payload en `/api/chat`** (`skill_id` en backend) rompe clientes cacheados en navegador | Medio | Soportar temporalmente en backend tanto `skill_id` como texto plano sin wrapper y versionar assets (`?v=`) con `Cache-Control` limpio. |
| **Reconstrucción de 54 skills truncadas** requiere fuente canónica | Medio | Poblarlas desde los `SKILL.md` locales existentes en `C:\Users\katze\.gemini\config\skills\` manteniendo solo el resumen operativo necesario (sin rutas locales ni relleno). |
| **Límites de cuota en modelos nuevos (`gemini-4-*`, `gemini-3.8-*`)** | Bajo | Cascada configurable por capacidad en `api/services/models.js` con fallback transparente al usuario sin falsificar nombre de modelo. |

---

## 7. Preguntas Abiertas para Confirmar Antes de Implementar

1. **Persistencia compartida en Vercel (TeleChat / sesiones):** ¿Quieres conectar **Upstash Redis / Vercel KV** para que TeleChat funcione 100% confiable entre múltiples dispositivos incluso detrás de NAT estricto (sin depender solo de PeerJS/RAM), o prefieres mantenerlo sin servicios externos (P2P + re-sync SSE best-effort)?
2. **Auth por PIN (`X-Auth-PIN`):** ¿Quieres activar un PIN real mediante variable `AUTH_PIN` en Vercel (para proteger tus API keys de Gemini/OpenCode/DeepSeek y salas de TeleChat), o dejar acceso abierto con rate limiting?
3. **Cifrado E2E en TeleChat:** ¿Quieres implementar cifrado simétrico real en el navegador (Web Crypto AES-GCM derivado del código de sala) para que el servidor solo vea texto cifrado, o simplemente corregir el texto del aviso para no prometer cifrado E2E?
4. **Catálogo de modelos en la UI:** ¿Prefieres que el selector muestre solo una selección curada (ej. Flash 3.8, Gemini 4 Hydrogen/Neon, Antigravity Agent, Gemma 4 26B/31B + OpenCode Zen) o que cargue dinámicamente los modelos filtrados desde `/api/models`?
