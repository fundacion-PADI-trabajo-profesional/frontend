// Archivo: frontend/src/api/evaluaciones.ts

import { getAuthHeaders } from "./auth"
import type { TipoEvaluacion } from "../utils/tipo-evaluacion"
import { esRangoSesiones, type DatosEvaluador } from "../utils/datosEvaluador"
import { esMotivoIncompleta, type MotivoIncompleta } from "../utils/cierreSinCompletar"

const API_URL = import.meta.env.VITE_API_URL

const ESTADO_NO_INICIADA = "N"

/**
 * Error de la API de evaluaciones con el código estable que manda el backend
 * (p. ej. "TIPO_DUPLICADO", "TIPO_INVALIDO"), para que la UI pueda reaccionar sin parsear el mensaje.
 */
export class EvaluacionApiError extends Error {
  readonly code?: string
  /** Id de la evaluación que ya existe (duplicado), para ofrecer continuarla en vez de crear otra. */
  readonly existenteId?: string
  constructor(message: string, code?: string, existenteId?: string) {
    super(message)
    this.name = "EvaluacionApiError"
    this.code = code
    this.existenteId = existenteId
  }
}

// --- 1. INTERFACES ---

export interface PreguntaBase {
  id: string;
  titulo?: string;
  tipoPregunta?: string;
  consigna: string;
  materiales?: string;
  detalle?: string;
  numero: number;
  aprueba_con?: string; // Ej: '2/3'
  puntaje?: number;
  grupopregunta?: string;
  /** Si es true, el punto se otorga cuando la respuesta es NO (pregunta negativa) */
  puntaje_invertido?: boolean;
  /** Partes correctas con las que se aprueba la pauta (mismo valor en todas sus partes). Null = la mitad redondeada hacia arriba. */
  minimo_aprobacion?: number | null;
  /** URL firmada temporal generada por el backend para imágenes de Supabase Storage. Null si la pregunta no tiene imagen. */
  signed_url?: string | null;
}

export interface RespuestaPrevia {
  pregunta_id: string;
  respuesta: number | null; // 1 (Si), 0 (No), null (No respondida)
}

export interface PreguntasResponse {
  preguntas: PreguntaBase[];
  respuestas: RespuestaPrevia[];
  evaluacionAreaId: string;
}

export interface AreaDetalle {
  id: string
  instanciaId: string
  nombre: string
  descripcion: string
  orden: number
  estadoId: string
  estadoDescripcion: string
  puntaje: number | null
  aciertosIndividuales?: number;
  observacion: string | null
  totalPuntosPosibles?: number;
  totalPreguntas?: number;
  /** Pautas respondidas por completo (avance de carga, no resultado). Llega en el detalle y en el historial de un alumno. */
  pautasRespondidas?: number;
}

export interface EstudianteDetalle {
  id: string
  nombre: string
  apellido: string
  dni: string
  fechaNacimiento: string | null
  genero: string
  escuelaNombre?: string
  fechaBaja?: string | null
}

export interface EvaluacionInstancia {
  id: string
  estudianteId: string
  estudianteNombre?: string
  profesorId: string
  salaId: number
  aulaId?: string
  aulaLabel?: string
  escuelaNombre?: string
  salaNombre?: string
  tipoId: string
  estadoId: string
  puntaje: number | null
  createdAt: Date
  // EL OBJETO IMPORTANTE:
  estudiante?: EstudianteDetalle
  areas?: AreaDetalle[]
  /** Preguntas para el evaluador (ADR 0020). */
  datosEvaluador?: DatosEvaluador
  /** Si la evaluación se cerró sin completar (ADR 0023), por qué. Null = evaluación normal. */
  motivoIncompleta?: MotivoIncompleta | null
}

export interface CreateEvaluacionPayload {
  dni: string
  profesor_id: string
  sala_id: number
  aula_id?: string
  tipo_id: string
  fecha_creacion: string
}

