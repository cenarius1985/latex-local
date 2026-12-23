'use client';
import { useIdioma } from '@/i18n/Idioma';

import React, { useState } from 'react';
import { HiX } from 'react-icons/hi';
import { MdAutoFixHigh } from 'react-icons/md';

export interface Diagnostico {
  file?: string;
  line?: number;
  message: string;
  severity: 'error' | 'warning';
}

export interface ProveedorLite {
  id: string;
  nombre: string;
}

/* Barra lateral derecha del asistente editorial (PRD 00-20): pestañas
   Problemas y Redacción. La resolución de cada problema SIEMPRE pasa por la
   confirmación del usuario (vista antes/después en el editor). */
export default function PanelAsistente(props: {
  abierto: boolean;
  onCerrar: () => void;
  problemas: Diagnostico[];
  enCurso: string | null;
  proveedores: ProveedorLite[];
  proveedorId: string;
  onProveedor: (id: string) => void;
  modelo: string;
  onModelo: (m: string) => void;
  onIr: (file: string, line: number) => void;
  resolverError: (d: Diagnostico) => void;
  resolverTodos: () => void;
  continuarParrafo: () => void;
  sinAutorizado: boolean;
}) {
  const { tr } = useIdioma();
  const [pestaña, setPestaña] = useState<'problemas' | 'redaccion'>('problemas');
  if (!props.abierto) return null;
  const errores = props.problemas.filter((p) => p.severity === 'error');
  const avisos = props.problemas.filter((p) => p.severity !== 'error');

  const selectorModelo = (
    <div className="mb-3 space-y-2">
      <select
        value={props.proveedorId}
        onChange={(e) => props.onProveedor(e.target.value)}
        className="h-9 w-full rounded-lg border bg-white p-2 text-xs dark:bg-navy-800 dark:text-white"
        title={tr("Modelo árbitro/asistente")}
      >
        <option value="">{props.proveedores.length === 0 ? tr("Sin proveedores autorizados") : tr("Automático: principal → respaldo")}</option>
        {props.proveedores.map((p) => (
          <option key={p.id} value={p.id}>{p.nombre}</option>
        ))}
      </select>
      <input
        value={props.modelo}
        onChange={(e) => props.onModelo(e.target.value)}
        placeholder={tr("modelo (vacío = el predeterminado)")}
        className="h-9 w-full rounded-lg border bg-white/0 p-2 text-xs dark:bg-white/5 dark:text-white"
      />
      {props.sinAutorizado ? (
        <p className="text-xs text-amber-600">
          {tr("Ningún proveedor está autorizado para documentos. Márcalo en Ajustes › Asistente de IA para usar estas funciones.")}
        </p>
      ) : null}
    </div>
  );

  return (
    <div className="fixed right-4 top-24 bottom-10 z-40 flex w-[420px] flex-col rounded-2xl bg-white p-4 shadow-2xl shadow-shadow-500 dark:!bg-navy-700 dark:shadow-none">
      <div className="mb-3 flex items-center justify-between">
        <h4 className="text-sm font-bold text-navy-700 dark:text-white">{tr("Asistente editorial")}</h4>
        <button onClick={props.onCerrar} className="rounded-lg p-1 text-gray-400 hover:bg-gray-100 dark:hover:bg-white/10">
          <HiX className="h-4 w-4" />
        </button>
      </div>

      <div className="mb-3 flex gap-1">
        {(['problemas', 'redaccion'] as const).map((t) => (
          <button
            key={t}
            onClick={() => setPestaña(t)}
            className={`rounded-lg px-3 py-1.5 text-xs font-medium ${
              pestaña === t ? 'bg-brand-500 text-white' : 'border border-gray-300 text-navy-700 dark:border-white/20 dark:text-white'
            }`}
          >
            {t === 'problemas' ? tr("Problemas ({0})", props.problemas.length) : tr("Redacción")}
          </button>
        ))}
      </div>

      {pestaña === 'problemas' ? (
        <div className="flex min-h-0 flex-1 flex-col">
          {selectorModelo}
          {props.problemas.length === 0 ? (
            <p className="text-xs text-gray-500 dark:text-white/60">
              {tr("Sin problemas de compilación. Cuando una compilación falle, los errores aparecerán aquí uno a uno.")}
            </p>
          ) : (
            <>
              <button
                onClick={props.resolverTodos}
                disabled={arbitrando(props.enCurso) || props.sinAutorizado || props.proveedores.length === 0}
                className="mb-2 flex items-center justify-center gap-1 rounded-lg bg-brand-500 px-3 py-2 text-xs font-medium text-white disabled:opacity-50"
                title={tr("Resuelve cada problema en secuencia; cada propuesta se muestra antes de aplicar")}
              >
                <MdAutoFixHigh className="h-4 w-4" />
                {props.enCurso ? tr("Resolviendo: {0}", props.enCurso) : tr("Resolver todos con IA")}
              </button>
              <ul className="min-h-0 flex-1 space-y-2 overflow-y-auto">
                {[...errores, ...avisos].map((p, i) => (
                  <li key={i} className="rounded-xl border border-gray-200 p-2 dark:border-white/10">
                    <p className={`text-xs font-bold ${p.severity === 'error' ? 'text-red-600' : 'text-amber-600'}`}>
                      {p.severity === 'error' ? tr("⛔ Error") : tr("⚠ Aviso")}
                      {p.file ? ` · ${p.file}:${p.line ?? '?'}` : ''}
                    </p>
                    <p className="mt-0.5 text-xs text-navy-700 dark:text-white/80">{p.message}</p>
                    <div className="mt-1 flex gap-2 text-xs">
                      {p.file ? (
                        <button onClick={() => props.onIr(p.file!, p.line ?? 1)} className="text-brand-500 hover:underline">
                          {tr("Ir al error")}
                        </button>
                      ) : null}
                      <button
                        onClick={() => props.resolverError(p)}
                        disabled={arbitrando(props.enCurso) || props.sinAutorizado || props.proveedores.length === 0}
                        className="text-brand-500 hover:underline disabled:opacity-50"
                      >
                        {props.enCurso === p.message ? tr("Resolviendo…") : tr("Resolver con IA")}
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col">
          {selectorModelo}
          <p className="text-xs text-gray-600 dark:text-white/70">
            {tr("Selecciona un párrafo en el editor y usa la barra flotante para mejorar, corregir gramática, ampliar, resumir, traducir o escribir una instrucción propia. Cada propuesta se muestra antes/después y se aplica solo con tu confirmación. Sin selección, puedes continuar el párrafo desde donde esté el cursor:")}
          </p>
          <button
            onClick={props.continuarParrafo}
            disabled={props.sinAutorizado || props.proveedores.length === 0}
            className="mt-3 flex items-center justify-center gap-1 rounded-lg bg-brand-500 px-3 py-2 text-xs font-medium text-white disabled:opacity-50"
          >
            {tr("Continuar párrafo desde el cursor")}
          </button>
        </div>
      )}
    </div>
  );
}

function arbitrando(enCurso: string | null): boolean {
  return Boolean(enCurso);
}
