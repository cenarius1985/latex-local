'use client';

import { useEffect, useMemo, useState } from 'react';
import Swal from 'sweetalert2';
import Link from 'next/link';
import { MdAdd, MdOutlineDescription } from 'react-icons/md';
import { api } from '@/lib/client/api';
import { avisoError, avisoExito, confirmarAccion, pedirTexto } from '@/lib/client/avisos';
import { textoSinMiniatura, urlMiniatura } from '@/lib/client/proyectos';
import CargarProyecto from './CargarProyecto';
import MigrarProyecto from './MigrarProyecto';

import {
  FiGrid,
  FiColumns,
  FiList,
  FiTag,
  FiUserPlus,
  FiClock,
  FiShuffle,
  FiEdit2,
  FiArchive,
  FiSearch,
  FiArrowDown,
  FiArrowUp,
  FiTrash2,
  FiChevronLeft,
  FiChevronRight,
} from 'react-icons/fi';
import {
  catalogo,
  type Categoria,
  type Proyecto,
  type Ficha,
  type Vista,
  type Orden,
  type Filtros,
} from './catalogo';
import s from './Catalogo.module.css';

const vistas = [
  ['previa', 'Vista previa', FiGrid],
  ['detalles', 'Detalles', FiColumns],
  ['lista', 'Lista', FiList],
] as const;
const color = (id: string) =>
  id === 'sin'
    ? '#8993af'
    : ['#7854ea', '#00ad89', '#e89919', '#e95486', '#4083ec', '#b75be3'][parseInt(id.slice(0, 6), 16) % 6];

/* Primera página del PDF compilado, recortada arriba (donde va el título). La
   genera el motor a partir del PDF (RF-E1-45); la tarjeta solo la pide cuando
   el proyecto tiene PDF y su carpeta está disponible (RF-E1-46). */
function Miniatura({ proyecto }: { proyecto: Proyecto }) {
  const [fallo, setFallo] = useState(false);
  const direccion = urlMiniatura(proyecto);
  return (
    <div className="flex h-44 items-center justify-center overflow-hidden border-b border-gray-200 bg-gray-100 dark:border-white/10 dark:bg-white/5">
      {direccion && !fallo ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={direccion}
          alt={`Primera página de ${proyecto.nombre}`}
          loading="lazy"
          onError={() => setFallo(true)}
          className="hoja-miniatura h-full w-full object-cover object-top"
        />
      ) : (
        <span className="flex items-center gap-2 text-sm text-gray-500 dark:text-gray-400">
          <MdOutlineDescription className="h-6 w-6" aria-hidden="true" />
          {textoSinMiniatura(proyecto, fallo)}
        </span>
      )}
    </div>
  );
}

/* Lista de proyectos. «Nuevo proyecto» abre el diálogo con los tres caminos del
   PRD 24 (plantilla, cargar un proyecto existente, migrar y ordenar): la carga
   de un ZIP y la de una carpeta viven dentro de ese diálogo, no como botones
   sueltos. Cada tarjeta muestra la primera página del PDF compilado. */