// Tipo interno para la respuesta cruda del backend (sin exportar)
interface RawEvaluacionBackend {
  id: string;
  estudiante_id: string;
  profesor_id: string;
  sala_id: number;
  aula_id?: string | null;
  tipo_id: string;
  estado_id: string;
  puntaje: number | null;
  fecha_creacion?: string;
  sesiones_completadas?: string | null;
  en_tratamiento?: boolean | null;
  tiene_cud?: boolean | null;
  observaciones?: string | null;
  motivo_incompleta?: string | null;
  estudiantes?: {
    id?: string;
    fecha_baja?: string | null;
    personas?: { nombre?: string | null; primer_apellido?: string | null; dni?: string | null; fecha_nacimiento?: string | null };
    escuela?: { nombre?: string | null };
    generos?: { descripcion?: string | null };
  };
  aulas?: { comision?: string | null; turno?: string | null };
  salas?: { nombre?: string | null };
  evaluaciones_estudiante_area?: Array<{
    id: string;
    area_id: string;
    estado_id?: string | null;
    puntaje?: number | null;
    totalPreguntas?: number;
    gruposRespondidos?: number;
    aciertos_individuales?: number;
    areas?: { nombre?: string; descripcion?: string };
    estados_evaluacion?: { descripcion?: string };
  }>;
}

/** Convierte la respuesta cruda del backend a un formato camelCase para el frontend. */
function mapToCamelCase(data: RawEvaluacionBackend): EvaluacionInstancia {
  const nombre = data?.estudiantes?.personas?.nombre ?? "";
  const apellido = data?.estudiantes?.personas?.primer_apellido ?? "";

  const nombreCompleto = [apellido, nombre].filter(Boolean).join(", ");

  const nombreEscuela = data.estudiantes?.escuela?.nombre ?? "";

  // Mapeo de áreas: Aseguramos que el estadoId sea exacto del backend
  let areasMapped: AreaDetalle[] = [];

  if (data.evaluaciones_estudiante_area) {
    areasMapped = data.evaluaciones_estudiante_area.map((item) => {
      const estadoArea = (item.estado_id ?? ESTADO_NO_INICIADA).toString().toUpperCase();

      return {
        id: item.area_id,
        instanciaId: item.id,
        nombre: item.areas?.nombre || "",
        descripcion: item.areas?.descripcion || "",
        orden: 0,
        estadoId: estadoArea,
        estadoDescripcion: item.estados_evaluacion?.descripcion || "",
        puntaje: item.puntaje ?? null,
        observacion: null,
        totalPreguntas: item.totalPreguntas ?? 0,
        pautasRespondidas: item.gruposRespondidos,
        aciertosIndividuales: item.aciertos_individuales ?? 0,
      };
    });
  }

  return {
    id: data.id,
    estudianteId: data.estudiante_id,
    estudianteNombre: nombreCompleto || data.estudiante_id,

    estudiante: {
      id: data.estudiantes?.id || "",
      nombre,
      apellido,
      dni: data.estudiantes?.personas?.dni || "",
      fechaNacimiento: data.estudiantes?.personas?.fecha_nacimiento || null,
      genero: data.estudiantes?.generos?.descripcion ?? "",
      escuelaNombre: nombreEscuela || "No asignada",
      fechaBaja: data.estudiantes?.fecha_baja ?? null,
    },

    profesorId: data.profesor_id,
    salaId: data.sala_id,
    aulaId: data.aula_id ?? undefined,
    aulaLabel: data.aulas ? `${data.aulas.comision ?? ""} (${data.aulas.turno ?? ""})`.trim() : undefined,
    escuelaNombre: data.estudiantes?.escuela?.nombre ?? "",
    salaNombre: data.salas?.nombre || `Sala de ${data.sala_id}`,
    tipoId: data.tipo_id,
    estadoId: data.estado_id,
    puntaje: data.puntaje,
    // Corrección de Fecha: Forzamos el parseo correcto
    createdAt: data.fecha_creacion ? new Date(data.fecha_creacion) : new Date(),
    areas: areasMapped,
    datosEvaluador: {
      sesionesCompletadas: esRangoSesiones(data.sesiones_completadas) ? data.sesiones_completadas : null,
      enTratamiento: typeof data.en_tratamiento === "boolean" ? data.en_tratamiento : null,
      tieneCud: typeof data.tiene_cud === "boolean" ? data.tiene_cud : null,
      observaciones: data.observaciones || null,
    },
    motivoIncompleta: esMotivoIncompleta(data.motivo_incompleta) ? data.motivo_incompleta : null,
  };
}

// ----------------------------------------------------------------------
// 3. FUNCIONES DEL WIZARD (FASE 2)
// ----------------------------------------------------------------------

