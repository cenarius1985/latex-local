'use client';
import { useIdioma } from '@/i18n/Idioma';

import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { api } from '@/lib/client/api';
import type { Rol } from '@/lib/auth/revision';
import styles from './Revisiones.module.css';

type Persona = { id: string; nombre: string; archivo: string; linea: number; actividad: string };
type Equipo = { role?: Rol; user?: string; online: Persona[] };
type Integrante = { id: string; correo: string; permiso: Rol };
type Comentario = { author: string; text: string; path: string; line: number; created: string };
type Item = { id: string; title: string; status: string; user: string; author: string; created: string;
  by?: string; reason?: string; comments: Comentario[] };
type Cambio = { path: string; base: string | null; official: string | null; proposed: string | null;
  patch: string; numbers: boolean; merged: string | null; conflict: boolean; binary: boolean; added: boolean; deleted: boolean };
type Diff = { version: string; changes: Cambio[] };
type Solucion = { checked?: boolean; choice: 'proposed' | 'official' | 'manual'; text?: string };
type Vista = { token: string; warnings: { message?: string; severity?: string }[] };
const animales = Array.from('🦊🐼🐯🦉🐬🐢🐨🐸🐙🐧🦋🐝🐳🦁🐰🐵🦄🐱🐶🐻');
const colores = ['#dbeafe','#ffe4c7','#dcfce7','#fce7f3','#ede9fe','#cffafe'];
const roles = { dueno: 'Oficial', miembro: 'Mi borrador', revisor: 'Borrador · Revisor', lector: 'Solo lectura' };

function llamar<T>(url: string, action: string, body = {}) {
  return api<T>(url, { method: 'POST', body: JSON.stringify({ action, ...body }) });
}

