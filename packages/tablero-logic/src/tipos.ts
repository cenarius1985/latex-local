/**
 * Tipos del módulo 36 · Tareas (tableros estilo Trello). Puros: los usan el
 * servidor (cargas por RPC) y el cliente (tablero). Espejan el JSON de las
 * funciones de la migración 0103 — si cambia una, cambia el otro.
 */

/** Etiqueta del tablero (catálogo en tareas_tableros.etiquetas). */
export type Etiqueta = { id: string; nombre: string; color: string };

export type Prioridad = 'baja' | 'normal' | 'alta' | 'urgente';

/** Por qué una tarjeta está en el Archivo. */
export type MotivoArchivo = 'manual' | 'auto' | 'lista' | 'tablero';

/** La tarjeta tal como la trae tareas_cargar_tablero (resumen de la columna). */
export type TarjetaTablero = {
  id: string;
  lista_id: string | null;
  titulo: string;
  descripcion: string;
  orden: number;
  vence_en: string | null;
  prioridad: Prioridad;
  etiqueta_ids: string[];
  asignados: string[];
  completada_en: string | null;
  ultima_actividad_en: string | null;
  created_at: string;
  created_by: string | null;
  creador: string | null;
  checklist_total: number;
  checklist_hechos: number;
  comentarios: number;
  adjuntos: number;
};

export type ListaTablero = {
  id: string;
  nombre: string;
  orden: number;
  /** Lista de fin («Hecho»): toda tarjeta que entra queda completada. */
  completa: boolean;
  tarjetas: TarjetaTablero[];
};

export type TableroTareas = {
  id: string;
  proyecto_id: string;
  nombre: string;
  descripcion: string;
  etiquetas: Etiqueta[];
  archivado_en: string | null;
  listas: ListaTablero[];
};

/** Una fila del selector de tableros (tareas_listar_tableros). */
export type ResumenTablero = {
  id: string;
  nombre: string;
  descripcion: string;
  etiquetas: Etiqueta[];
  archivado_en: string | null;
  total: number;
  vencidas: number;
};

export type ItemChecklist = { id: string; titulo: string; hecho: boolean; hecho_en: string | null; creado_en: string };

export type ComentarioTarjeta = {
  id: string;
  texto: string;
  autor_id: string;
  autor: string | null;
  editado_en: string | null;
  creado_en: string;
};

export type AdjuntoTarjeta = { id: string; nombre: string; tipo: string; tamano_bytes: number; creado_en: string };

export type EntradaActividad = {
  id: number;
  tipo: string;
  detalle: Record<string, unknown>;
  usuario_id: string | null;
  usuario: string | null;
  creado_en: string;
};

/** Lo que trae tareas_cargar_tarjeta: el detalle completo de una tarjeta. */
export type DetalleTarjeta = {
  tablero: { id: string; nombre: string; etiquetas: Etiqueta[]; archivado_en: string | null };
  listas: { id: string; nombre: string; orden: number; completa: boolean }[];
  tarjeta: {
    id: string;
    proyecto_id: string;
    tablero_id: string;
    lista_id: string | null;
    titulo: string;
    descripcion: string;
    orden: number;
    vence_en: string | null;
    prioridad: Prioridad;
    etiqueta_ids: string[];
    asignados: string[];
    completada_en: string | null;
    archivada_en: string | null;
    archivada_motivo: MotivoArchivo | null;
    created_at: string;
    created_by: string | null;
    creador: string | null;
    checklist: ItemChecklist[];
    comentarios: ComentarioTarjeta[];
    adjuntos: AdjuntoTarjeta[];
    actividad: EntradaActividad[];
  };
};

/** Una tarjeta del Archivo (tareas_listar_archivo). */
export type ItemArchivo = {
  id: string;
  titulo: string;
  tablero_id: string;
  tablero: string;
  lista_id: string | null;
  archivada_en: string;
  archivada_motivo: MotivoArchivo;
  completada_en: string | null;
  prioridad: Prioridad;
  etiqueta_ids: string[];
  asignados: string[];
  vence_en: string | null;
  adjuntos: number;
};

/**
 * Política de archivo y purga de la empresa (projects.settings.tareas).
 * null = nunca. Mismo criterio que tareas_mantenimiento en la base.
 */
export type ConfigTareas = { diasArchivar: number | null; diasPurgar: number | null };

/** Miembro de la empresa, para asignar responsables y poner nombres. */
export type MiembroTareas = { id: string; nombre: string };
