// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { IdiomaProvider, SelectorIdioma, useIdioma } from '../src/i18n/Idioma';
import { inicial, preferencia, traducir } from '../src/i18n/idiomas';
import { formatDateHeader, formatSlotInTz } from '../src/features/reuniones/slots';
import ingles from '../src/i18n/en.json';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

function Pantalla() {
  const { tr } = useIdioma();
  return <><h1>{tr('Ajustes')}</h1><SelectorIdioma /><textarea defaultValue="Proyectos" /></>;
}

afterEach(() => {
  localStorage.clear();
  document.cookie = preferencia + '=; Max-Age=0; Path=/';
  document.documentElement.lang = 'es';
  Reflect.deleteProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT');
});

it('respeta preferencia > instalación > español en el primer renderizado', () => {
  expect(inicial('es', 'en')).toBe('es');
  expect(inicial('en', 'es')).toBe('en');
  expect(inicial('fr', 'en')).toBe('en');
  expect(inicial(undefined, 'fr')).toBe('es');
  expect(renderToString(<IdiomaProvider inicial="en"><Pantalla /></IdiomaProvider>)).toContain('Settings');
  expect(traducir('en', 'Texto nuevo')).toBe('Texto nuevo');
  expect(traducir('en', 'constructor')).toBe('constructor');
  expect(traducir('en', '{0} se guardó correctamente.', '$&.tex')).toBe('$&.tex was saved successfully.');
});

it('cambia el idioma sin remontar el editor y sincroniza eventos de otra pestaña', () => {
  Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
  const host = document.createElement('div');
  const root = createRoot(host);
  try {
    act(() => root.render(<IdiomaProvider inicial="es"><Pantalla /></IdiomaProvider>));
    const editor = host.querySelector('textarea')!;
    editor.value = 'Proyectos: borrador sin guardar';
    editor.setSelectionRange(3, 7);
    const menu = host.querySelector('select')!;
    act(() => {
      menu.value = 'en';
      menu.dispatchEvent(new Event('change', { bubbles: true }));
    });
    expect(host.querySelector('h1')?.textContent).toBe('Settings');
    expect(document.documentElement.lang).toBe('en');
    expect(document.cookie).toContain(preferencia + '=en');
    expect(localStorage.getItem(preferencia)).toBe('en');
    const cambio = (newValue: string) => act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: preferencia, newValue }));
    });
    cambio('no-valido');
    expect(menu.value).toBe('en');
    cambio('es');
    expect(menu.value).toBe('es');
    expect(host.querySelector('h1')?.textContent).toBe('Ajustes');
    expect(host.querySelector('textarea')).toBe(editor);
    expect(editor.value).toBe('Proyectos: borrador sin guardar');
    expect([editor.selectionStart, editor.selectionEnd]).toEqual([3, 7]);
  } finally { act(() => root.unmount()); }
});

it('localiza el calendario sin cambiar el instante', () => {
  expect(formatDateHeader('2026-01-05', 'en-US')).toContain('Mon');
  expect(formatDateHeader('2026-01-05', 'es-CL')).toContain('lun');
  expect(formatSlotInTz('2026-01-05T17:00:00Z', 'UTC', 'en-US')).toContain('5:00');
});

it('incluye los textos literales de la interfaz y preserva los marcadores', () => {
  const faltan = new Set<string>();
  for (const ruta of readdirSync('src', { recursive: true, encoding: 'utf8' })) {
    if (!/\.tsx?$/.test(ruta)) continue;
    const contenido = readFileSync(join('src', ruta), 'utf8');
    for (const m of contenido.matchAll(/\btr\(("(?:[^"\\]|\\.)*"|'[^'\n]*')/g)) {
      const clave = m[1].startsWith('"') ? JSON.parse(m[1]) : m[1].slice(1,-1);
      if (!Object.hasOwn(ingles, clave)) faltan.add(clave);
    }
  }
  expect([...faltan]).toEqual([]);
  for (const [es, en] of Object.entries(ingles)) {
    expect(en.trim()).not.toBe('');
    expect(en.match(/\{\d+\}/g)?.sort(), es).toEqual(es.match(/\{\d+\}/g)?.sort());
  }
});
