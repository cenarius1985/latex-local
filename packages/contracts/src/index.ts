/* Contratos compartidos entre apps/web, apps/worker y el motor LaTeX.
   Cada esquema valida lo que cruza los límites entre servicios. */
import { z } from 'zod';

export const motores = ['pdflatex', 'xelatex', 'lualatex', 'latex-dvips'] as const;
export const modos = ['final', 'draft'] as const;

export const esquemaConfigProyecto = z.object({
  engine: z.enum(motores),
  mode: z.enum(modos),
  passes: z.number().int().min(1).max(10),
  main_file: z.string().min(1),
  /** Carpetas del proyecto donde TeX busca además de la del principal; ausente en la
      configuración que guardan las versiones anteriores. */
  search_paths: z.array(z.string()).optional(),
  linked_path: z.string(),
});
export type ConfigProyecto = z.infer<typeof esquemaConfigProyecto>;

export const esquemaResultadoCompilacion = z.object({
  success: z.boolean(),
  log: z.string(),
  has_pdf: z.boolean(),
  duration: z.number(),
  diagnostics: z.array(
    z.object({
      file: z.string().optional(),
      line: z.number().optional(),
      message: z.string(),
      severity: z.enum(['error', 'warning']),
    })
  ),
  main_file: z.string(),
});
export type ResultadoCompilacion = z.infer<typeof esquemaResultadoCompilacion>;

export const esquemaEventoCompilacion = z.discriminatedUnion('type', [
  z.object({ type: z.literal('start'), main_file: z.string(), engine: z.string(), mode: z.string() }),
  z.object({ type: z.literal('line'), text: z.string() }),
  esquemaResultadoCompilacion.extend({ type: z.literal('result') }),
]);
export type EventoCompilacion = z.infer<typeof esquemaEventoCompilacion>;

export const esquemaProyectosRegistro = z.object({
  nombre: z.string().min(1).max(80),
  carpeta: z.string().min(1),
  archivo_principal: z.string().default('main.tex'),
  motor: z.enum(motores).default('pdflatex'),
  auto_commit: z.enum(['apagado', 'por_cambios', 'por_minutos', 'al_cerrar']).default('apagado'),
});
export type ProyectoRegistro = z.infer<typeof esquemaProyectosRegistro>;

/* Tablero (Etapa 4): la forma que viaja por la sincronización. */
export const prioridades = ['baja', 'normal', 'alta', 'urgente'] as const;

export const esquemaTarjeta = z.object({
  id: z.string().uuid(),
  tablero_id: z.string().uuid(),
  lista_id: z.string().uuid().nullable(),
  titulo: z.string().min(1).max(300),
  descripcion: z.string().default(''),
  orden: z.number().int(),
  vence_en: z.string().datetime().nullable(),
  prioridad: z.enum(prioridades).default('normal'),
  etiqueta_ids: z.array(z.string().uuid()).default([]),
  completada_en: z.string().datetime().nullable(),
  version: z.number().int(),
  actualizado_en: z.string().datetime(),
  dispositivo_id: z.string(),
  eliminado_en: z.string().datetime().nullable(),
});
export type Tarjeta = z.infer<typeof esquemaTarjeta>;

/* Clave maestra de cifrado (APP_ENCRYPTION_KEY) como 32 bytes. La web cifra con
   ella las credenciales guardadas y el worker las descifra: los dos deben leer
   el mismo valor con la misma regla. Se admite en dos formatos, que no se
   confunden entre sí: 32 caracteres alfanuméricos (el que genera coordinador.py)
   o 32 bytes en base64 (el que pedían las versiones anteriores). */
export function bytesDeClaveMaestra(valor: string): Uint8Array {
  const texto = valor.trim();
  if (/^[A-Za-z0-9]{32}$/.test(texto)) return Uint8Array.from(texto, (caracter) => caracter.charCodeAt(0));
  if (/^[A-Za-z0-9+/]+={0,2}$/.test(texto)) {
    try {
      const clave = Uint8Array.from(atob(texto), (caracter) => caracter.charCodeAt(0));
      if (clave.length === 32) return clave;
    } catch {
      // Base64 mal formado (longitud imposible): se rechaza abajo.
    }
  }
  throw new Error('APP_ENCRYPTION_KEY debe tener 32 caracteres alfanuméricos o ser 32 bytes en base64.');
}
