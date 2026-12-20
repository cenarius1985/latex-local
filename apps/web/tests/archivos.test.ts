import { describe, expect, it } from 'vitest';
import {
  abiertosARecargar,
  aplanarResultados,
  armarArbol,
  archivoInicial,
  contiene,
  extensionAdmitida,
  filtrarArbol,
  MAX_ARCHIVOS_POR_SUBIDA,
  normalizar,
  planificarSubida,
  consultaUtil,
  resaltar,
  resumenDeSubida,
  rutaRelativa,
  textoDeMenciones,
  trasladarAbiertas,
  validarRutaProyecto,
  type Entrada,
  type Nodo,
} from '../src/lib/client/archivos';

/* Pruebas de las funciones puras del árbol de archivos (PRD 00-22). */

/* Lo que la subida usa de un File: su nombre y su tamaño. */
const archivo = (nombre: string, extra: Record<string, unknown> = {}) => ({ name: nombre, size: 1, ...extra }) as unknown as File;

const elegir = (nombre: string, relativa?: string, peso = 1) => ({
  archivo: archivo(nombre, { size: peso }),
  relativa: relativa ?? nombre,
});

const rutas = (nodos: Array<{ ruta: string }>) => nodos.map((n) => n.ruta);

const plano = (nodos: Nodo[]): string[] =>
  nodos.flatMap((n) => [`${n.carpeta ? '+' : ''}${n.path}`, ...(n.carpeta ? plano(n.hijos) : [])]);

describe('armarArbol (CP-E1-18 y CP-E1-19: carpetas visibles, también las vacías)', () => {
  it('CP-E1-18 muestra las carpetas de un proyecto nuevo, vacías, con los archivos después', () => {
    const planos: Entrada[] = [
      { name: 'main.tex', path: 'main.tex', size: 10, type: 'file' },
      { name: 'capitulos', path: 'capitulos', size: 0, type: 'dir' },
      { name: 'imagenes', path: 'imagenes', size: 0, type: 'dir' },
    ];
    expect(plano(armarArbol(planos))).toEqual(['+capitulos', '+imagenes', 'main.tex']);
  });

  it('CP-E1-19 una carpeta listada y la que se deduce de una ruta son el mismo nodo', () => {
    const planos: Entrada[] = [
      { name: 'f.png', path: 'imagenes/figuras/f.png', size: 3, type: 'file' },
      { name: 'main.tex', path: 'main.tex', size: 10, type: 'file' },
      { name: 'imagenes', path: 'imagenes', size: 0, type: 'dir' },
      { name: 'teoria.tex', path: 'capitulos/teoria.tex', size: 5, type: 'file' },
    ];
    expect(plano(armarArbol(planos))).toEqual([
      '+capitulos',
      'capitulos/teoria.tex',
      '+imagenes',
      '+imagenes/figuras',
      'imagenes/figuras/f.png',
      'main.tex',
    ]);
  });

  it('CP-E1-19 el listado plano sin tipo sigue funcionando y ordena por nombre con números naturales', () => {
    const planos: Entrada[] = [
      { name: 'capitulo10.tex', path: 'capitulo10.tex', size: 1 },
      { name: 'capitulo2.tex', path: 'capitulo2.tex', size: 1 },
      { name: 'b.bib', path: 'b.bib', size: 1 },
    ];
    const arbol = armarArbol(planos);
    expect(arbol.every((n) => !n.carpeta)).toBe(true);
    expect(arbol.map((n) => n.name)).toEqual(['b.bib', 'capitulo2.tex', 'capitulo10.tex']);
  });
});

/* La forma de un proyecto real (PRD 00-23): en la raíz la clase, el estilo y las carpetas
   compartidas; el principal y sus capítulos en una subcarpeta. */
const real: Entrada[] = [
  { name: 'estilo.bst', path: 'estilo.bst', size: 1, type: 'file' },
  { name: 'clase.cls', path: 'clase.cls', size: 1, type: 'file' },
  { name: 'Figuras', path: 'Figuras', size: 0, type: 'dir' },
  { name: 'en', path: 'en', size: 0, type: 'dir' },
  { name: 'main.tex', path: 'en/main.tex', size: 1, type: 'file' },
];

