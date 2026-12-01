import { useEffect, useRef, useState } from "react"
import {
    Box,
    Card,
    CardContent,
    Typography,
    Grid,
    Chip,
    IconButton,
    CircularProgress,
    Button,
    Paper,
    Alert,
    Dialog,
    DialogTitle,
    DialogContent,
    DialogActions
} from "@mui/material"
import ArrowBackIcon from "@mui/icons-material/ArrowBack"
import ChevronRightIcon from "@mui/icons-material/ChevronRight"
import FaceIcon from '@mui/icons-material/Face';
import PsychologyIcon from '@mui/icons-material/Psychology';
import RecordVoiceOverIcon from '@mui/icons-material/RecordVoiceOver';
import FavoriteIcon from '@mui/icons-material/Favorite';
import DirectionsRunIcon from '@mui/icons-material/DirectionsRun';
import SchoolIcon from '@mui/icons-material/School';
import EditNoteIcon from '@mui/icons-material/EditNote';

import { cerrarSinCompletar, getEvaluacionInstanciaById, type EvaluacionInstancia } from "../../api/evaluaciones"
import { areaCerradaSinCompletar, etiquetaMotivo, puedeCerrarSinCompletar, type MotivoIncompleta } from "../../utils/cierreSinCompletar"
import CierreSinCompletar from "./CierreSinCompletar"
import { datosRevisionDeArea } from "../../utils/revision"
import EvaluacionWizard from "./EvaluacionWizard"
import EvaluacionRevision from "./EvaluacionRevision";
import PreguntasEvaluador from "./PreguntasEvaluador";
import { estadoDatosEvaluador, type EstadoDatosEvaluador } from "../../utils/datosEvaluador";
import { esIdentificadorInterno } from "../../utils/dni";
import { formatearFechaLarga } from "../../utils/fechas";

interface Props {
    evaluacionId: string
    onBack: () => void
    /** Área a abrir apenas carga la evaluación (se llegó tocando su anillo en el historial). */
    areaInicialId?: string
}

// Helper functions (calcularEdad, getAreaIcon, getStatusColor - mantienen su lógica)

const calcularEdad = (fechaNac: string | null | undefined) => {
    if (!fechaNac) return "-";
    const hoy = new Date();
    const nac = new Date(fechaNac);
    let edad = hoy.getFullYear() - nac.getFullYear();
    const m = hoy.getMonth() - nac.getMonth();
    if (m < 0 || (m === 0 && hoy.getDate() < nac.getDate())) {
        edad--;
    }
    const meses = (hoy.getMonth() + 12 * hoy.getFullYear()) - (nac.getMonth() + 12 * nac.getFullYear());
    const mesesRestantes = meses % 12;
    return `${edad} años, ${mesesRestantes} meses`;
}

const getAreaIcon = (areaId: string) => {
    switch (areaId) {
        case 'CG': return <PsychologyIcon sx={{ color: '#F59E0B' }} />;
        case 'CL': return <RecordVoiceOverIcon sx={{ color: '#EF4444' }} />;
        case 'SE': return <FavoriteIcon sx={{ color: '#8B5CF6' }} />;
        case 'SM': return <DirectionsRunIcon sx={{ color: '#EC4899' }} />;
        default: return <FaceIcon />;
    }
}

const getStatusColor = (estadoId: string) => {
    switch (estadoId) {
        case "N":
            return { bg: '#FEF3C7', text: '#D97706', label: 'No iniciada', color: 'warning' };
        case "E":
            return { bg: '#DBEAFE', text: '#2563EB', label: 'En Progreso', color: 'info' };
        case "A":
            return { bg: '#D1FAE5', text: '#059669', label: 'Aprobada', color: 'success' };
        case "D":
            return { bg: '#FEE2E2', text: '#EF4444', label: 'Desaprobada', color: 'error' };
        default:
            return { bg: '#F3F4F6', text: '#6B7280', label: 'Pendiente', color: 'default' };
    }
}