/** Obtiene las preguntas y respuestas previas de un área dentro de una evaluación. */
export async function getPreguntasArea(evaluacionId: string, areaId: string): Promise<PreguntasResponse> {
  const res = await fetch(`${API_URL}/evaluaciones/${evaluacionId}/areas/${areaId}/preguntas`, {
    headers: getAuthHeaders(),
  })
  if (!res.ok) throw new Error("Error al cargar preguntas")
  const json = await res.json()
  return json.data
}

/** Envía las respuestas de una evaluación parcial y actualiza su estado. */
export async function enviarRespuestas(
  evaluacionId: string,
  areaId: string,
  questions: { id: string, answer: number | null }[]
): Promise<void> {
  const res = await fetch(`${API_URL}/evaluaciones/${evaluacionId}/respuestas`, {
    method: "POST",
    headers: getAuthHeaders(),
    body: JSON.stringify({ areaId, questions })
  })

  if (!res.ok) {
    const errorData = await res.json().catch(() => ({}))
    const msg = errorData.error?.description || errorData.message || "Error al guardar respuestas."
    throw new Error(msg)
  }
}

// --------------------------------------------------------------------------
// 3. API CALLS
// --------------------------------------------------------------------------

/** Obtiene una instancia de evaluación por ID. */
export async function getEvaluacionInstanciaById(id: string): Promise<EvaluacionInstancia> {
  const res = await fetch(`${API_URL}/evaluaciones/${id}`, {
    headers: getAuthHeaders(),
  })
  const json = await res.json().catch(() => null)

  if (!res.ok) throw new Error(json?.message || "Error al cargar la evaluación")

  return mapToCamelCase(json.data as RawEvaluacionBackend)
}

/** Obtiene evaluaciones filtradas por escuela, rol o profesor. */
export async function getEvaluacionesInstancias(filters?: {
  escuela_id?: string;
  rol?: string;
  profesorId?: string;
}): Promise<EvaluacionInstancia[]> {
  const params = new URLSearchParams();
  if (filters?.escuela_id) params.append("escuela_id", filters.escuela_id);
  if (filters?.rol) params.append("rol", filters.rol);
  if (filters?.profesorId) params.append("profesorId", filters.profesorId);

  const res = await fetch(`${API_URL}/evaluaciones?${params.toString()}`, {
    headers: getAuthHeaders(),
  });
  if (!res.ok) throw new Error("Error al cargar las evaluaciones");

  const resData = await res.json();
  return (resData.data as RawEvaluacionBackend[] || []).map(mapToCamelCase);
}

/** Crea una nueva instancia de evaluación. */
export async function crearEvaluacionInstancia(
  data: CreateEvaluacionPayload,
  userInfo?: { userId: string; userRole: string }
): Promise<EvaluacionInstancia> {
  const payload = {
    ...data,
    ...(userInfo && {
      userId: userInfo.userId,
      userRole: userInfo.userRole
    })
  };

  const res = await fetch(`${API_URL}/evaluaciones`, {
    method: "POST",
    headers: getAuthHeaders(),
    body: JSON.stringify(payload),
  });

  const responseData = await res.json();
  if (!res.ok) {
    throw new EvaluacionApiError(
      responseData.message || "Error al crear la evaluación",
      responseData.error?.code,
      responseData.error?.details?.evaluacion_existente?.id,
    );
  }

  return mapToCamelCase(responseData.data as RawEvaluacionBackend);
}

/** Obtiene las evaluaciones de un estudiante con paginación opcional. */
export async function getEvaluacionesInstanciasByEstudiante(
  estudianteId: string,
  opts?: { limit?: number; offset?: number },
): Promise<EvaluacionInstancia[]> {
  const params = new URLSearchParams()
  params.set("estudianteId", estudianteId)
  if (opts?.limit !== undefined) params.set("limit", String(opts.limit))
  if (opts?.offset !== undefined) params.set("offset", String(opts.offset))

  const res = await fetch(`${API_URL}/evaluaciones?${params.toString()}`, {
    headers: getAuthHeaders(),
  })
  if (!res.ok) throw new Error("Error al cargar el historial")
  const resData = await res.json()
  return (resData.data || []).map(mapToCamelCase)
}

/** Obtiene las evaluaciones de un profesor con paginación opcional. */
export async function getEvaluacionesInstanciasByProfesor(
  profesorId: string,
  opts?: { limit?: number; offset?: number },
): Promise<EvaluacionInstancia[]> {
  const params = new URLSearchParams()
  params.set("profesorId", profesorId)
  if (opts?.limit !== undefined) params.set("limit", String(opts.limit))
  if (opts?.offset !== undefined) params.set("offset", String(opts.offset))

  const res = await fetch(`${API_URL}/evaluaciones?${params.toString()}`, {
    headers: getAuthHeaders(),
  })
  if (!res.ok) throw new Error("Error al cargar evaluaciones del docente")
  const resData = await res.json()
  return (resData.data as RawEvaluacionBackend[] || []).map(mapToCamelCase)
}