describe('al entrar al editor se abre el archivo principal (CP-E1-42)', () => {
  it('CP-E1-42 con el principal en una subcarpeta se abre él, no el primer archivo por nombre', () => {
    expect(archivoInicial(real, 'en/main.tex')).toBe('en/main.tex');
  });

  it('CP-E1-42 sin principal cargado, o si ya no está en el proyecto, se abre el primer archivo: nunca una carpeta', () => {
    expect(archivoInicial(real)).toBe('estilo.bst');
    expect(archivoInicial(real, 'main.tex')).toBe('estilo.bst');
  });

  it('CP-E1-42 sin archivos no se abre nada', () => {
    expect(archivoInicial([{ name: 'en', path: 'en', size: 0, type: 'dir' }], 'en/main.tex')).toBeUndefined();
    expect(archivoInicial([], 'main.tex')).toBeUndefined();
  });
});

describe('planificarSubida (CP-E1-21 a CP-E1-23)', () => {
  it('CP-E1-21 conserva la estructura de la carpeta dentro del destino elegido', () => {
    const plan = planificarSubida(
      [elegir('marco.tex', 'tesis/capitulos/marco.tex'), elegir('d.png', 'tesis/figuras/d.png'), elegir('suelto.tex')],
      'capitulos',
      new Set()
    );
    expect(rutas(plan.nuevos)).toEqual(['capitulos/tesis/capitulos/marco.tex', 'capitulos/tesis/figuras/d.png', 'capitulos/suelto.tex']);
    expect(plan.existentes).toEqual([]);
    expect(plan.rechazados).toEqual([]);
    expect(plan.excede).toBe(false);
  });

  it('CP-E1-22 separa lo que ya existe para preguntarlo una sola vez, sin perder ningún archivo', () => {
    const plan = planificarSubida(
      [elegir('a.tex', 'cap/a.tex'), elegir('b.tex', 'cap/b.tex'), elegir('c.png', 'cap/c.png')],
      '',
      new Set(['cap/b.tex', 'cap/c.png'])
    );
    expect(rutas(plan.nuevos)).toEqual(['cap/a.tex']);
    expect(rutas(plan.existentes)).toEqual(['cap/b.tex', 'cap/c.png']);
    expect(plan.nuevos.length + plan.existentes.length + plan.rechazados.length).toBe(3);
  });

  it('CP-E1-21 el destino acepta barras invertidas y una barra final', () => {
    const plan = planificarSubida([elegir('a.tex')], 'capitulos\\teoria\\', new Set());
    expect(rutas(plan.nuevos)).toEqual(['capitulos/teoria/a.tex']);
  });

  it('CP-E1-23 rechaza con su motivo lo que no se sube: formato, peso, ocultos y rutas que se escapan', () => {
    const plan = planificarSubida(
      [
        elegir('programa.exe'),
        elegir('pagina.html'),
        elegir('grande.png', 'figuras/grande.png', 50 * 1024 * 1024 + 1),
        elegir('config', '.git/config'),
        elegir('nota.tex', '..\\fuera\\nota.tex'),
        elegir('a.tex', 'cap/a.tex'),
        elegir('a.tex', 'cap\\a.tex'),
      ],
      '',
      new Set()
    );
    expect(rutas(plan.nuevos)).toEqual(['cap/a.tex']);
    expect(plan.rechazados).toEqual([
      { nombre: 'programa.exe', motivo: 'formato no admitido' },
      { nombre: 'pagina.html', motivo: 'formato no admitido' },
      { nombre: 'figuras/grande.png', motivo: 'pesa más de 50 MB' },
      { nombre: '.git/config', motivo: 'oculto' },
      { nombre: '..\\fuera\\nota.tex', motivo: 'sale de la carpeta elegida' },
      { nombre: 'cap\\a.tex', motivo: 'repetido en esta subida' },
    ]);
  });

  it('CP-E1-23 hasta 50 MB se admite y desde 50 MB y un byte no', () => {
    const justo = planificarSubida([elegir('j.png', 'j.png', 50 * 1024 * 1024)], '', new Set());
    expect(justo.rechazados).toEqual([]);
    expect(extensionAdmitida('FIGURA.PNG')).toBe(true);
    expect(extensionAdmitida('capitulo.tex')).toBe(true);
    expect(extensionAdmitida('sinextension')).toBe(false);
    expect(extensionAdmitida('foto.jpeg.backup')).toBe(false);
  });

  it('CP-E1-21 más de 500 archivos válidos se avisa en vez de cortar en silencio', () => {
    const muchos = (n: number) => Array.from({ length: n }, (_, i) => elegir(`c${i}.tex`));
    expect(planificarSubida(muchos(MAX_ARCHIVOS_POR_SUBIDA), '', new Set()).excede).toBe(false);
    const plan = planificarSubida(muchos(MAX_ARCHIVOS_POR_SUBIDA + 1), '', new Set());
    expect(plan.excede).toBe(true);
    expect(plan.nuevos).toHaveLength(MAX_ARCHIVOS_POR_SUBIDA + 1);
  });

  it('CP-E1-19 una ruta escrita a mano se valida antes de pedirla al motor', () => {
    expect(validarRutaProyecto('capitulos/teoria')).toBe('');
    expect(validarRutaProyecto('capitulos\\teoria\\')).toBe('');
    expect(validarRutaProyecto('capitulos//')).toBe('');
    for (const mala of ['/absoluta', '..\\fuera', 'capitulos/../x', '.latex-local/x', '.oculta', '   ']) {
      expect(validarRutaProyecto(mala), mala).not.toBe('');
    }
  });

  it('CP-E1-21 al elegir una carpeta la ruta relativa es la del navegador; suelta, el nombre', () => {
    const suelto = archivo('a.tex');
    expect(rutaRelativa(suelto)).toBe('a.tex');
    const enCarpeta = archivo('b.tex', { webkitRelativePath: 'tesis/capitulos/b.tex' });
    expect(rutaRelativa(enCarpeta)).toBe('tesis/capitulos/b.tex');
  });
});

