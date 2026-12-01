/**
 * Cierre de una evaluación sin completar (ADR 0023): cuando al chico no se lo puede terminar de evaluar
 * (se rehúsa, o casi no vino), la evaluación se cierra con lo que tenga cargado y se guarda el motivo.
 *
 * No es un estado nuevo: lo que falta responder cuenta como no logrado, así que las áreas sin terminar
 * quedan casi siempre en "D" (y en "A" si los puntos cargados ya alcanzaban). Qué áreas se cerraron sin
 * completar no se guarda: se deduce (`areaCerradaSinCompletar`).
 */

export type MotivoIncompleta = "rehuso" | "no_evaluable";

export const MOTIVOS_INCOMPLETA: { id: MotivoIncompleta; etiqueta: string }[] = [
  { id: "rehuso", etiqueta: "Se rehusó a participar" },
  { id: "no_evaluable", etiqueta: "No se pudo evaluar (inasistencias)" },
];

/** Cómo se abrevia el motivo al lado del estado, en chips y listados. */
const MOTIVO_CORTO: Record<MotivoIncompleta, string> = {
  rehuso: "se rehusó",
  no_evaluable: "no evaluada",
};

export function esMotivoIncompleta(valor: unknown): valor is MotivoIncompleta {
  return MOTIVOS_INCOMPLETA.some((m) => m.id === valor);
}

export function etiquetaMotivo(motivo: MotivoIncompleta): string {
  return MOTIVOS_INCOMPLETA.find((m) => m.id === motivo)?.etiqueta ?? motivo;
}

/** Se ofrece cerrar sin completar mientras quede algo por evaluar: evaluación sin empezar o en progreso. */
export function puedeCerrarSinCompletar(evaluacion: { estadoId: string; motivoIncompleta?: MotivoIncompleta | null }): boolean {
  if (evaluacion.motivoIncompleta) return false;
  const estado = (evaluacion.estadoId || "").toUpperCase();
  return estado === "N" || estado === "E";
}

/**
 * Un área quedó desaprobada por el cierre (y no por sus respuestas) si la evaluación tiene motivo, el área
 * está desaprobada y le faltan pautas. Sin datos de avance no se puede saber y no se marca.
 */
export function areaCerradaSinCompletar(
  motivo: MotivoIncompleta | null | undefined,
  area: { estadoId: string; pautasRespondidas?: number; totalPreguntas?: number },
): boolean {
  if (!motivo || (area.estadoId || "").toUpperCase() !== "D") return false;
  if (area.pautasRespondidas === undefined || !area.totalPreguntas) return false;
  return area.pautasRespondidas < area.totalPreguntas;
}

/**
 * Etiqueta del estado de una evaluación: una cerrada sin completar dice por qué, quede desaprobada
 * (lo habitual) o aprobada (si lo cargado alcanzó).
 */
export function etiquetaEstadoEvaluacion(_estadoId: string, motivo: MotivoIncompleta | null | undefined, base: string): string {
  return motivo ? `${base} · ${MOTIVO_CORTO[motivo]}` : base;
}
