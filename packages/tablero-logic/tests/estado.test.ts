import { describe, expect, it } from 'vitest';
import type { ResultadoAccion } from '../src/resultado';
import type { DetalleTarjeta, ItemArchivo, ResumenTablero, TableroTareas } from '../src/tipos';
import { SIN_AVISO, conTablero, estadoInicial, mismaDireccion, reductor, urlTareas, type EstadoTareas } from '../src/estado';

const tablero = (conTarjeta = 'Primera'): TableroTareas => ({
  id: 'tablero-1',
  proyecto_id: 'empresa-1',
  nombre: 'Operación',
  descripcion: '',
  etiquetas: [
    { id: 'e1', nombre: 'Urgente', color: '#dc2626' },
    { id: 'e2', nombre: 'Cliente', color: '#0ea5e9' },
  ],
  archivado_en: null,
  listas: [
    {
      id: 'l1',
      nombre: 'Por hacer',
      orden: 1,
      completa: false,
      tarjetas: [
        {
          id: 't1',
          lista_id: 'l1',
          titulo: conTarjeta,
          descripcion: '',
          orden: 1,
          vence_en: null,
          prioridad: 'normal',
          etiqueta_ids: [],
          asignados: [],
          completada_en: null,
          ultima_actividad_en: null,
          created_at: '2026-12-09T12:00:00.000Z',
          created_by: null,
          creador: null,
          checklist_total: 0,
          checklist_hechos: 0,
          comentarios: 0,
          adjuntos: 0,
        },
        {
          id: 't2',
          lista_id: 'l1',
          titulo: 'Otra',
          descripcion: '',
          orden: 2,
          vence_en: null,
          prioridad: 'normal',
          etiqueta_ids: [],
          asignados: [],
          completada_en: null,
          ultima_actividad_en: null,
          created_at: '2026-12-09T12:00:00.000Z',
          created_by: null,
          creador: null,
          checklist_total: 0,
          checklist_hechos: 0,
          comentarios: 0,
          adjuntos: 0,
        },
      ],
    },
  ],
});

const resumenes: ResumenTablero[] = [
  { id: 'tablero-1', nombre: 'Operación', descripcion: '', etiquetas: [], archivado_en: null, total: 2, vencidas: 0 },
  { id: 'tablero-2', nombre: 'Viejo', descripcion: '', etiquetas: [], archivado_en: '2026-12-01T00:00:00.000Z', total: 5, vencidas: 0 },
];

const detalle = (id = 't1'): DetalleTarjeta =>
  ({
    tablero: { id: 'tablero-1', nombre: 'Operación', etiquetas: [], archivado_en: null },
    listas: [{ id: 'l1', nombre: 'Por hacer', orden: 1, completa: false }],
    tarjeta: { id },
  }) as unknown as DetalleTarjeta;

const base = () => estadoInicial({ tableros: resumenes, archivadas: 3, tablero: tablero() });