describe('reemplazar por una subida lo que está abierto (CP-E1-22)', () => {
  it('CP-E1-22 se recargan los abiertos sin cambios propios y se conservan los que tienen borrador', () => {
    const abiertos = { 'main.tex': { sucio: false }, 'capitulos/marco.tex': { sucio: true }, 'figuras/dibujo.png': { sucio: false } };
    expect(abiertosARecargar(abiertos, ['main.tex', 'capitulos/marco.tex', 'nuevo.tex', 'figuras/dibujo.png'])).toEqual(['main.tex', 'figuras/dibujo.png']);
  });

  it('CP-E1-22 sin archivos abiertos, o sin reemplazos, no hay nada que recargar', () => {
    expect(abiertosARecargar({}, ['main.tex'])).toEqual([]);
    expect(abiertosARecargar({ 'main.tex': { sucio: false } }, [])).toEqual([]);
  });
});

describe('búsqueda y filtro (CP-E1-31)', () => {
  it('CP-E1-31 normalizar quita mayúsculas y acentos y deshace las ligaduras', () => {
    expect(normalizar('Configuración DEL Sistema')).toBe('configuracion del sistema');
    expect(normalizar('Ñandú')).toBe('nandu');
    expect(normalizar('ﬁgura')).toBe('figura');
  });

  it('CP-E1-31 contiene exige todas las palabras y no distingue acentos; una letra no cuenta', () => {
    expect(contiene('El Ñandú corre', 'NANDU corre')).toBe(true);
    expect(contiene('El Ñandú corre', 'nandu vuela')).toBe(false);
    expect(consultaUtil('a')).toBe(false);
    expect(consultaUtil(' ')).toBe(false);
    expect(consultaUtil('ñ o')).toBe(true);
  });

  it('CP-E1-31 resaltar marca solo lo buscado y devuelve el texto original intacto', () => {
    expect(resaltar('Configuración del sistema', 'CONFIGURACION')).toEqual([
      { texto: 'Configuración', marca: true },
      { texto: ' del sistema', marca: false },
    ]);
    expect(resaltar('capitulos/teoria.tex', 'TEORIA')).toEqual([
      { texto: 'capitulos/', marca: false },
      { texto: 'teoria', marca: true },
      { texto: '.tex', marca: false },
    ]);
    expect(resaltar('a b', 'b a')).toEqual([
      { texto: 'a', marca: true },
      { texto: ' ', marca: false },
      { texto: 'b', marca: true },
    ]);
    expect(resaltar('sin coincidencia', 'zzz')).toEqual([{ texto: 'sin coincidencia', marca: false }]);
  });

  it('CP-E1-31 resaltar no parte una ligadura ni un emoji', () => {
    expect(resaltar('la ﬁgura 😀', 'figura')).toEqual([
      { texto: 'la ', marca: false },
      { texto: 'ﬁgura', marca: true },
      { texto: ' 😀', marca: false },
    ]);
    expect(resaltar('😀.ab', 'b')).toEqual([
      { texto: '😀.a', marca: false },
      { texto: 'b', marca: true },
    ]);
  });

  it('CP-E1-31 filtrarArbol deja lo que coincide y las carpetas que lo contienen; una letra no filtra', () => {
    const arbol = armarArbol([
      { name: 'main.tex', path: 'main.tex', size: 1, type: 'file' },
      { name: 'marco.tex', path: 'capitulos/teoria/marco.tex', size: 1, type: 'file' },
      { name: 'marco.png', path: 'imagenes/marco.png', size: 1, type: 'file' },
      { name: 'imagenes', path: 'imagenes', size: 0, type: 'dir' },
    ]);
    expect(filtrarArbol(arbol, 'm')).toBeNull();
    const visible = filtrarArbol(arbol, 'MARCO')!;
    expect(visible.map((n) => n.nodo.path)).toEqual(['capitulos', 'imagenes']);
    expect(visible[1].propio).toBe(false);
    expect(visible[1].hijos.map((n) => [n.nodo.path, n.propio])).toEqual([['imagenes/marco.png', true]]);
    expect(visible[0].hijos[0].hijos.map((n) => n.nodo.path)).toEqual(['capitulos/teoria/marco.tex']);
    expect(filtrarArbol(arbol, 'zzzz')).toEqual([]);
  });

  it('CP-E1-31 una carpeta que coincide por su nombre se muestra entera', () => {
    const arbol = armarArbol([
      { name: 'a.tex', path: 'capitulos/a.tex', size: 1, type: 'file' },
      { name: 'b.tex', path: 'capitulos/b.tex', size: 1, type: 'file' },
      { name: 'main.tex', path: 'main.tex', size: 1, type: 'file' },
    ]);
    const visible = filtrarArbol(arbol, 'capitulos')!;
    expect(visible).toHaveLength(1);
    expect(visible[0].propio).toBe(true);
    expect(visible[0].hijos.map((n) => [n.nodo.path, n.propio])).toEqual([
      ['capitulos/a.tex', false],
      ['capitulos/b.tex', false],
    ]);
  });
});

