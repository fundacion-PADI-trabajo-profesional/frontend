# Cerrar una evaluación sin completar — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Poder cerrar como desaprobada una evaluación que no se puede terminar (el chico se rehusó o no se lo pudo evaluar), dejando el motivo a la vista y pudiendo reabrirla.

**Architecture:** Una columna nullable `motivo_incompleta` en `evaluaciones_estudiante`; los estados siguen siendo N/E/A/D. Un endpoint `PUT /evaluaciones/:id/cierre-sin-completar` cierra o reabre; guardar respuestas reabre sola. El frontend deduce qué áreas se cerraron sin completar.

**Tech Stack:** backend Express + Prisma + vitest/supertest; frontend React 19 + MUI + vitest.

**Spec:** `frontend/docs/specs/2026-12-01-cierre-sin-completar.md` (ADR 0023).

## Global Constraints

- Ramas: `feat/cierre-sin-completar` en `backend` y `frontend`, `adr/0023-cierre-sin-completar` en `documentacion-ADR`. Nada se pushea ni se mergea: `main` despliega a producción.
- Valores exactos: columna `motivo_incompleta`; motivos `rehuso`, `no_evaluable`; códigos `MOTIVO_INCOMPLETA_INVALIDO`, `EVALUACION_YA_COMPLETA`.
- Textos: "Se rehusó a participar", "No se pudo evaluar (inasistencias)", "Cerrar sin completar", "Reabrir evaluación", "Sin completar", "Desaprobada · se rehusó", "Desaprobada · no evaluada".
- Respuestas con `commonResponse` (ADR 0010); denegaciones con `AuthorizationError` (ADR 0014).
- No se crean filas de respuesta al cerrar. SQL aditivo e idempotente.
- Ni specs, ni tests, ni commits llevan nombres de alumnos reales.

## Review Focus

1. Guardar respuestas en una evaluación cerrada sin completar: se reabre y todas las áreas se recalculan (Task 2).
2. Cerrar una evaluación donde todas las áreas ya están en A/D: 400, no cambia nada (Task 1 y 3).
3. Reabrir un área que nunca tuvo respuestas: vuelve a N, no a E (Task 2).
4. Área desaprobada de verdad (completa) dentro de una evaluación cerrada sin completar: sigue diciendo "Desaprobada" (Task 4).
5. Docente ajena / alumno dado de baja: 403 (Task 3).

---

### Task 1: Backend — regla pura, SQL y schema

**Files:** Create `backend/functions/src/utils/cierre-sin-completar.ts`, `backend/functions/test/cierre-sin-completar.util.test.ts`, `backend/scripts/sql/2026-12-01-cierre-sin-completar.sql`. Modify `backend/functions/prisma/schema.prisma` (modelo `EvaluacionEstudiante`: `motivo_incompleta String? @db.VarChar`).

**Produces:**
- `MOTIVOS_INCOMPLETA = ["rehuso", "no_evaluable"] as const`, `type MotivoIncompleta`.
- `normalizarMotivoIncompleta(body: unknown): MotivoIncompleta | null` — lee `body.motivo`; `null`/ausente → null; otro valor → `ValidationError(…, "MOTIVO_INCOMPLETA_INVALIDO")`.
- `hayAreasSinTerminar(estados: string[]): boolean` — alguna distinta de A/D.

- [ ] Tests: motivo válido, null, ausente, inválido (string raro, número, body no objeto); `hayAreasSinTerminar` con `[A,D]` false, `[A,N]` y `[E]` true. Verlos en rojo.
- [ ] Implementar, SQL (columna + check constraint, patrón del SQL de ADR 0020), schema, `npm run prisma:gen`.
- [ ] Verde + commit.

### Task 2: Backend — repositorio

**Files:** Modify `backend/functions/src/repositories/evaluacion.repository.ts`. Test `backend/functions/test/evaluacion.repository.cierre-sin-completar.test.ts` (patrón de `evaluacion.repository.minimo.test.ts`: tx falso).

**Produces:**
- `EvaluacionRepository.cerrarSinCompletar(id: string, motivo: MotivoIncompleta): Promise<void>` — áreas N/E → D (puntaje intacto), evaluación → D + motivo.
- `EvaluacionRepository.reabrir(id: string): Promise<void>` — usa `recalcularDesdeRespuestas(tx, evaluacionId, salaId)` y pone `motivo_incompleta: null`.
- `recalcularDesdeRespuestas` (función interna): por cada área, sin filas con respuesta no nula → N con puntaje 0; si no, `calculateAreaScore`. Devuelve el estado nuevo de la evaluación y lo guarda.
- `saveRespuestas`: lee `motivo_incompleta`; si no es null, tras el upsert llama a `recalcularDesdeRespuestas` y borra el motivo en vez del recálculo de una sola área. El valor devuelto conserva su forma.