// La sección del evaluador no tiene puntaje: usa los mismos colores de chip que las áreas, sin aprobado/desaprobado.
const ESTILO_DATOS_EVALUADOR: Record<EstadoDatosEvaluador, { bg: string; text: string; label: string }> = {
    sin_iniciar: { bg: '#FEF3C7', text: '#D97706', label: 'No iniciada' },
    en_progreso: { bg: '#DBEAFE', text: '#2563EB', label: 'En Progreso' },
    completa: { bg: '#E0E7FF', text: '#4254B5', label: 'Completada' },
}

const getGeneroColor = (genero?: string) => {
    if (!genero) return "#9E9E9E"; // gris default

    const g = genero.toLowerCase();

    if (g.startsWith("f")) return "#F48FB1"; // rosa pastel
    if (g.startsWith("m")) return "#90CAF9"; // azul pastel

    return "#9E9E9E";
};


export default function EvaluacionDetalle({ evaluacionId, onBack, areaInicialId }: Props) {
    const [loading, setLoading] = useState(true)
    const [data, setData] = useState<EvaluacionInstancia | null>(null)
    const [error, setError] = useState<string | null>(null)

    // ESTADOS PARA EL WIZARD
    const [wizardOpen, setWizardOpen] = useState(false)
    const [selectedArea, setSelectedArea] = useState<{ id: string, nombre: string } | null>(null)

    // ESTADOS PARA REVISIÓN
    const [revisionOpen, setRevisionOpen] = useState(false);
    const [revisionData, setRevisionData] = useState<{ id: string, nombre: string, score: number, total: number, statusId: string } | null>(null);

    // Desde dónde se abrió el wizard: define a dónde se vuelve al cerrarlo
    const [wizardOrigen, setWizardOrigen] = useState<"ficha" | "revision">("ficha");
    // Elección de destino pendiente después de corregir desde la revisión
    const [postCorreccion, setPostCorreccion] = useState<{ areaId: string; nombre: string } | null>(null);

    // Sección "Preguntas para el evaluador"
    const [evaluadorOpen, setEvaluadorOpen] = useState(false);

    // Cierre sin completar (ADR 0023)
    const [cierreOpen, setCierreOpen] = useState(false);
    const [reabriendo, setReabriendo] = useState(false);
    const [errorReabrir, setErrorReabrir] = useState<string | null>(null);

    const confirmarCierre = async (motivo: MotivoIncompleta) => {
        setData(await cerrarSinCompletar(evaluacionId, motivo));
        setCierreOpen(false);
    }

    const reabrir = async () => {
        setReabriendo(true);
        setErrorReabrir(null);
        try {
            setData(await cerrarSinCompletar(evaluacionId, null));
        } catch (e: unknown) {
            setErrorReabrir(e instanceof Error ? e.message : "No se pudo reabrir la evaluación.");
        } finally {
            setReabriendo(false);
        }
    }

    // Carga inicial y recarga
    const loadEvaluationData = async (): Promise<EvaluacionInstancia | null> => {
        try {
            setLoading(true)
            const res = await getEvaluacionInstanciaById(evaluacionId)
            setData(res)
            return res
        } catch (err: unknown) {
            setError(err instanceof Error ? err.message : "Error al cargar la evaluación")
            return null
        } finally {
            setLoading(false)
        }
    }

    useEffect(() => {
        loadEvaluationData()
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [evaluacionId])


    const isReadOnly = !!data?.estudiante?.fechaBaja

    const handleAreaClick = (areaId: string, areaNombre: string, statusId: string, aciertosIndividuales: number, totalQuestions: number) => {
        if (statusId === 'A' || statusId === 'D' || statusId === 'C') {
            setRevisionData({
                id: areaId,
                nombre: areaNombre,
                score: aciertosIndividuales,
                total: totalQuestions,
                statusId: statusId
            });
            setRevisionOpen(true);
            return;
        }
        // Si el alumno está dado de baja, no se puede iniciar/continuar evaluación
        if (isReadOnly) return;
        setWizardOrigen("ficha");
        setSelectedArea({ id: areaId, nombre: areaNombre });
        setWizardOpen(true);
    }

    // Si se llegó tocando un área en el historial, se abre esa área una sola vez, con los datos ya
    // cargados. Al cerrarla queda la ficha, que es desde donde se vuelve al historial.
    const areaInicialAbierta = useRef(false);
    useEffect(() => {
        if (!areaInicialId || !data || areaInicialAbierta.current) return;
        areaInicialAbierta.current = true;
        const area = data.areas?.find((a) => a.id === areaInicialId);
        if (area) handleAreaClick(area.id, area.nombre, area.estadoId, area.aciertosIndividuales || 0, area.totalPreguntas || 0);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [data, areaInicialId]);

    // Abre el wizard para corregir desde la pantalla de revisión
    const handleCorrectFromRevision = () => {
        if (!revisionData || isReadOnly) return;
        setRevisionOpen(false);
        setWizardOrigen("revision");
        setSelectedArea({ id: revisionData.id, nombre: revisionData.nombre });
        setWizardOpen(true);
    }

    // Reabre la revisión de un área con los datos ya recargados
    const abrirRevisionDeArea = (fresco: EvaluacionInstancia | null, areaId: string) => {
        const datos = datosRevisionDeArea(fresco, areaId);
        if (!datos) return;
        setRevisionData(datos);
        setRevisionOpen(true);
    }

    if (loading) return <Box sx={{ p: 4, display: 'flex', justifyContent: 'center' }}><CircularProgress /></Box>
    if (error) return <Box sx={{ p: 4 }}><Typography color="error">{error}</Typography><Button onClick={onBack}>Volver</Button></Box>
    if (!data || !data.estudiante) return <Box sx={{ p: 4 }}><Typography>No se encontraron datos del estudiante.</Typography></Box>
    const evaluacion = data
    const overallStatus = getStatusColor(evaluacion.estadoId);

    const fechaEvaluacion = formatearFechaLarga(evaluacion.createdAt);

    return (
        <Box>
            {/* Header Nav */}
            <Box sx={{ display: 'flex', alignItems: 'center', mb: 2 }}>
                <IconButton
                    onClick={onBack}
                    sx={{
                        mr: 2,
                        bgcolor: '#f0f2f5',
                        '&:hover': { bgcolor: '#e4e6e9' }
                    }}
                >
                    <ArrowBackIcon />
                </IconButton>
                <Typography variant="h6" sx={{ flexGrow: 1, fontWeight: 'bold' }}>
                    Evaluación {evaluacion.tipoId === 'inicial' ? 'Inicial' : 'de Cierre'}
                </Typography>
                <Typography variant="subtitle1" sx={{ fontWeight: 'bold', color: '#000000' }}>
                    {evaluacion.salaNombre || evaluacion.salaId}
                </Typography>
            </Box>

            {/* AVISO ALUMNO DADO DE BAJA */}
            {isReadOnly && (
                <Alert severity="warning" sx={{ mb: 2 }}>
                    Este estudiante fue dado de baja. Las evaluaciones son de solo lectura.
                </Alert>
            )}

            {/* ALERT DE APROBACIÓN GENERAL */}
            {evaluacion.estadoId !== 'N' && evaluacion.estadoId !== 'E' && (
                <Alert
                    severity={overallStatus.color as 'success' | 'error'}
                    sx={{ mb: 3 }}
                    action={evaluacion.motivoIncompleta && !isReadOnly ? (
                        <Button color="inherit" size="small" onClick={reabrir} disabled={reabriendo} sx={{ textTransform: 'none', fontWeight: 700 }}>
                            {reabriendo ? "Reabriendo…" : "Reabrir evaluación"}
                        </Button>
                    ) : undefined}
                >
                    <Typography sx={{ fontWeight: 'bold' }}>ESTADO GENERAL: {overallStatus.label}</Typography>
                    {evaluacion.motivoIncompleta && (
                        <Typography variant="body2">
                            Cerrada sin completar: {etiquetaMotivo(evaluacion.motivoIncompleta).toLowerCase()}.
                        </Typography>
                    )}
                    {errorReabrir && <Typography variant="body2">{errorReabrir}</Typography>}
                    {evaluacion.puntaje !== null && evaluacion.puntaje !== undefined && (
                        <Typography variant="body2">Puntaje Total Obtenido: {evaluacion.puntaje.toFixed(2)}%</Typography>
                    )}
                </Alert>
            )}


            {/* Student Card */}
            <Card sx={{ mb: 4, borderRadius: 4 }}>
                <CardContent sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                    <Box sx={{ flexGrow: 1 }}>
                        {/* Fila 1: Icono + Nombre */}
                        <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                            <FaceIcon
                                sx={{
                                    color: getGeneroColor(evaluacion.estudiante?.genero),
                                    fontSize: 34,
                                }}
                            />
                            <Typography variant="h6" sx={{ fontWeight: 700 }}>
                                {evaluacion.estudiante?.nombre} {evaluacion.estudiante?.apellido}
                            </Typography>
                        </Box>

                        {/* Fila 2: DNI + Edad */}
                        <Box
                            sx={{
                                mt: 0.5,
                                display: "flex",
                                gap: 2,
                                flexWrap: "wrap",
                            }}
                        >
                            <Typography variant="body2" color="text.secondary">
                                {esIdentificadorInterno(evaluacion.estudiante?.dni) ? "ID interno:" : "DNI:"}{" "}
                                <Box component="span" sx={{ fontWeight: 700, color: "text.primary" }}>
                                    {evaluacion.estudiante?.dni ?? "-"}
                                </Box>
                            </Typography>

                            <Typography variant="body2" color="text.secondary">
                                Edad:{" "}
                                <Box component="span" sx={{ fontWeight: 700, color: "text.primary" }}>
                                    {calcularEdad(evaluacion.estudiante?.fechaNacimiento)}
                                </Box>
                            </Typography>
                        </Box>

                        {/* Fila 3: Chips Escuela + Comisión */}
                        <Box
                            sx={{
                                mt: 1,
                                display: "flex",
                                gap: 1,
                                flexWrap: "wrap",
                            }}
                        >
                            <Chip
                                icon={<SchoolIcon />}
                                label={evaluacion.estudiante?.escuelaNombre || "Escuela no asignada"}
                                sx={{
                                    bgcolor: "#d4edf5",
                                    color: "#00A5DB",
                                    fontWeight: 600,
                                }}
                            />

                            <Chip
                                label={`Comisión: ${evaluacion.aulaLabel || "Sin asignar"}`}
                                sx={{
                                    bgcolor: "#ebf4d2",
                                    color: "#9fbd4c",
                                    fontWeight: 600,
                                }}
                            />
                        </Box>

                        {/* (Si querés mantener la fecha evaluación abajo como antes) */}
                        <Grid container spacing={4} sx={{ mt: 1 }}>
                            <Grid item>
                                <Typography variant="caption" sx={{ display: "block" }}>
                                    Fecha Evaluación
                                </Typography>
                                <Typography variant="body2" sx={{ fontWeight: 600 }}>
                                    {fechaEvaluacion}
                                </Typography>
                            </Grid>
                        </Grid>
                    </Box>
                </CardContent>
            </Card>

            {/* Areas List */}
            <Typography variant="h6" sx={{ fontWeight: 700, mb: 2 }}>Áreas de Evaluación</Typography>
            <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                {evaluacion.areas?.map((area) => {
                    const sinCompletar = areaCerradaSinCompletar(evaluacion.motivoIncompleta, area);
                    const statusStyle = sinCompletar
                        ? { ...getStatusColor(area.estadoId), label: 'Sin completar' }
                        : getStatusColor(area.estadoId);

                    return (
                        <Paper
                            key={area.id}
                            elevation={0}
                            sx={{
                                p: 2,
                                border: '1px solid #eee',
                                borderRadius: 3,
                                display: 'flex',
                                alignItems: 'center',
                                cursor: 'pointer',
                                transition: 'all 0.2s',
                                // Deshabilitar el click si ya está completada
                                opacity: area.estadoId === 'C' ? 0.7 : 1,
                                '&:hover': {
                                    boxShadow: area.estadoId !== 'C' ? '0 4px 12px rgba(0,0,0,0.08)' : 'none',
                                    borderColor: area.estadoId !== 'C' ? 'transparent' : '#eee'
                                }
                            }}
                            onClick={() => handleAreaClick(area.id, area.nombre, area.estadoId, area.aciertosIndividuales || 0, area.totalPreguntas || 0)}
                        >

                            {/* Icon Box */}
                            <Box sx={{
                                mr: 2,
                                p: 1.5,
                                borderRadius: '12px',
                                bgcolor: '#fafafa',
                                display: 'flex'
                            }}>
                                {getAreaIcon(area.id)}
                            </Box>

                            {/* Text Info */}
                            <Box sx={{ flexGrow: 1 }}>
                                <Typography variant="subtitle1" sx={{ fontWeight: 700, lineHeight: 1.2 }}>
                                    {area.nombre}
                                </Typography>
                                <Typography variant="body2" color="text.secondary">
                                    {area.descripcion}
                                </Typography>
                                <Chip
                                    label={statusStyle.label}
                                    size="small"
                                    sx={{
                                        mt: 0.5,
                                        bgcolor: statusStyle.bg,
                                        color: statusStyle.text
                                    }}
                                />

                                {area.estadoId !== "N" && area.totalPreguntas !== undefined && (
                                    <Typography variant="caption" sx={{ ml: 1, color: '#666', fontWeight: 'bold' }}>
                                        ({area.aciertosIndividuales || 0} / {area.totalPreguntas} respuestas logradas)
                                    </Typography>
                                )}
                            </Box>

                            {/* Action Arrow */}
                            <ChevronRightIcon sx={{ color: '#999' }} />
                        </Paper>
                    )
                })}

                {/* Quinta tarjeta: preguntas para el evaluador (sin puntaje, no cambia el estado general) */}
                {(() => {
                    const estilo = ESTILO_DATOS_EVALUADOR[estadoDatosEvaluador(evaluacion.datosEvaluador, evaluacion.tipoId)];
                    return (
                        <Paper
                            elevation={0}
                            role="button"
                            aria-label="Preguntas para el evaluador"
                            sx={{
                                p: 2,
                                border: '1px solid #eee',
                                borderRadius: 3,
                                display: 'flex',
                                alignItems: 'center',
                                cursor: 'pointer',
                                transition: 'all 0.2s',
                                '&:hover': { boxShadow: '0 4px 12px rgba(0,0,0,0.08)', borderColor: 'transparent' },
                            }}
                            onClick={() => setEvaluadorOpen(true)}
                        >
                            <Box sx={{ mr: 2, p: 1.5, borderRadius: '12px', bgcolor: '#fafafa', display: 'flex' }}>
                                <EditNoteIcon sx={{ color: '#375E9E' }} />
                            </Box>
                            <Box sx={{ flexGrow: 1 }}>
                                <Typography variant="subtitle1" sx={{ fontWeight: 700, lineHeight: 1.2 }}>
                                    Preguntas para el evaluador
                                </Typography>
                                <Typography variant="body2" color="text.secondary">
                                    {evaluacion.tipoId === 'cierre' ? 'Sesiones, tratamiento y observaciones' : 'Tratamiento y observaciones'}
                                </Typography>
                                <Chip label={estilo.label} size="small" sx={{ mt: 0.5, bgcolor: estilo.bg, color: estilo.text }} />
                            </Box>
                            <ChevronRightIcon sx={{ color: '#999' }} />
                        </Paper>
                    );
                })()}
            </Box>

            {/* Cuando no se puede terminar de evaluar: el chico se rehúsa o casi no vino (ADR 0023) */}
            {!isReadOnly && puedeCerrarSinCompletar(evaluacion) && (
                <Box sx={{ mt: 3, display: 'flex', alignItems: 'center', gap: 2, flexWrap: 'wrap' }}>
                    <Typography variant="body2" color="text.secondary" sx={{ flex: '1 1 220px' }}>
                        ¿No se puede terminar de evaluar? Si se rehúsa a participar o no asistió, podés cerrarla igual.
                    </Typography>
                    <Button variant="outlined" color="error" onClick={() => setCierreOpen(true)} sx={{ textTransform: 'none', borderRadius: 2 }}>
                        Cerrar sin completar
                    </Button>
                </Box>
            )}

            <CierreSinCompletar
                open={cierreOpen}
                onClose={() => setCierreOpen(false)}
                areasPendientes={(evaluacion.areas ?? []).filter((a) => a.estadoId !== 'A' && a.estadoId !== 'D').map((a) => a.nombre)}
                onConfirmar={confirmarCierre}
            />

            <PreguntasEvaluador
                open={evaluadorOpen}
                onClose={() => setEvaluadorOpen(false)}
                evaluacionId={evaluacionId}
                tipoId={evaluacion.tipoId}
                datos={evaluacion.datosEvaluador}
                soloLectura={isReadOnly}
                onGuardado={(actualizada) => setData((prev) => (prev ? { ...prev, datosEvaluador: actualizada.datosEvaluador } : prev))}
            />

            {/* WIZARD MODAL */}
            <EvaluacionWizard
                open={wizardOpen}
                onClose={async () => {
                    setWizardOpen(false);
                    const areaCerrada = selectedArea;
                    setSelectedArea(null);
                    const fresco = await loadEvaluationData();
                    if (wizardOrigen === "revision" && areaCerrada && fresco) {
                        setPostCorreccion({ areaId: areaCerrada.id, nombre: areaCerrada.nombre });
                    }
                }}
                evaluacionId={evaluacionId}
                areaId={selectedArea?.id || ""}
                areaNombre={selectedArea?.nombre || ""}
            />

            {/* REVISIÓN MODAL */}
            {revisionData && (
                <EvaluacionRevision
                    open={revisionOpen}
                    onClose={() => {
                        setRevisionOpen(false);
                        setRevisionData(null);
                        loadEvaluationData();
                    }}
                    onCorrect={isReadOnly ? undefined : handleCorrectFromRevision}
                    evaluacionId={evaluacionId}
                    areaId={revisionData.id}
                    areaNombre={revisionData.nombre}
                    score={revisionData.score}
                    total={revisionData.total}
                    statusId={revisionData.statusId}
                />
            )}

            {/* Al cerrar una corrección abierta desde la revisión: ¿volver a la revisión o quedarse en la ficha? */}
            <Dialog open={!!postCorreccion} onClose={() => setPostCorreccion(null)} PaperProps={{ sx: { borderRadius: 3 } }}>
                <DialogTitle sx={{ fontWeight: 700 }}>¿A dónde querés volver?</DialogTitle>
                <DialogContent>
                    <Typography variant="body2" color="text.secondary">Las correcciones ya quedaron guardadas.</Typography>
                </DialogContent>
                <DialogActions sx={{ px: 3, pb: 2, gap: 1, flexWrap: "wrap" }}>
                    <Button onClick={() => setPostCorreccion(null)} sx={{ textTransform: "none", color: "#666" }}>
                        Ir a la ficha de la evaluación
                    </Button>
                    <Button
                        variant="contained"
                        onClick={() => { const destino = postCorreccion; setPostCorreccion(null); if (destino) abrirRevisionDeArea(data, destino.areaId); }}
                        sx={{ bgcolor: "#5c7cfa", textTransform: "none", borderRadius: 2 }}
                    >
                        Volver a la revisión de {postCorreccion?.nombre}
                    </Button>
                </DialogActions>
            </Dialog>
        </Box>
    )
}