export default function PaginaProyectos() {
  const [gestionar, setGestionar] = useState(false);
  const [smtp, setSmtp] = useState(false);
  const [invitar, setInvitar] = useState(false);

  async function compartir(proyecto: string) {
    const opciones: Record<string, string> = {
      codigo: 'Código de registro',
      provisional: 'Clave provisional',
    };
    if (smtp) opciones.correo = 'Enviar por correo';
    const tipo = await Swal.fire({
      title: 'Invitar al proyecto',
      text: 'Las cuentas existentes conservan su clave. Para una nueva cuenta elige cómo entregar el acceso de siete días.',
      input: 'radio',
      inputOptions: opciones,
      inputValue: 'codigo',
      showCancelButton: true,
      cancelButtonText: 'Cancelar',
      confirmButtonText: 'Continuar',
    });
    if (!tipo.isConfirmed) return;
    const modo = tipo.value;
    const res = await Swal.fire({
      title: 'Invitar al proyecto',
      input: 'email',
      inputLabel: 'Correo del colaborador',
      text: proyecto + ' · ' + opciones[modo],
      showCancelButton: true,
      cancelButtonText: 'Cancelar',
      confirmButtonText: modo === 'correo' ? 'Enviar invitación' : 'Invitar',
      showLoaderOnConfirm: true,
      preConfirm: async (correo: string) => {
        try {
          return await api<{ codigo?: string; clave?: string; enviado?: boolean; url?: string }>(
            '/api/colaboradores',
            { method: 'POST', body: JSON.stringify({ proyecto, correo, modo }) },
          );
        } catch (e) {
          Swal.showValidationMessage(e instanceof Error ? e.message : 'No se pudo invitar.');
          return false;
        }
      },
    });
    if (!res.isConfirmed || !res.value) return;
    if (res.value.enviado) return avisoExito('Invitación aceptada por el servidor de correo');
    if (res.value.clave) {
      await Swal.fire({
        title: 'Clave provisional',
        text: 'Comparte estos datos en privado. La persona debe cambiar la clave en su primer ingreso dentro de 7 días.',
        input: 'textarea',
        inputValue: [proyecto, (res.value.url || location.origin) + '/login', res.value.clave].join('\n'),
        inputAttributes: { readonly: 'true' },
        didOpen: () => Swal.getInput()?.select(),
        confirmButtonText: 'Cerrar',
      });
      return;
    }
    if (!res.value.codigo) return avisoExito('Proyecto asignado', 'Puede entrar con su cuenta habitual.');
    await Swal.fire({
      title: 'Invitación local',
      text: 'Envía estos datos por un canal privado. El código es de un solo uso, válido 7 días para el correo indicado.',
      input: 'textarea',
      inputValue: [
        proyecto,
        (res.value.url || location.origin) + '/registro',
        'Código de invitación: ' + res.value.codigo,
      ].join('\n'),
      inputAttributes: { readonly: 'true' },
      didOpen: () => Swal.getInput()?.select(),
      confirmButtonText: 'Cerrar',
    });
  }

  const [proyectos, setProyectos] = useState<Proyecto[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [dialogo, setDialogo] = useState(false);
  const [aOrdenar, setAOrdenar] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  async function cargarCategorias() {
    const { categorias: nuevas } = await api<{ categorias: Categoria[] }>('/api/categorias');
    etiquetar(nuevas);
    configurar((prev) =>
      prev.categoria && prev.categoria !== 'sin' && !nuevas.some((c) => c.id === prev.categoria)
        ? { ...prev, categoria: '', pagina: 1 }
        : prev,
    );
  }

  async function cargar() {
    setError(null);
    try {
      const respuesta = await api<{
        proyectos: Proyecto[];
        gestionar: boolean;
        smtp: boolean;
        invitar: boolean;
      }>('/api/proyectos');
      setGestionar(respuesta.gestionar);
      setInvitar(respuesta.invitar);
      setSmtp(respuesta.smtp);
      setProyectos(respuesta.proyectos);
      seleccionar([]);
      await cargarCategorias();
    } catch (error_) {
      setError(error_ instanceof Error ? error_.message : 'No se pudieron cargar los proyectos');
    } finally {
      esperar(false);
    }
  }

  useEffect(() => {
    cargar();
  }, []);

  async function archivar(nombre: string) {
    // Archivar no borra documentos: la carpeta queda en .archived/, así que el botón no va en rojo.
    const seguir = await confirmarAccion(
      `¿Archivar «${nombre}»?`,
      'La carpeta se conserva en .archived/ dentro del registro; los documentos no se borran.',
      'Archivar',
      false,
    );
    if (!seguir) return;
    setOcupado(true);
    try {
      await api('/api/proyectos/' + encodeURIComponent(nombre), { method: 'DELETE', body: '{}' });
      await cargar();
    } catch (error_) {
      avisoError('No se pudo archivar', error_ instanceof Error ? error_.message : 'Error inesperado');
    } finally {
      setOcupado(false);
    }
  }

  async function renombrar(nombre: string) {
    const nuevo = await pedirTexto(
      'Cambiar nombre del proyecto',
      `Nombre nuevo para «${nombre}». El historial y las conversaciones se conservan.`,
      nombre,
      'Renombrar',
      (valor) => {
        if (valor === nombre) return 'Ese es el nombre actual.';
        if (!/^[\p{L}\p{N}_ -]+$/u.test(valor))
          return 'Usa letras, números, espacios, guiones o guiones bajos (sin puntos ni barras).';
        return '';
      },
    );
    if (!nuevo) return;
    setOcupado(true);
    try {
      await api('/api/proyectos/' + encodeURIComponent(nombre), {
        method: 'PATCH',
        body: JSON.stringify({ nuevo }),
      });
      avisoExito('Proyecto renombrado', `«${nombre}» ahora se llama «${nuevo}».`);
      await cargar();
    } catch (error_) {
      avisoError('No se pudo renombrar', error_ instanceof Error ? error_.message : 'Error inesperado');
    } finally {
      setOcupado(false);
    }
  }

  const [categorias, etiquetar] = useState<Categoria[]>([]);
  const [seleccion, seleccionar] = useState<string[]>([]);
  const [cargando, esperar] = useState(true);
  const [vista, cambiarVista] = useState<Vista>('previa');
  const [f, configurar] = useState<Filtros>({
    texto: '',
    categoria: '',
    orden: 'nombre',
    descendente: false,
    agrupar: false,
    pagina: 1,
    cantidad: 12,
  });
  const datos = useMemo(() => catalogo(proyectos, categorias, f), [proyectos, categorias, f]);
  const disponibles = useMemo(() => new Set(proyectos.map((p) => p.nombre)), [proyectos]);
  const activa = categorias.find((c) => c.id === f.categoria);
  const seleccionables = datos.visibles.filter((p) => p.registrado !== false);
  const todos = seleccionables.length > 0 && seleccionables.every((p) => seleccion.includes(p.nombre));

  useEffect(() => {
    try {
      const preferencias = JSON.parse(localStorage.getItem('latex-vista-proyectos') || '{}');
      if (['previa', 'detalles', 'lista'].includes(preferencias.vista)) cambiarVista(preferencias.vista);
      configurar((prev) => ({
        ...prev,
        cantidad: [4, 8, 12, 24, 48].includes(preferencias.cantidad) ? preferencias.cantidad : 12,
        agrupar: preferencias.agrupar === true,
      }));
    } catch {
      /* El navegador puede tener el almacenamiento desactivado. */
    }
  }, []);

  function preferencias(v: Vista, cantidad = f.cantidad, agrupar = f.agrupar) {
    cambiarVista(v);
    configurar((prev) => ({
      ...prev,
      cantidad,
      agrupar,
      pagina: cantidad === prev.cantidad ? prev.pagina : 1,
    }));
    try {
      localStorage.setItem('latex-vista-proyectos', JSON.stringify({ vista: v, cantidad, agrupar }));
    } catch {}
  }
  function filtrar(cambio: Partial<Filtros>) {
    configurar((prev) => ({ ...prev, pagina: 1, ...cambio }));
    if ('categoria' in cambio || 'texto' in cambio) seleccionar([]);
  }
  function ordenar(orden: Orden) {
    filtrar({ orden, descendente: orden === f.orden ? !f.descendente : orden === 'pdf' });
  }
  function marcar(nombres: string[], valor: boolean) {
    seleccionar((prev) =>
      valor ? [...new Set([...prev, ...nombres])] : prev.filter((n) => !nombres.includes(n)),
    );
  }

  async function modificar(datos: object, mensaje: string) {
    setOcupado(true);
    try {
      await api('/api/categorias', { method: 'POST', body: JSON.stringify(datos) });
      await cargarCategorias();
      seleccionar([]);
      avisoExito(mensaje);
    } catch (e) {
      avisoError('Categorías', e instanceof Error ? e.message : 'No se pudo guardar.');
    } finally {
      setOcupado(false);
    }
  }
  async function nombrar(c?: Categoria, nombres: string[] = []) {
    const nombre = await pedirTexto(
      c ? 'Renombrar categoría' : 'Nueva categoría',
      nombres.length
        ? 'Se incluirán los proyectos seleccionados · ' + nombres.length
        : 'Solo tú verás esta categoría.',
      c?.nombre ?? '',
      c ? 'Renombrar' : 'Crear',
      (v) => (v.length > 60 ? 'Usa hasta 60 caracteres.' : ''),
    );
    if (nombre)
      await modificar(
        c ? { accion: 'renombrar', id: c.id, nombre } : { accion: 'crear', nombre, proyectos: nombres },
        c ? 'Categoría actualizada' : 'Categoría creada',
      );
  }
  async function eliminar(c: Categoria) {
    if (
      await confirmarAccion(
        '¿Eliminar la categoría?',
        'Los proyectos de «' + c.nombre + '» conservarán todos sus archivos y las demás categorías.',
        'Eliminar categoría',
      )
    )
      await modificar({ accion: 'eliminar', id: c.id }, 'Categoría eliminada');
  }
  async function clasificar(nombres: string[]) {
    if (!categorias.length) return nombrar(undefined, nombres);
    const opciones: Record<string, string> = { nueva: '＋ Crear una categoría' };
    for (const c of categorias) {
      const incluidos = nombres.filter((n) => c.proyectos.includes(n)).length;
      if (incluidos < nombres.length) opciones['agregar/' + c.id] = 'Agregar a ' + c.nombre;
      if (incluidos) opciones['quitar/' + c.id] = 'Quitar de ' + c.nombre;
    }
    const res = await Swal.fire({
      title: 'Organizar por categoría',
      text: nombres.length === 1 ? nombres[0] : nombres.length + ' proyectos seleccionados',
      input: 'select',
      inputOptions: opciones,
      inputPlaceholder: 'Elige una acción',
      showCancelButton: true,
      confirmButtonText: 'Continuar',
      cancelButtonText: 'Cancelar',
      confirmButtonColor: '#422afb',
      inputValidator: (v) => (v ? undefined : 'Selecciona una opción.'),
    });
    if (!res.value) return;
    if (res.value === 'nueva') return nombrar(undefined, nombres);
    const [accion, id] = String(res.value).split('/');
    await modificar(
      { accion, id, proyectos: nombres },
      accion === 'agregar' ? 'Proyectos agregados' : 'Proyectos retirados de la categoría',
    );
  }

  function casilla(p: Ficha) {
    return (
      <input
        type="checkbox"
        disabled={p.registrado === false}
        aria-label={'Seleccionar ' + p.nombre}
        checked={seleccion.includes(p.nombre)}
        onChange={(e) => marcar([p.nombre], e.target.checked)}
      />
    );
  }
  function etiquetas(p: Ficha) {
    return (
      <div className={s.linea}>
        {p.etiquetas.map((c) => (
          <button key={c.id} className={s.etiqueta} onClick={() => filtrar({ categoria: c.id })}>
            <i style={{ background: color(c.id) }} />
            {c.nombre}
          </button>
        ))}
      </div>
    );
  }
  function titulo(p: Ficha) {
    return (
      <>
        <Link className={s.nombre} href={'/proyectos/' + encodeURIComponent(p.nombre) + '/editor'}>
          {p.nombre}
        </Link>
        {!p.disponible && <small className="block text-red-500">Carpeta no disponible</small>}
      </>
    );
  }
  async function registrar(nombre: string) {
    setOcupado(true);
    try {
      await api('/api/proyectos', { method: 'POST', body: JSON.stringify({ accion: 'registrar', nombre }) });
      await cargar();
      avisoExito('Proyecto registrado', 'Ya puedes invitar al equipo, crear reuniones y asignar categorías.');
    } catch (e) {
      avisoError('Registro', e instanceof Error ? e.message : 'No se pudo registrar.');
    } finally {
      setOcupado(false);
    }
  }
  function acciones(p: Ficha) {
    const base = '/proyectos/' + encodeURIComponent(p.nombre);
    return (
      <div className={s.acciones}>
        <Link className={s.abrir} href={base + '/editor'} aria-label={'Abrir editor de ' + p.nombre}>
          Abrir
        </Link>
        {p.registrado === false ? (
          invitar &&
          p.disponible && (
            <button disabled={ocupado} onClick={() => registrar(p.nombre)}>
              Registrar para el equipo
            </button>
          )
        ) : (
          <button
            title="Organizar por categoría"
            aria-label={'Categorías de ' + p.nombre}
            disabled={ocupado}
            onClick={() => clasificar([p.nombre])}
          >
            <FiTag />
          </button>
        )}
        {invitar && p.registrado !== false && p.disponible && (
          <button
            title="Invitar a colaborar"
            aria-label={'Invitar a colaborar en ' + p.nombre}
            onClick={() => compartir(p.nombre)}
          >
            <FiUserPlus />
          </button>
        )}
        <Link title="Historial" aria-label={'Historial de ' + p.nombre} href={base + '/historial'}>
          <FiClock />
        </Link>
        {gestionar && (
          <>
            <button
              title="Ordenar archivos del proyecto"
              aria-label={'Ordenar archivos de ' + p.nombre}
              disabled={ocupado || !p.disponible}
              onClick={() => setAOrdenar(p.nombre)}
            >
              <FiShuffle />
            </button>
            <button
              title="Renombrar"
              aria-label={'Renombrar ' + p.nombre}
              disabled={ocupado}
              onClick={() => renombrar(p.nombre)}
            >
              <FiEdit2 />
            </button>
            <button
              title="Archivar"
              aria-label={'Archivar ' + p.nombre}
              disabled={ocupado}
              onClick={() => archivar(p.nombre)}
            >
              <FiArchive />
            </button>
          </>
        )}
      </div>
    );
  }
  function columna(campo: Orden, texto: string) {
    return (
      <th aria-sort={f.orden !== campo ? 'none' : f.descendente ? 'descending' : 'ascending'}>
        <button onClick={() => ordenar(campo)}>
          {texto} {f.orden === campo && (f.descendente ? '↓' : '↑')}
        </button>
      </th>
    );
  }
  function tabla(filas: Ficha[]) {
    const detalle = vista === 'detalles';
    return (
      <div className={s.tabla}>
        <table>
          <thead>
            <tr>
              <th>
                <span className="sr-only">Selección</span>
              </th>
              {columna('nombre', 'Proyecto')}
              <th>Categorías</th>
              {detalle && (
                <>
                  {columna('archivo_principal', 'Archivo principal')}
                  {columna('motor', 'Motor')}
                  {columna('pdf', 'Último PDF')}
                </>
              )}
              <th>Acciones</th>
            </tr>
          </thead>
          <tbody>
            {filas.map((p) => (
              <tr key={p.nombre} data-marcado={seleccion.includes(p.nombre)}>
                <td>{casilla(p)}</td>
                <td>
                  {titulo(p)}
                  {detalle && (
                    <small className={s.menor}>{p.enlazada ? 'Carpeta vinculada' : 'Proyecto'}</small>
                  )}
                </td>
                <td>{p.etiquetas.length ? etiquetas(p) : <span className={s.menor}>Sin categoría</span>}</td>
                {detalle && (
                  <>
                    <td>{p.archivo_principal}</td>
                    <td>{p.motor}</td>
                    <td>{p.pdf ? new Date(p.pdf * 1000).toLocaleDateString('es-CL') : 'Sin PDF'}</td>
                  </>
                )}
                <td>{acciones(p)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  return (
    <div className={s.panel}>
      <header className={s.linea}>
        <h1 className="text-3xl font-bold">Mis proyectos</h1>
        <span className={s.total}>{proyectos.length}</span>
        {gestionar && (
          <button className={s.nuevo} onClick={() => setDialogo(true)}>
            <MdAdd /> Nuevo proyecto
          </button>
        )}
      </header>
      {error && (
        <p role="alert" className="text-red-500">
          {error}
        </p>
      )}
      <div className={s.herramientas}>
        <div className={s.linea}>
          <label className={s.buscar}>
            <FiSearch />
            <input
              type="search"
              aria-label="Buscar proyectos"
              value={f.texto}
              placeholder="Buscar proyecto, archivo, motor o categoría"
              onChange={(e) => filtrar({ texto: e.target.value })}
            />
          </label>
          <select aria-label="Ordenar por" value={f.orden} onChange={(e) => ordenar(e.target.value as Orden)}>
            <option value="nombre">Nombre</option>
            <option value="pdf">Último PDF</option>
            <option value="archivo_principal">Archivo principal</option>
            <option value="motor">Motor</option>
          </select>
          <button
            className={s.borde}
            aria-label="Invertir orden"
            title="Invertir orden"
            onClick={() => ordenar(f.orden)}
          >
            {f.descendente ? <FiArrowDown /> : <FiArrowUp />}
          </button>
          <div className={s.vistas} role="group" aria-label="Vista de proyectos">
            {vistas.map(([id, texto, Icono]) => (
              <button
                key={id}
                title={texto}
                aria-label={texto}
                aria-pressed={vista === id}
                onClick={() => preferencias(id)}
              >
                <Icono />
                <span>{texto}</span>
              </button>
            ))}
          </div>
        </div>
        <div className={s.linea}>
          <button className={s.filtro} aria-pressed={!f.categoria} onClick={() => filtrar({ categoria: '' })}>
            Todos <b>{proyectos.length}</b>
          </button>
          <button
            className={s.filtro}
            aria-pressed={f.categoria === 'sin'}
            onClick={() => filtrar({ categoria: 'sin' })}
          >
            Sin categoría <b>{datos.sin}</b>
          </button>
          {categorias.map((c) => (
            <button
              key={c.id}
              className={s.filtro}
              aria-pressed={c.id === f.categoria}
              onClick={() => filtrar({ categoria: c.id })}
            >
              <i style={{ background: color(c.id) }} />
              {c.nombre} <b>{c.proyectos.filter((n) => disponibles.has(n)).length}</b>
            </button>
          ))}
          <button className={s.enlace} disabled={ocupado} onClick={() => nombrar(undefined, seleccion)}>
            <MdAdd />
            Nueva categoría
          </button>
          {activa && (
            <>
              <button
                className={s.borde}
                title="Renombrar categoría"
                aria-label="Renombrar categoría"
                disabled={ocupado}
                onClick={() => nombrar(activa)}
              >
                <FiEdit2 />
              </button>
              <button
                className={s.borde}
                title="Eliminar categoría"
                aria-label="Eliminar categoría"
                disabled={ocupado}
                onClick={() => eliminar(activa)}
              >
                <FiTrash2 />
              </button>
            </>
          )}
        </div>
      </div>
      <div className={s.linea}>
        <label className={s.linea}>
          <input
            type="checkbox"
            checked={todos}
            disabled={!seleccionables.length}
            ref={(el) => {
              if (el) el.indeterminate = !todos && seleccionables.some((p) => seleccion.includes(p.nombre));
            }}
            onChange={(e) =>
              marcar(
                seleccionables.map((p) => p.nombre),
                e.target.checked,
              )
            }
          />
          Seleccionar página
        </label>
        {seleccion.length > 0 && (
          <>
            <button className={s.enlace} disabled={ocupado} onClick={() => clasificar(seleccion)}>
              <FiTag /> Organizar ({seleccion.length})
            </button>
            <button onClick={() => seleccionar([])}>Limpiar selección</button>
          </>
        )}
        <label className={s.linea + ' ml-auto'}>
          <input
            type="checkbox"
            checked={f.agrupar && !f.categoria}
            onChange={(e) => {
              filtrar({ categoria: '' });
              preferencias(vista, f.cantidad, e.target.checked);
            }}
          />
          Agrupar por categoría
        </label>
      </div>
      {cargando ? (
        <p role="status">Cargando proyectos…</p>
      ) : !datos.total && !error ? (
        <div className={s.vacio}>
          <h2>{proyectos.length ? 'No hay proyectos con estos filtros' : 'Aún no hay proyectos'}</h2>
          {proyectos.length ? (
            <button className={s.enlace} onClick={() => filtrar({ texto: '', categoria: '' })}>
              Ver todos los proyectos
            </button>
          ) : gestionar ? (
            'Crea o importa uno desde «Nuevo proyecto».'
          ) : (
            'Aquí aparecerán los proyectos que te asignen.'
          )}
        </div>
      ) : (
        datos.grupos.map((g) => (
          <section key={g.id}>
            {g.nombre && (
              <h2 className={s.grupo}>
                <i style={{ background: color(g.id) }} />
                {g.nombre} <small>{g.filas.length}</small>
              </h2>
            )}
            {vista !== 'previa' ? (
              tabla(g.filas)
            ) : (
              <div className={s.tarjetas}>
                {g.filas.map((p) => (
                  <article key={p.nombre} data-marcado={seleccion.includes(p.nombre)}>
                    <div className={s.check}>{casilla(p)}</div>
                    <Link
                      href={'/proyectos/' + encodeURIComponent(p.nombre) + '/editor'}
                      aria-label={'Abrir ' + p.nombre}
                    >
                      <Miniatura key={p.pdf} proyecto={p} />
                    </Link>
                    <div className={s.cuerpo}>
                      <h3>{titulo(p)}</h3>
                      <p className={s.menor}>
                        {p.enlazada && 'Carpeta vinculada · '}
                        {p.archivo_principal} · {p.motor}
                      </p>
                      {etiquetas(p)}
                      {acciones(p)}
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        ))
      )}
      <nav className={s.paginador} aria-label="Paginación de proyectos">
        <span role="status">
          {datos.total ? datos.inicio + 1 : 0}–{datos.inicio + datos.visibles.length} de {datos.total}{' '}
          proyectos
        </span>
        <label>
          Por página{' '}
          <select value={f.cantidad} onChange={(e) => preferencias(vista, Number(e.target.value))}>
            {[4, 8, 12, 24, 48].map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
        <div className={s.linea}>
          <button
            className={s.borde}
            aria-label="Página anterior"
            disabled={datos.pagina === 1}
            onClick={() => filtrar({ pagina: datos.pagina - 1 })}
          >
            <FiChevronLeft />
          </button>
          {Array.from(
            { length: Math.min(5, datos.paginas) },
            (_, i) => i + Math.max(1, Math.min(datos.pagina - 2, datos.paginas - 4)),
          ).map((n) => (
            <button
              className={s.borde}
              key={n}
              aria-current={n === datos.pagina ? 'page' : undefined}
              onClick={() => filtrar({ pagina: n })}
            >
              {n}
            </button>
          ))}
          <button
            className={s.borde}
            aria-label="Página siguiente"
            disabled={datos.pagina === datos.paginas}
            onClick={() => filtrar({ pagina: datos.pagina + 1 })}
          >
            <FiChevronRight />
          </button>
        </div>
      </nav>
      <CargarProyecto abierto={dialogo} cerrar={() => setDialogo(false)} alTerminar={cargar} />
      <MigrarProyecto
        nombre={aOrdenar ?? ''}
        abierto={Boolean(aOrdenar)}
        cerrar={() => {
          setAOrdenar(null);
          cargar();
        }}
      />
    </div>
  );
}