export function useEquipo(nombre: string, enabled: boolean, archivo: string, vista: string, linea: () => number) {
  const url = '/api/revisiones/' + encodeURIComponent(nombre);
  const [estado, setEstado] = useState<Equipo>({ online: [] });
  const [items, setItems] = useState<Item[]>([]);
  const actual = useRef({ archivo, vista, linea });
  actual.current = { archivo, vista, linea };
  const recargar = async () => setItems((await llamar<{ items: Item[] }>(url, 'list')).items);
  useEffect(() => {
    if (!enabled) return;
    let cancelado = false;
    let ultimo = Date.now();
    let ronda = 0;
    function actividad() { ultimo = Date.now(); }
    async function pulso() {
      const c = actual.current;
      const activity = document.hidden || Date.now() - ultimo > 90000 ? 'Inactivo' : c.vista === 'pdf' ? 'Viendo PDF' : 'En el editor';
      try {
        const res = await llamar<Equipo>(url, 'pulse', { path: c.archivo, line: c.linea(), activity });
        if (cancelado) return;
        setEstado(res);
        if (ronda++ % 3 === 0) await recargar().catch(() => {});
      } catch {
        if (!cancelado) setEstado({ online: [] });
      }
    }
    void pulso();
    const timer = setInterval(pulso, 10000);
    window.addEventListener('keydown', actividad);
    window.addEventListener('pointerdown', actividad);
    document.addEventListener('visibilitychange', pulso);
    return () => {
      cancelado = true;
      clearInterval(timer);
      window.removeEventListener('keydown', actividad);
      window.removeEventListener('pointerdown', actividad);
      document.removeEventListener('visibilitychange', pulso);
    };
    // El archivo y la posición se leen al enviar cada pulso.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, url]);
  return { ...estado, url, items, recargar };
}

export function Avatares({ personas, mini = false }: { personas: Persona[]; mini?: boolean }) {
  const { tr } = useIdioma();
  return <span className={styles.fila}>
    {personas.slice(0, mini ? 2 : 5).map(p => {
      const n = parseInt(p.id.slice(0, 7), 16);
      const info = [p.nombre, tr(p.actividad), p.archivo, p.linea ? tr("Línea") + " " + p.linea : ''].filter(Boolean).join(' · ');
      return <span key={p.id} tabIndex={0} aria-label={info} title={info} className={mini ? styles.mini : styles.avatar}
        style={{ background: colores[n % colores.length] }}>
        {animales[n % animales.length]}
        {!mini && <><i style={{ background: p.actividad === 'Inactivo' ? '#f59e0b' : '#10b981' }} />
          <span className={styles.tip}><b>{p.nombre}</b><br/>{tr(p.actividad)}<br/>{p.archivo} {p.linea ? ' · L' + p.linea : ''}</span></>}
      </span>;
    })}
    {personas.length > (mini ? 2 : 5) && <small title={personas.map(p => p.nombre).join(', ')}>+{personas.length - (mini ? 2 : 5)}</small>}
  </span>;
}

function Comparar({ cambio: c, valor, elegir, editable, imagen, sugerir }: {
  cambio: Cambio; valor?: Solucion; elegir: (v: Solucion) => void; editable: boolean; imagen: string; sugerir?: () => void;
}) {
  const { tr } = useIdioma();
  const result = valor?.choice === 'manual' ? valor.text : valor?.choice === 'official' ? c.official :
    valor?.choice === 'proposed' ? c.proposed : c.merged;
  return <section className={styles.caja}>
    <div className={styles.fila}><strong>{c.path}</strong>
      <span className={c.conflict && !valor ? styles.alerta : styles.etiqueta}>
        {c.conflict ? valor ? tr("Resuelto") : tr("Conflicto") : c.deleted ? tr("Eliminado") : c.added ? tr("Nuevo") : tr("Modificado")}
      </span>
    </div>
    {c.patch && <details open><summary>{tr("Diferencias por línea")}</summary><pre>{c.patch.split('\n').map((l,i) =>
      <span key={i} style={{ display: 'block', background: l.startsWith('+') ? '#10b98126' : l.startsWith('-') ? '#ef444427' : undefined }}>{l}</span>)}</pre></details>}
    {c.numbers && <p className={styles.alerta}>{tr("Hay cambios en cifras. Comprueba los valores antes de aprobar.")}</p>}
    {c.binary && /\.(png|webp|jpe?g)$/i.test(c.path) && editable && <div className={styles.columnas}>
      {!c.added && <img src={imagen + '&oficial=1'} alt={tr("Figura oficial")}/>}
      {!c.deleted && <img src={imagen} alt={tr("Figura propuesta")}/>}
    </div>}
    {c.binary ? <p>{tr("Archivo binario o de más de 1 MB. Selecciona la versión completa.")}</p> : <>
      <details><summary>{tr("Versión común")}</summary><pre>{c.base ?? tr("Sin archivo")}</pre></details>
      <div className={styles.columnas}>
        <div><b>{tr("Versión oficial")}</b><pre>{c.official ?? tr("Sin archivo")}</pre></div>
        <div><b>{tr("Propuesta")}</b><pre>{c.proposed ?? tr("Sin archivo")}</pre></div>
      </div>
    </>}
    {editable && <>
      <div className={styles.fila}>
        <button aria-pressed={valor?.choice === 'official'} onClick={() => elegir({ choice: 'official' })}>{tr("Usar oficial")}</button>
        <button aria-pressed={valor?.choice === 'proposed'} onClick={() => elegir({ choice: 'proposed' })}>{tr("Usar propuesta")}</button>
        {!c.binary && <button aria-pressed={valor?.choice === 'manual'} onClick={() => elegir({ choice: 'manual', text: result ?? c.official ?? c.proposed ?? '' })}>{tr("Combinar y editar")}</button>}
      </div>
      {sugerir && c.conflict && !c.binary && !c.numbers && <button onClick={sugerir}>{tr("Sugerir con IA")}</button>}
      {c.numbers && <label className={styles.fila}>
        <input style={{width: 'auto'}} type="checkbox" checked={!!valor?.checked} disabled={c.conflict && !valor}
          onChange={e => elegir({ ...(valor ?? {choice: 'manual' as const, text: c.merged ?? ''}), checked: e.target.checked })}/>
        {tr("Revisé las cifras del resultado")}
      </label>}
      {valor?.choice === 'manual' ? <textarea aria-label={'Resultado para ' + c.path} rows={10} value={valor.text}
        onChange={e => elegir({ choice: 'manual', text: e.target.value })}/> :
        !c.binary && (!c.conflict || valor) && <details><summary>{tr("Resultado de la integración")}</summary><pre>{result ?? tr("Se eliminará el archivo")}</pre></details>}
    </>}
  </section>;
}

export function Revisiones({ equipo, nombre, sucio }: { equipo: ReturnType<typeof useEquipo>; nombre: string; sucio: boolean }) {
  const { tr, locale } = useIdioma();
  const { url, role, user, online, items, recargar } = equipo;
  const [abierto, setAbierto] = useState(false);
  const [equipoLista, setEquipoLista] = useState<Integrante[]>([]);
  const [id, setId] = useState('');
  const [aviso, setAviso] = useState('');
  const [titulo, setTitulo] = useState('');
  const [comentario, setComentario] = useState('');
  const [archivo, setArchivo] = useState('');
  const [linea, setLinea] = useState('');
  const [diff, setDiff] = useState<Diff>();
  const [resolutions, setResolutions] = useState<Record<string, Solucion>>({});
  const [preview, setPreview] = useState<Vista>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const item = items.find(i => i.id === id);
  const pendiente = items.filter(i => i.status === 'pendiente').length;
  const puede = role === 'dueno' || role === 'revisor';
  const decide = puede && item?.user !== user && item?.status === 'pendiente';
  const faltan = diff?.changes.filter(c => (c.conflict && !resolutions[c.path]) || (c.numbers && !resolutions[c.path]?.checked)).length ?? 0;
  async function tarea(fn: () => Promise<void>) {
    setBusy(true); setError(''); setAviso('');
    try { await fn(); } catch (e) { setError(e instanceof Error ? e.message : tr("No se completó la acción.")); }
    finally { setBusy(false); }
  }
  async function miembros(action = 'people', data = {}) {
    setEquipoLista((await llamar<{ people: Integrante[] }>(url, action, data)).people);
  }
  function reiniciar() {
    setId(''); setDiff(undefined); setPreview(undefined); setResolutions({}); setComentario(''); setArchivo(''); setLinea(''); setError('');
  }
  function entrar() {
    reiniciar(); setAbierto(true);
    void tarea(async () => { await recargar(); if (role === 'dueno') await miembros(); });
  }
  useEffect(() => { if (abierto) dialog.current?.showModal(); }, [abierto]);
  function seleccionar(i: Item) {
    reiniciar(); setId(i.id);
    if (i.status === 'pendiente') void tarea(async () => setDiff(await llamar<Diff>(url, 'compare', { id: i.id })));
  }
  useEffect(() => {
    if (!role || abierto) return;
    const link = new URL(window.location.href);
    const target = items.find(i => i.id === link.searchParams.get('revision'));
    if (!target) return;
    link.searchParams.delete('revision');
    window.history.replaceState(window.history.state, '', link);
    setAbierto(true);
    seleccionar(target);
    if (role === 'dueno') void miembros().catch(() => setError(tr("No se pudo consultar el equipo.")));
    // Solo al llegar desde la campana.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, role, abierto]);
  function accion(action: string) {
    void tarea(async () => {
      if (action === 'preview') {
        setPreview(undefined);
        setPreview(await llamar<Vista>(url, action, { id, version: diff?.version, resolutions }));
        return;
      }
      if (action === 'approve' && !window.confirm(tr("¿Aprobar esta integración y actualizar el documento oficial?"))) return;
      if (action === 'revert' && !window.confirm(tr("¿Preparar una propuesta para revertir esta integración?"))) return;
      await llamar(url, action, { id: id || undefined, title: titulo, text: comentario,
        token: preview?.token, path: archivo, line: Number(linea) || 0 });
      window.dispatchEvent(new Event('actualizar-avisos'));
      setComentario(''); setTitulo('');
      if (action !== 'comment') reiniciar();
      setAviso(action === 'submit' ? tr("Propuesta enviada. La versión oficial sigue intacta.") :
        action === 'approve' ? tr("Integración aprobada y publicada.") :
        action === 'revert' ? tr("Reversión preparada para revisión.") : tr("Decisión o comentario registrado."));
      await recargar();
      if (action === 'approve' && role === 'dueno' && !sucio) window.location.reload();
    });
  }
  return <div className={styles.fila} onClick={e => e.stopPropagation()}>
    <Avatares personas={online} />
    <button className={styles.abrir} onClick={entrar}>
      {role ? tr(roles[role]) + ' · ' : ''}{role === 'miembro' ? tr("Enviar a revisión") : tr("Revisiones")} {pendiente || ''}
    </button>
    {abierto && createPortal(<dialog ref={dialog} className={styles.panel} aria-label={tr("Revisión editorial")}
      onCancel={e => { if (busy) e.preventDefault(); }} onClose={() => setAbierto(false)}>
      <header className={styles.fila}><strong>{tr("Revisión editorial ·")} {nombre}</strong>
        <button className={styles.cerrar} disabled={busy} onClick={() => dialog.current?.close()}>{tr("Cerrar ×")}</button>
      </header>
      <div className={styles.contenido}>
        {aviso && <p role="status" className={styles.etiqueta}>{aviso}</p>}
        {error && <p role="alert" className={styles.alerta}>{error}</p>}
        {busy && <p role="status" className={styles.etiqueta}>{tr("Procesando…")}</p>}
        <fieldset disabled={busy}>
          {!item ? <>
            <div className={styles.fila}><Avatares personas={online} /><span>{online.length} {tr("en línea")}</span></div>
            {(role === 'miembro' || role === 'revisor') && <section className={styles.caja}>
              <h3>{tr("Enviar mi borrador")}</h3>
              <p>{tr("Tu edición y tu PDF son privados. Si sigues editando después de enviar, vuelve a presentar los cambios para que puedan aprobarse.")}</p>
              <input placeholder={tr("Resumen de los cambios")} maxLength={160} value={titulo} onChange={e => setTitulo(e.target.value)}/>
              <button className={styles.primario} disabled={!titulo.trim() || sucio} onClick={() => accion('submit')}>
                {sucio ? tr("Guarda los cambios primero") : tr("Enviar a revisión")}</button>
            </section>}
            <h3>{tr("Propuestas ·")} {pendiente} {tr("pendientes")}</h3>
            {!items.length && <p>{tr("Aún no hay propuestas para revisar.")}</p>}
            {items.map(i => <button key={i.id} className={styles.item} onClick={() => seleccionar(i)}>
              <span><strong>{i.title}</strong><br/><small>{i.author} · {new Date(i.created).toLocaleString(locale)}</small></span>
              <span className={styles.etiqueta}>{i.status}</span>
            </button>)}
            {role === 'dueno' && <details className={styles.caja}><summary>{tr("Permisos del equipo")}</summary>
              {equipoLista.map(p => <label key={p.id} className={styles.fila}>{p.correo}
                <select value={p.permiso} onChange={e => {
                  const permission = e.target.value;
                  void tarea(() => miembros('role', { id: p.id, permission }));
                }}><option value="miembro">{tr("Colaborador")}</option><option value="revisor">{tr("Revisor")}</option><option value="lector">{tr("Lector")}</option></select>
              </label>)}
              {!equipoLista.length && <p>{tr("Invita colaboradores desde Mis proyectos.")}</p>}
            </details>}
          </> : <>
            <button onClick={reiniciar}>{tr("← Todas las propuestas")}</button>
            <h3>{item.title}</h3>
            <p>{item.author} · {item.status} {item.by && ' · ' + item.by}</p>
            {item.reason && <p>{item.reason}</p>}
            {item.status === 'aprobada' && role === 'dueno' && <button onClick={() => accion('revert')}>{tr("Preparar reversión")}</button>}
            {diff && <p>{diff.changes.length} {tr("archivos diferentes ·")} {faltan} {tr("pendientes de resolver o verificar")}</p>}
            {diff?.changes.map(c => <Comparar key={c.path} cambio={c} valor={resolutions[c.path]} editable={decide}
              imagen={url + '?id=' + id + '&image=' + encodeURIComponent(c.path)}
              sugerir={role !== 'dueno' ? undefined : () => {
                if (!window.confirm(tr("¿Enviar las tres versiones de este archivo al proveedor de IA autorizado para documentos? Revisa la sugerencia antes de compilar."))) return;
                void tarea(async () => {
                  const res = await llamar<{ text: string }>(url, 'suggest', { id, path: c.path });
                  setPreview(undefined);
                  setResolutions(prev => ({ ...prev, [c.path]: { choice: 'manual', text: res.text } }));
                });
              }}
              elegir={v => { setPreview(undefined); setResolutions(prev => ({ ...prev, [c.path]: v })); }}/>)}
            {decide && diff && <>
              <button className={styles.primario} disabled={!!faltan || !diff.changes.length || sucio} onClick={() => accion('preview')}>{tr("Compilar integración")}</button>
              {sucio && <p>{tr("Guarda el documento antes de revisar.")}</p>}
              {preview && <>
                <p>{tr("Compilación correcta ·")} {preview.warnings.length} {tr("avisos mostrados")}</p>
                {preview.warnings.map((w, i) => <p key={i}>{w.message}</p>)}
                <div className={styles.columnas}>
                  <div><b>{tr("PDF oficial")}</b><iframe title={tr("PDF oficial")} src={url + '?id=' + id + '&oficial=1'} /></div>
                  <div><b>{tr("PDF de la integración")}</b><iframe title={tr("PDF de la integración")} src={url + '?id=' + id + '&v=' + preview.token} /></div>
                </div>
                <button disabled={sucio} className={styles.primario} onClick={() => accion('approve')}>{tr("Aprobar y fusionar")}</button>
              </>}
            </>}
            <h3>{tr("Comentarios")}</h3>
            {item.comments.map((c, i) => <div className={styles.caja} key={i}>
              <b>{c.author}</b> · {new Date(c.created).toLocaleString(locale)} {c.path} {c.line ? 'L' + c.line : ''}
              <p>{c.text}</p>
            </div>)}
            <div className={styles.fila}>
              <select value={archivo} onChange={e => setArchivo(e.target.value)}><option value="">{tr("Comentario general")}</option>
                {diff?.changes.map(c => <option key={c.path}>{c.path}</option>)}</select>
              {archivo && <input type="number" min={1} placeholder={tr("Línea")} value={linea} onChange={e => setLinea(e.target.value)}/>}
            </div>
            <textarea placeholder={tr("Escribe un comentario o el motivo de tu decisión")} maxLength={3000} value={comentario} onChange={e => setComentario(e.target.value)} />
            <div className={styles.fila}>
              <button disabled={!comentario.trim()} onClick={() => accion('comment')}>{tr("Comentar")}</button>
              {decide && <><button disabled={!comentario.trim()} onClick={() => accion('return')}>{tr("Pedir correcciones")}</button>
                <button disabled={!comentario.trim()} onClick={() => accion('reject')}>{tr("Rechazar")}</button></>}
            </div>
          </>}
        </fieldset>
      </div>
    </dialog>, document.body)}
  </div>;
}
