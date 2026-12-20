/* Tipos compartidos del plan de migración y su informe (PRD 00-24). Puro: lo
   usan el servidor (engine.ts) y los componentes del navegador. */

export interface PlanOrden {
  movimientos: { de: string; a: string; motivo: string; renombrado?: string | null }[];
  reescrituras: { archivo: string; linea: number; antes: string; despues: string; motivo: string }[];
  no_resueltas: { archivo: string; linea: number; comando: string; ruta: string }[];
  colisiones: { deseado?: string; resuelto_con?: string; origenes: string[] }[];
  sin_uso: { carpeta: string; archivos: string[] }[];
  carpetas_creadas: string[];
  rutas_busqueda: string[];
  principal_nuevo: string;
  ya_ordenado: boolean;
}

export interface InformeMigracion {
  motivo?: string;
  tipo?: string;
  origen?: string;
  movimientos?: number;
  reescrituras?: number;
  no_resueltas?: unknown[];
  colisiones?: unknown[];
  archivo_principal?: string;
  motor?: string;
  compilacion_origen?: { success: boolean; paginas?: number; log?: string };
  compilacion?: { success: boolean; paginas?: number; log?: string };
  paginas_distintas?: number[];
}