describe('reductor de Tareas · lo que devuelve una acción entra al estado', () => {
  it('adopta el selector, el total del Archivo y el tablero', () => {
    const r: ResultadoAccion = { error: null, ok: true, message: 'Tarjeta creada.', tableros: resumenes, archivadas: 4, tablero: tablero('Nueva') };
    const s = reductor(base(), { tipo: 'resultado', r });
    expect(s.tableros).toBe(resumenes);
    expect(s.archivadas).toBe(4);
    expect(s.tablero?.listas[0].tarjetas[0].titulo).toBe('Nueva');
    expect(s.aviso).toEqual({ tipo: 'ok', texto: 'Tarjeta creada.' });
  });

  it('«tablero: null» (pedido y ya inexistente) cierra el tablero con su tarjeta; sin la clave lo deja como está', () => {
    const b = base();
    const abierto: EstadoTareas = { ...b, vista: 'archivo', detalle: detalle('t1') };
    const s1 = reductor(abierto, { tipo: 'resultado', r: { error: null, ok: true, message: null, tablero: null } });
    expect(s1.tablero).toBeNull();
    expect(s1.detalle).toBeNull();
    expect(s1.vista).toBe('tablero');
    // Lectura de refresco fallida: la acción siguió siendo válida y no trae la clave.
    const s2 = reductor(b, { tipo: 'resultado', r: { error: null, ok: true, message: 'Tablero archivado.' } });
    expect(s2.tablero).toBe(b.tablero);
  });

  it('un tablero válido de la respuesta se adopta SIN cerrar la tarjeta abierta (mover desde el detalle)', () => {
    const abierto: EstadoTareas = { ...base(), detalle: detalle('t1') };
    const s = reductor(abierto, { tipo: 'resultado', r: { error: null, ok: true, message: null, tablero: tablero('Cambiada') } });
    expect(s.tablero?.listas[0].tarjetas[0].titulo).toBe('Cambiada');
    expect(s.detalle).toBe(abierto.detalle);
  });

  it('un resumen parchea SOLO esa tarjeta del tablero abierto', () => {
    const b = base();
    const s = reductor(b, {
      tipo: 'resultado',
      r: {
        error: null,
        ok: true,
        message: null,
        detalle: detalle(),
        resumen: { titulo: 'Título nuevo', comentarios: 2, checklist_total: 3, checklist_hechos: 1 },
      },
      tarjetaId: 't1',
    });
    const tarjetas = s.tablero?.listas[0].tarjetas ?? [];
    expect(tarjetas[0]).toMatchObject({ id: 't1', titulo: 'Título nuevo', comentarios: 2, checklist_total: 3, checklist_hechos: 1 });
    expect(tarjetas[1].titulo).toBe('Otra');
    // Y el detalle abierto es el que trajo la acción.
    expect(s.detalle?.tarjeta.id).toBe('t1');
    // Sin el id de la tarjeta no hay a quién parchear.
    const s3 = reductor(b, { tipo: 'resultado', r: { error: null, ok: true, message: null, resumen: { titulo: 'x' } } });
    expect(s3.tablero).toBe(b.tablero);
  });

  it('el detalle y el Archivo se adoptan, y «detalle: null» cierra la tarjeta', () => {
    const abierto = reductor(base(), { tipo: 'detalle', detalle: detalle('t2') });
    expect(abierto.detalle?.tarjeta.id).toBe('t2');
    const cerrado = reductor(abierto, { tipo: 'resultado', r: { error: null, ok: true, message: 'Tarjeta eliminada.', detalle: null } });
    expect(cerrado.detalle).toBeNull();
    const archivo: ItemArchivo[] = [{ id: 't9' } as unknown as ItemArchivo];
    const conArchivo = reductor(base(), { tipo: 'resultado', r: { error: null, ok: true, message: null, archivo } });
    expect(conArchivo.archivo).toHaveLength(1);
  });

  it('un fallo se muestra en rojo y no toca nada más', () => {
    const b = base();
    const s = reductor(b, { tipo: 'resultado', r: { error: 'No tienes permiso.', ok: false, message: null } });
    expect(s.aviso).toEqual({ tipo: 'error', texto: 'No tienes permiso.' });
    expect(s.tablero).toBe(b.tablero);
    // Un resultado sin mensaje limpia el aviso anterior.
    expect(reductor(s, { tipo: 'resultado', r: { error: null, ok: true, message: null } }).aviso).toBeNull();
  });

  it('cambiar de tablero cierra la tarjeta, vuelve al tablero y suelta el filtro de etiqueta que ya no existe', () => {
    const conFiltros = reductor(base(), { tipo: 'filtros', filtros: { etiqueta: 'e1', misTareas: true, busqueda: 'camión' } });
    const abierto = reductor(conFiltros, { tipo: 'detalle', detalle: detalle() });
    const enArchivo = reductor(abierto, { tipo: 'vista', vista: 'archivo' });
    const cambiado = conTablero(enArchivo, { ...tablero(), etiquetas: [{ id: 'e2', nombre: 'Cliente', color: '#0ea5e9' }] });
    expect(cambiado.detalle).toBeNull();
    expect(cambiado.vista).toBe('tablero');
    expect(cambiado.filtros).toEqual({ etiqueta: '', misTareas: true, busqueda: 'camión', responsable: '', vencidas: false });
    // El filtro de etiqueta que sigue existiendo se conserva.
    expect(conTablero(conFiltros, tablero()).filtros.etiqueta).toBe('e1');
    expect(conTablero(base(), null).tablero).toBeNull();
  });

  it('los filtros se fusionan campo a campo', () => {
    const s = reductor(base(), { tipo: 'filtros', filtros: { vencidas: true } });
    expect(s.filtros).toMatchObject({ vencidas: true, misTareas: false, busqueda: '' });
  });
});

