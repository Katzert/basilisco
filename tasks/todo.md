# Lista de Tareas: Mejora Integral Basilisco + TeleChat

> Plan ejecutado: OpenCode Zen eliminado por completo y bloqueo por PIN/API keys diferido hasta pruebas adversas. Ver [plan.md](./plan.md).

## Fase 1: Saneamiento Estructural y Contratos Base
- [x] **Task 1:** Consolidar archivos duplicados en `public/` y limpiar Git (`dummy.js`, `skills.data.json`, copias raíz/telegram, `chat_memory.json` en `.gitignore`)
- [x] **Task 2:** Modularizar `api/index.js` (<150L), eliminar OpenCode Zen/DeepSeek y endurecer validación de esquemas, rate limit suave y escape SSE (sin bloqueo PIN aún)

## Fase 2: Modelos Google, Streaming SSE y Prompt Echoing
- [x] **Task 3:** Actualizar catálogo de modelos Google (49 reales: `gemini-3.6/3.8-flash`, `gemini-4-*`, `gemma-4-*`, `antigravity-preview-latest`) y eliminar selector Zen en UI
- [x] **Task 4:** Implementar streaming SSE real en `/api/chat` (`sendMessageStream`), corregir conflicto `thinkingConfig` + `googleSearch` y soportar historial resiliente a cold starts
- [x] **Task 5:** Dividir `public/script.js` (1,810L) en módulos ES nativos (`public/js/*.js`) y corregir bugs de `doSend()`, retry/abort y listeners duplicados
- [x] **Task 6:** Completar las 54/71 skills truncadas (sin rutas locales), mover `skill_id` a `systemInstruction` en backend y eliminar prompt echoing `<think>`

## Fase 3: Optimización, Seguridad y Resiliencia de TeleChat
- [x] **Task 7:** Hardening XSS en TeleChat (`senderColor`, `dataUrl`, lightbox, SSE `room`), reacciones con toggle por usuario y deduplicación SSE/WebRTC (sin bloqueo PIN)
- [x] **Task 8:** Reconexión SSE con re-sync `?since=`, adaptador `telechatStore.js`, cota de adjuntos `<3.5MB`, migración a `IndexedDB`, cifrado E2E AES-GCM por código de sala y fix `HANDSHAKE`

## Fase 4: Design Unslop, Hard Floor CSS y Pulido UX
- [x] **Task 9:** Aplicar Hard Floor CSS y `design-unslop` en Basilisco (`public/style.css`, `public/index.html`, conteo dinámico de skills, `:focus-visible`, `prefers-reduced-motion`)
- [x] **Task 10:** Aplicar Hard Floor CSS y arreglar UX en TeleChat (`public/telechat/*`, quitar `user-scalable=no`, búsqueda in-chat con `<mark>`, modal accesible en lugar de `confirm()`)

### Checkpoint Final
- [x] Tests backend (`node --test tests/api.test.js`: 10/10 PASS) y verificación Playwright E2E (desktop + móvil, claro + oscuro, 0 errores) en verde
- [x] Re-ejecutar Graphify verificando eliminación de comunidades duplicadas