- [ ] Tests en rojo: cerrar deja D sólo las áreas N/E; reabrir devuelve N al área sin respuestas y recalcula la que tiene; `saveRespuestas` con motivo lo borra y recalcula todas; sin motivo se comporta como antes.
- [ ] Implementar, verde, commit.

### Task 3: Backend — endpoint, swagger, contrato

**Files:** Modify `src/services/evaluaciones.service.ts`, `src/controllers/evaluaciones.controller.ts`, `src/routes/evaluaciones.router.ts`, `backend/swagger.yaml`, `test/contracts/frontend-backend-alignment.test.ts`. Create `test/evaluaciones-cierre-sin-completar.test.ts`, `backend/docs/specs/2026-12-01-cierre-sin-completar.md`.

**Produces:** `PUT /evaluaciones/:id/cierre-sin-completar` body `{ motivo }` → 200 con la evaluación (`findById`). `EvaluacionService.cerrarSinCompletar(id, body, user)`: permisos extraídos de `guardarDatosEvaluador` a un método privado compartido `verificarPuedeModificar`.
- motivo no null y sin áreas pendientes y sin motivo previo → `ValidationError(…, "EVALUACION_YA_COMPLETA")`.
- motivo null sin motivo previo → no toca nada, 200.

- [ ] Tests supertest en rojo (patrón `evaluaciones-datos-evaluador.test.ts`): 401; 200 cierra; 200 reabre; 400 inválido; 400 ya completa; 404; 403 docente ajena; 403 alumno de baja; 200 cambiar motivo de una ya cerrada.
- [ ] Implementar, swagger, test de contrato (se completa cuando exista el frontend, Task 4), suite completa + build, commit.

### Task 4: Frontend — regla pura y API

**Files:** Create `src/utils/cierreSinCompletar.ts`, `test/utils/cierreSinCompletar.test.ts`. Modify `src/api/evaluaciones.ts`, `src/utils/avance-area.ts`, `test/utils/avance-area.test.ts`, `test/api/evaluaciones.test.ts`.

**Produces:**
- `type MotivoIncompleta = "rehuso" | "no_evaluable"`; `MOTIVOS_INCOMPLETA: { id, etiqueta }[]`; `esMotivoIncompleta(v: unknown)`.
- `puedeCerrarSinCompletar(ev: { estadoId: string; motivoIncompleta?: MotivoIncompleta | null }): boolean` — estado N o E.
- `areaCerradaSinCompletar(motivo, area: { estadoId; pautasRespondidas?; totalPreguntas? }): boolean` — motivo, estado D y `pautasRespondidas < totalPreguntas`.
- `etiquetaEstadoEvaluacion(estadoId, motivo, base: string): string` — D con motivo → "Desaprobada · se rehusó" / "Desaprobada · no evaluada"; si no, `base`.
- `EvaluacionInstancia.motivoIncompleta: MotivoIncompleta | null` (de `motivo_incompleta`).
- `cerrarSinCompletar(id: string, motivo: MotivoIncompleta | null): Promise<EvaluacionInstancia>`.
- `AreaConAvance.cerradaSinCompletar?: boolean` → `anilloDeArea` devuelve estado `desaprobada`, leyenda "Sin completar".

- [ ] Tests en rojo, implementar, verde, commit.

### Task 5: Frontend — pantallas

**Files:** Create `src/components/evaluaciones/CierreSinCompletar.tsx` (diálogo con radio de motivos). Modify `EvaluacionDetalle.tsx`, `AnillosAreas.tsx` (prop `motivoIncompleta`), `EvaluacionesTable.tsx`, `EvaluacionesList.tsx`. Test `test/components/CierreSinCompletar.test.tsx` si el directorio ya prueba componentes así.

- [ ] Botón, diálogo, aviso con "Reabrir evaluación", chip "Sin completar" por área, chips de estado en listados.
- [ ] `npm run lint`, `npm run test:run`, `npm run build`; `make test-contracts` en backend. Commit.

### Task 6: ADR 0023, CLAUDE.md y handoff

- [ ] `documentacion-ADR/0023-cierre-de-evaluacion-sin-completar.md` + índice; línea en `PADI/CLAUDE.md`; handoff en `feedback-usuarios/2026-12-01/handoff.md`. Commit del ADR.
