# Cerrar una evaluación sin completar (1/12/2026)

Pedido del equipo PADI por WhatsApp (texto + audio) vía Nacho. Decisiones: ADR 0023 (`documentacion-ADR`).

## Qué se pidió
Hay chicos a los que no se les puede terminar la evaluación: se rehúsan a participar, o casi no fueron al
jardín. En el instrumento de PADI lo que el chico no hace se puntúa como incorrecto, así que el resultado es
desaprobado; pero en el sistema un área sólo cierra con todas sus pautas respondidas y la evaluación queda
"En progreso" para siempre (y fuera de estadísticas y reportes, que sólo cuentan A y D).
Piden una opción "se rehusó a completar la evaluación" que la cierre como desaprobada y lo deje indicado.

## Qué eligió Nacho (1/12, "dale a todo")
1. Cuenta como **desaprobada** en estadísticas y reportes, con una marca aparte. No es un estado nuevo.
2. Las áreas ya completas conservan su resultado; las incompletas quedan desaprobadas con la marca.
   No se inventan respuestas en "No".
3. Dos motivos con el mismo efecto: "Se rehusó a participar" y "No se pudo evaluar (inasistencias)".
4. Se puede deshacer: si después se cargan respuestas, la marca se quita y el estado se recalcula.

## Enfoques considerados
- **A. Marca en la evaluación (elegido):** columna nullable `motivo_incompleta` en `evaluaciones_estudiante`
  (patrón ADR 0020). Los estados siguen siendo N/E/A/D, así que estadísticas, reportes, PDF y Excel siguen
  andando sin tocar una sola consulta. Aditivo y con vuelta atrás.
- **B. Estado nuevo ("I" incompleta):** todas las consultas filtran `estado_id in (A, D)`; habría que tocar
  cada una o estos chicos desaparecen de los números. Contradice la decisión 1.
- **C. Completar con respuestas "No" automáticas:** pierde la diferencia entre "se rehusó" y "contestó mal",
  y en pautas invertidas "No" es la respuesta correcta.

## Diseño
**Dato.** `evaluaciones_estudiante.motivo_incompleta`: `'rehuso' | 'no_evaluable' | null` (null = normal).
Un área "cerrada sin completar" no se guarda: se deduce (evaluación con motivo + área D + pautas sin responder).

**Backend.** `PUT /evaluaciones/:id/cierre-sin-completar`, body `{ motivo }`.
- Con motivo: exige que haya al menos un área sin terminar (N o E); si no, 400 `EVALUACION_YA_COMPLETA`.
  Cada área N/E se cierra con lo cargado, contando lo que falta como no logrado: D, salvo que los puntos
  ya cargados alcancen para aprobar (entonces A; ver "Corrección"). La evaluación se recalcula de sus
  áreas y se guarda el motivo. Si ya estaba cerrada, sólo cambia el motivo.
- Con `motivo: null` (reabrir): cada área se recalcula desde sus respuestas (sin respuestas → N), se
  recalcula la evaluación y se borra el motivo. Sin motivo previo no hace nada.
- Motivo inválido: 400 `MOTIVO_INCOMPLETA_INVALIDO`. Permisos y alumno dado de baja: igual que
  `datos-evaluador`. Devuelve la evaluación completa (forma de `GET /evaluaciones/:id`).
- Guardar respuestas (`POST /evaluaciones/:id/respuestas`) en una evaluación cerrada sin completar la
  reabre en la misma transacción (decisión 4): se recalculan todas las áreas y se borra el motivo.
- Regla pura en `src/utils/cierre-sin-completar.ts`. SQL en `scripts/sql/2026-12-01-cierre-sin-completar.sql`.

**Frontend.**
- Regla pura `src/utils/cierreSinCompletar.ts`: motivos y etiquetas, `puedeCerrarSinCompletar`,
  `areaCerradaSinCompletar`, etiqueta del estado ("Desaprobada · se rehusó").
- Ficha (`EvaluacionDetalle`): con la evaluación en N/E y editable, botón "Cerrar sin completar" bajo las
  áreas → diálogo con los dos motivos y la aclaración de qué pasa. Cerrada: aviso con el motivo y botón
  "Reabrir evaluación". Las áreas cerradas sin completar muestran el chip "Sin completar" en vez de
  "Desaprobada", y siguen abriendo la revisión (desde ahí "Corregir" permite cargar y eso reabre).
- Historial (`AnillosAreas` / `anilloDeArea`): esas áreas llevan la leyenda "Sin completar" (rojo, con cruz).
  El chip de estado de la evaluación dice "Desaprobada · se rehusó" / "Desaprobada · no evaluada" en
  `EvaluacionesTable` y `EvaluacionesList`.
- Excel de evaluaciones: lo arma el backend sin el motivo; queda "Desaprobada" (fuera de alcance).

## Corrección a la decisión 2 (encontrada al implementar, avisada a Nacho)
"Las incompletas quedan desaprobadas" tenía un caso malo: un chico que logra 7 de 10 pautas (aprueba con 6)
y se rehúsa a las últimas quedaba con el área desaprobada, cuando por la regla del instrumento (lo no hecho
es incorrecto) está aprobada. Además las estadísticas de puntaje (heatmap, riesgo) usan el puntaje y el
reporte de escuela el estado: forzar D los hacía discrepar. Se implementó la regla del instrumento:
el área incompleta queda A si lo cargado alcanza, D si no. Una evaluación puede entonces quedar
"Aprobada" con motivo (todas las áreas alcanzan); el aviso de la ficha lo sigue mostrando.

## Llamadas de Claude (Nacho no las vio)
- Nombres: columna `motivo_incompleta`, valores `rehuso` / `no_evaluable`, ruta `cierre-sin-completar`
  ("cierre" a secas se confunde con el tipo de evaluación).
- Reabrir explícito con botón, además de la reapertura automática al cargar respuestas.
- El botón aparece también con la evaluación sin empezar (el caso "no vino nunca").
- Lo pueden hacer los mismos roles que hoy cargan respuestas.
- Si al reabrir por carga de respuestas la evaluación vuelve a quedar incompleta, hay que cerrarla de nuevo
  a mano: no se re-marca sola.

## Orden de salida a producción (cada paso lo decide Nacho)
1. Correr el SQL en producción (aditivo, idempotente). Sin la columna el backend nuevo rompe todas las
   consultas de evaluaciones (`findById` y los listados usan `include`).
2. Mergear frontend a `main`. Con backend viejo: el botón da error al confirmar; el resto anda igual.
3. Mergear backend a `main` (su test de contrato lee el frontend).
4. Mergear ADR 0023.

## Fuera de alcance
Motivo en Excel, PDF y reporte de escuela; filtro por motivo; estadística de cuántos se rehusaron; motivo
por área (es uno por evaluación).