describe('urlTareas · la dirección reproduce lo que se ve', () => {
  it('sin nada abierto queda limpia', () => {
    expect(urlTareas('empresa-1', { ...base(), tablero: null }, null)).toBe('/empresa/empresa-1/tareas');
  });

  it('lleva tablero, tarjeta, vista y los filtros que llegan desde la campana', () => {
    const s = reductor(reductor(base(), { tipo: 'filtros', filtros: { misTareas: true, vencidas: true } }), { tipo: 'vista', vista: 'archivo' });
    expect(urlTareas('empresa-1', s, 't1')).toBe(
      '/empresa/empresa-1/tareas?tablero=tablero-1&tarjeta=t1&archivo=1&mias=1&vencidas=1',
    );
    expect(urlTareas('empresa-1', { ...base(), vista: 'config' }, null)).toBe('/empresa/empresa-1/tareas?tablero=tablero-1&config=1');
  });

  it('sin tablero no se pierde el resto', () => {
    expect(urlTareas('empresa-1', { ...base(), tablero: null, vista: 'archivo' }, null)).toBe('/empresa/empresa-1/tareas?archivo=1');
  });

  it('se arma también desde lo que lee la página (filtros incompletos, tablero solo con su id)', () => {
    expect(urlTareas('empresa-1', { tablero: { id: 'tablero-1' }, vista: 'tablero', filtros: { misTareas: true, vencidas: true } }, null)).toBe(
      '/empresa/empresa-1/tareas?tablero=tablero-1&mias=1&vencidas=1',
    );
  });

  it('el texto de red está a la vista del que lo usa', () => {
    expect(SIN_AVISO).toContain('Intenta nuevamente');
  });
});

describe('mismaDireccion · ¿el navegador está en la dirección de este arranque?', () => {
  it('la dirección de la campana (con dominio y en otro orden) es la misma que la de la pantalla', () => {
    expect(mismaDireccion('https://datatrack.example/empresa/empresa-1/tareas?tablero=tablero-1&mias=1&vencidas=1', urlTareas('empresa-1', base(), null))).toBe(false);
    expect(
      mismaDireccion(
        'https://datatrack.example/empresa/empresa-1/tareas?mias=1&vencidas=1&tablero=tablero-1',
        urlTareas('empresa-1', reductor(base(), { tipo: 'filtros', filtros: { misTareas: true, vencidas: true } }), null),
      ),
    ).toBe(true);
  });

  it('la dirección que la pantalla escribió después (abrió una tarjeta) ya no es la de la foto vieja', () => {
    // Respuesta tardía de una acción pedida sin tarjeta abierta: el navegador ya está en otra.
    expect(mismaDireccion('https://datatrack.example/empresa/empresa-1/tareas?tablero=tablero-1&tarjeta=t1', urlTareas('empresa-1', base(), null))).toBe(false);
  });

  it('sin consulta las dos direcciones son la misma, y el ancla no cuenta', () => {
    expect(mismaDireccion('https://datatrack.example/empresa/empresa-1/tareas#detalle', '/empresa/empresa-1/tareas')).toBe(true);
    expect(mismaDireccion('/empresa/empresa-1/tareas', '/empresa/otra/tareas?mias=1')).toBe(false);
  });
});
