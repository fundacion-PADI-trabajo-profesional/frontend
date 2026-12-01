import { describe, it, expect } from "vitest";
import {
  MOTIVOS_INCOMPLETA,
  areaCerradaSinCompletar,
  esMotivoIncompleta,
  etiquetaEstadoEvaluacion,
  etiquetaMotivo,
  puedeCerrarSinCompletar,
} from "../../src/utils/cierreSinCompletar";

describe("motivos", () => {
  it("son dos, con el texto que ve quien evalúa", () => {
    expect(MOTIVOS_INCOMPLETA).toEqual([
      { id: "rehuso", etiqueta: "Se rehusó a participar" },
      { id: "no_evaluable", etiqueta: "No se pudo evaluar (inasistencias)" },
    ]);
    expect(etiquetaMotivo("rehuso")).toBe("Se rehusó a participar");
  });

  it("esMotivoIncompleta sólo acepta esos dos", () => {
    expect(esMotivoIncompleta("rehuso")).toBe(true);
    expect(esMotivoIncompleta("no_evaluable")).toBe(true);
    expect(esMotivoIncompleta("otro")).toBe(false);
    expect(esMotivoIncompleta(null)).toBe(false);
  });
});

describe("puedeCerrarSinCompletar", () => {
  it("sólo mientras la evaluación está sin empezar o en progreso", () => {
    expect(puedeCerrarSinCompletar({ estadoId: "N" })).toBe(true);
    expect(puedeCerrarSinCompletar({ estadoId: "E" })).toBe(true);
    expect(puedeCerrarSinCompletar({ estadoId: "A" })).toBe(false);
    expect(puedeCerrarSinCompletar({ estadoId: "D" })).toBe(false);
  });

  it("una ya cerrada sin completar no se cierra de nuevo", () => {
    expect(puedeCerrarSinCompletar({ estadoId: "D", motivoIncompleta: "rehuso" })).toBe(false);
  });
});

describe("areaCerradaSinCompletar", () => {
  it("área desaprobada con pautas sin responder en una evaluación con motivo", () => {
    expect(areaCerradaSinCompletar("rehuso", { estadoId: "D", pautasRespondidas: 0, totalPreguntas: 7 })).toBe(true);
    expect(areaCerradaSinCompletar("no_evaluable", { estadoId: "D", pautasRespondidas: 3, totalPreguntas: 7 })).toBe(true);
  });

  it("un área que se respondió entera y desaprobó de verdad no lleva la marca", () => {
    expect(areaCerradaSinCompletar("rehuso", { estadoId: "D", pautasRespondidas: 7, totalPreguntas: 7 })).toBe(false);
  });

  it("sin motivo, o con el área aprobada, nunca", () => {
    expect(areaCerradaSinCompletar(null, { estadoId: "D", pautasRespondidas: 0, totalPreguntas: 7 })).toBe(false);
    expect(areaCerradaSinCompletar("rehuso", { estadoId: "A", pautasRespondidas: 7, totalPreguntas: 7 })).toBe(false);
  });

  it("sin datos de avance (listados generales) no se puede saber: no se marca", () => {
    expect(areaCerradaSinCompletar("rehuso", { estadoId: "D" })).toBe(false);
  });
});

describe("etiquetaEstadoEvaluacion", () => {
  it("desaprobada con motivo dice por qué", () => {
    expect(etiquetaEstadoEvaluacion("D", "rehuso", "Desaprobada")).toBe("Desaprobada · se rehusó");
    expect(etiquetaEstadoEvaluacion("D", "no_evaluable", "Desaprobada")).toBe("Desaprobada · no evaluada");
  });

  it("si con lo cargado alcanzó y quedó aprobada, el motivo se sigue viendo", () => {
    expect(etiquetaEstadoEvaluacion("A", "rehuso", "Aprobada")).toBe("Aprobada · se rehusó");
  });

  it("sin motivo deja la etiqueta de siempre", () => {
    expect(etiquetaEstadoEvaluacion("D", null, "Desaprobada")).toBe("Desaprobada");
    expect(etiquetaEstadoEvaluacion("E", undefined, "En progreso")).toBe("En progreso");
  });
});