describe('al mover una carpeta, lo que había abierto dentro sigue abierto (CP-E1-24)', () => {
  it('CP-E1-24 las carpetas abiertas dentro de la movida pasan a la ruta nueva y las demás no cambian', () => {
    const abiertas = trasladarAbiertas(
      ['capitulos', 'capitulos/teoria', 'capitulos/teoria/paquete', 'capitulos/teoria/paquete/capitulos', 'imagenes'],
      'capitulos/teoria',
      'capitulos/paquete'
    );
    expect([...abiertas].sort()).toEqual([
      'capitulos',
      'capitulos/paquete',
      'capitulos/paquete/paquete',
      'capitulos/paquete/paquete/capitulos',
      'imagenes',
    ]);
    // Un nombre que solo empieza igual no cuenta como contenido de la carpeta.
    expect([...trasladarAbiertas(['capitulos/teoria2'], 'capitulos/teoria', 'x')]).toEqual(['capitulos/teoria2']);
  });
});

describe('mensajes de las operaciones del árbol (CP-E1-21 a CP-E1-24 y CP-E1-31)', () => {
  it('CP-E1-21 y CP-E1-23 el resumen de la subida explica lo subido y todo lo que no', () => {
    expect(resumenDeSubida('imagenes', 12, 0, [])).toBe('12 archivos subidos a imagenes.');
    expect(resumenDeSubida('', 1, 0, [])).toBe('1 archivo subido a la raíz del proyecto.');
    expect(
      resumenDeSubida('capitulos', 3, 2, [
        { nombre: 'a.exe', motivo: 'formato no admitido' },
        { nombre: '.git/config', motivo: 'oculto' },
      ])
    ).toBe('3 archivos subidos a capitulos. 2 ya existían y no se reemplazaron. 2 no se subieron: formato no admitido (a.exe); oculto (.git/config).');
    expect(resumenDeSubida('', 0, 0, [{ nombre: 'a.png', motivo: 'pesa más de 50 MB' }])).toBe(
      '0 archivos subidos a la raíz del proyecto. 1 no se subió: pesa más de 50 MB (a.png).'
    );
  });

  it('CP-E1-23 con muchos rechazados del mismo motivo se citan tres y se indica que hay más', () => {
    const texto = resumenDeSubida('', 0, 0, ['a', 'b', 'c', 'd'].map((n) => ({ nombre: n + '.exe', motivo: 'formato no admitido' })));
    expect(texto).toBe('0 archivos subidos a la raíz del proyecto. 4 no se subieron: formato no admitido (a.exe, b.exe, c.exe, …).');
  });

  it('CP-E1-24 el aviso de menciones dice dónde se nombra el nombre anterior y que nada se reescribe', () => {
    expect(textoDeMenciones([], 'marco')).toBe('');
    const texto = textoDeMenciones(
      [
        { path: 'apuntes.md', line: 1, text: '' },
        { path: 'main.tex', line: 12, text: '' },
        { path: 'main.tex', line: 12, text: '' },
      ],
      'marco'
    );
    expect(texto).toBe(
      '3 líneas siguen nombrando «marco»: apuntes.md:1, main.tex:12. No se reescribe ningún archivo: revisa esas rutas (\\input, \\include, \\includegraphics) a mano.'
    );
  });

  it('CP-E1-24 más de seis sitios se resumen con el total', () => {
    const menciones = Array.from({ length: 8 }, (_, i) => ({ path: `c${i}.tex`, line: 1, text: '' }));
    expect(textoDeMenciones(menciones, 'x')).toMatch(/^8 líneas siguen nombrando «x»: c0.tex:1, c1.tex:1, c2.tex:1, c3.tex:1, c4.tex:1, c5.tex:1, … \(8 en total\)\. /);
  });

  it('CP-E1-31 los resultados se aplanan para teclado y clic: nombres primero y líneas después', () => {
    const plano = aplanarResultados({
      names: [{ path: 'imagenes/diagrama.png', size: 1 }],
      lines: [
        { path: 'capitulos/teoria.tex', line: 1, text: 'a' },
        { path: 'capitulos/teoria.tex', line: 4, text: 'b' },
      ],
      truncated: false,
      files: 3,
    });
    expect(plano).toEqual([
      { tipo: 'nombre', ruta: 'imagenes/diagrama.png' },
      { tipo: 'linea', ruta: 'capitulos/teoria.tex', linea: 1, texto: 'a' },
      { tipo: 'linea', ruta: 'capitulos/teoria.tex', linea: 4, texto: 'b' },
    ]);
  });
});