/** Cambia solo el tipo (inicial/cierre) de una evaluación: PATCH /evaluaciones/:id { tipo_id }. */
export async function cambiarTipoEvaluacion(id: string, tipo: TipoEvaluacion): Promise<EvaluacionInstancia> {
  const res = await fetch(`${API_URL}/evaluaciones/${id}`, {
    method: "PATCH",
    headers: getAuthHeaders(),
    body: JSON.stringify({ tipo_id: tipo }),
  })
  const responseData = await res.json().catch(() => ({}))
  if (!res.ok) {
    throw new EvaluacionApiError(responseData.message || "Error al cambiar el tipo de la evaluación", responseData.error?.code)
  }
  return mapToCamelCase(responseData.data as RawEvaluacionBackend)
}

/**
 * Guarda las "Preguntas para el evaluador": PUT /evaluaciones/:id/datos-evaluador.
 * Reemplaza los cuatro campos (null = sin responder). No toca puntajes ni el estado.
 */
export async function guardarDatosEvaluador(id: string, datos: DatosEvaluador): Promise<EvaluacionInstancia> {
  const res = await fetch(`${API_URL}/evaluaciones/${id}/datos-evaluador`, {
    method: "PUT",
    headers: getAuthHeaders(),
    body: JSON.stringify({
      sesiones_completadas: datos.sesionesCompletadas,
      en_tratamiento: datos.enTratamiento,
      tiene_cud: datos.tieneCud,
      observaciones: datos.observaciones,
    }),
  })
  const responseData = await res.json().catch(() => ({}))
  if (!res.ok) {
    throw new EvaluacionApiError(responseData.message || "Error al guardar los datos del evaluador", responseData.error?.code)
  }
  return mapToCamelCase(responseData.data as RawEvaluacionBackend)
}

/**
 * Cierra como desaprobada una evaluación que no se puede terminar, o la reabre con `null`:
 * PUT /evaluaciones/:id/cierre-sin-completar { motivo } (ADR 0023).
 */
export async function cerrarSinCompletar(id: string, motivo: MotivoIncompleta | null): Promise<EvaluacionInstancia> {
  const res = await fetch(`${API_URL}/evaluaciones/${id}/cierre-sin-completar`, {
    method: "PUT",
    headers: getAuthHeaders(),
    body: JSON.stringify({ motivo }),
  })
  const responseData = await res.json().catch(() => ({}))
  if (!res.ok) {
    throw new EvaluacionApiError(responseData.message || "Error al cerrar la evaluación", responseData.error?.code)
  }
  return mapToCamelCase(responseData.data as RawEvaluacionBackend)
}

/** Elimina una instancia de evaluación agregando contexto de usuario en query params. */
export async function eliminarEvaluacionInstancia(
  id: string,
  userInfo?: { userId?: string; userRole?: string; usuario_id?: string; rol?: string }
): Promise<void> {
  const params = new URLSearchParams();
  const usuarioId = userInfo?.usuario_id ?? userInfo?.userId;
  const rol = userInfo?.rol ?? userInfo?.userRole;
  if (usuarioId) params.append("usuario_id", usuarioId);
  if (rol) params.append("rol", rol);

  const url = `${API_URL}/evaluaciones/${id}${params.toString() ? `?${params.toString()}` : ''}`;

  const res = await fetch(url, {
    method: "DELETE",
    headers: getAuthHeaders(),
  });

  if (!res.ok) {
    const errorData = await res.json().catch(() => ({}));
    throw new Error(errorData.message || "Error al eliminar la evaluación");
  }
}

/** Obtiene preguntas y respuestas para la revisión de una evaluación y un área. */
export async function getRespuestasParaRevision(evaluacionId: string, areaId: string): Promise<PreguntasResponse> {
  const res = await fetch(`${API_URL}/evaluaciones/${evaluacionId}/areas/${areaId}/preguntas`, {
    headers: getAuthHeaders(),
  });
  if (!res.ok) throw new Error("Error al cargar respuestas para revisión.");
  const json = await res.json();
  return json.data;
}
