import { useEffect, useState } from "react"
import { Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, Radio, RadioGroup, Typography } from "@mui/material"
import { MOTIVOS_INCOMPLETA, type MotivoIncompleta } from "../../utils/cierreSinCompletar"

interface Props {
  open: boolean
  onClose: () => void
  /** Nombres de las áreas sin terminar, que se cierran con lo que tengan cargado. */
  areasPendientes: string[]
  /** Cierra la evaluación con ese motivo. Si rechaza, el diálogo muestra el mensaje y queda abierto. */
  onConfirmar: (motivo: MotivoIncompleta) => Promise<void>
}

/** Diálogo para cerrar como desaprobada una evaluación que no se puede terminar (ADR 0023). */
export default function CierreSinCompletar({ open, onClose, areasPendientes, onConfirmar }: Props) {
  const [motivo, setMotivo] = useState<MotivoIncompleta | null>(null)
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (open) {
      setMotivo(null)
      setError(null)
    }
  }, [open])

  const confirmar = async () => {
    if (!motivo) return
    setGuardando(true)
    setError(null)
    try {
      await onConfirmar(motivo)
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "No se pudo cerrar la evaluación.")
    } finally {
      setGuardando(false)
    }
  }

  return (
    <Dialog open={open} onClose={guardando ? undefined : onClose} fullWidth maxWidth="xs" PaperProps={{ sx: { borderRadius: 3 } }}>
      <DialogTitle sx={{ fontWeight: 700 }}>Cerrar sin completar</DialogTitle>
      <DialogContent>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
          Para cuando no se puede terminar de evaluar. La evaluación se cierra con lo que ya cargaste:{" "}
          <strong>lo que falta responder cuenta como no logrado</strong>
          {areasPendientes.length > 0 && <> ({areasPendientes.join(", ")})</>}.
          Se puede reabrir después.
        </Typography>
        <Typography variant="subtitle2" sx={{ fontWeight: 700 }}>¿Por qué no se completó?</Typography>
        <RadioGroup value={motivo ?? ""} onChange={(e) => setMotivo(e.target.value as MotivoIncompleta)}>
          {MOTIVOS_INCOMPLETA.map((m) => (
            <FormControlLabel key={m.id} value={m.id} control={<Radio />} label={m.etiqueta} />
          ))}
        </RadioGroup>
        {error && <Alert severity="error" sx={{ mt: 1 }}>{error}</Alert>}
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button onClick={onClose} disabled={guardando} sx={{ textTransform: "none", color: "#666" }}>Cancelar</Button>
        <Button variant="contained" color="error" onClick={confirmar} disabled={!motivo || guardando} sx={{ textTransform: "none", borderRadius: 2 }}>
          {guardando ? "Cerrando…" : "Cerrar evaluación"}
        </Button>
      </DialogActions>
    </Dialog>
  )
}
