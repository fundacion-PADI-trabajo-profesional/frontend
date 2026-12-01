import { describe, it, expect } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import AnillosAreas from "../../src/components/evaluaciones/AnillosAreas";
import type { AreaDetalle } from "../../src/api/evaluaciones";

const area = (id: string, nombre: string, estadoId: string, pautasRespondidas: number, totalPreguntas: number): AreaDetalle => ({
    id, instanciaId: `i-${id}`, nombre, descripcion: "", orden: 0, estadoId, estadoDescripcion: "", puntaje: null, observacion: null,
    pautasRespondidas, totalPreguntas,
});

// Una evaluación cerrada sin completar (ADR 0023): Cognitiva se respondió entera y desaprobó; Socioemocional no se llegó a tomar.
const AREAS = [area("SM", "Sensoriomotora", "A", 8, 8), area("CG", "Cognitiva", "D", 9, 9), area("SE", "Socioemocional", "D", 0, 7)];

const html = (motivoIncompleta: "rehuso" | null) => renderToStaticMarkup(createElement(AnillosAreas, { areas: AREAS, motivoIncompleta }));

describe("AnillosAreas en una evaluación cerrada sin completar", () => {
    it("el área que no se terminó dice 'Sin completar'; la que desaprobó de verdad sigue 'Desaprobada'", () => {
        const salida = html("rehuso");
        expect(salida).toContain('aria-label="Socioemocional: Sin completar"');
        expect(salida).toContain('aria-label="Cognitiva: Desaprobada"');
        expect(salida).toContain('aria-label="Sensoriomotora: Aprobada"');
    });

    it("sin motivo, un área desaprobada es simplemente 'Desaprobada'", () => {
        expect(html(null)).toContain('aria-label="Socioemocional: Desaprobada"');
    });
});
