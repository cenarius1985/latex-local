import type { EventConfig } from './slots';

export type Proyecto = { id: string; carpeta: string; permiso: string };
export type Aviso = { id: string; carpeta: string; titulo: string; detalle: string; revision?: boolean };
export type Avisos = { avisos: Aviso[]; incompleto: boolean };
export type Reunion = {
  id: string; carpeta: string; titulo: string; autor: string; propia: boolean;
  config: EventConfig; estado: 'abierta' | 'confirmada' | 'cancelada'; horario: string | null;
  respuestas: { nombre: string; mia: boolean; bloques: string[] }[];
};
export type Agenda = { url?:string; proyectos: Proyecto[]; reuniones: Reunion[] };

export function coincidencias(respuestas: Reunion['respuestas']) {
  const counts = new Map<string, number>();
  for (const r of respuestas) {
    for (const slot of new Set(r.bloques)) counts.set(slot, (counts.get(slot) ?? 0) + 1);
  }
  const max = Math.max(0, ...counts.values());
  const best = new Set([...counts.keys()].filter(s => counts.get(s) === max).sort());
  return { counts, best, max };
}
