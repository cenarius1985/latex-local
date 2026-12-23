// @vitest-environment jsdom
import { expect, test } from 'vitest';
import purify from 'dompurify';
import { imagenEnCursor, nombreDisponible, resolverImagen, textoImagen, validarImagen } from '../src/features/markdown/imagenes';
import { vistaPrevia } from '../src/features/markdown/vistaPrevia';

test('inserta rutas relativas portables y permite editar tamaño y alineación', () => {
  const f = { archivo:'imagenes/eco (T2) #2.png', alt:'Mapa [2]', ancho:52, posicion:'derecha' as const };
  const md = textoImagen('actas/dia/nota.md', f);
  expect(md).toContain('../../imagenes/eco%20%28T2%29%20%232.png');
  expect(imagenEnCursor('actas/dia/nota.md',md,5)).toMatchObject(f);
  expect(resolverImagen('imagenes/nota.md','foto.png')).toBe('imagenes/foto.png');
});

test('el contenido externo, las rutas ocultas y los escapes no son imágenes de proyecto', () => {
  for (const src of ['https://otro.example/f.png','//otro.example/f.png','/foto.png','../foto.png',
    'data:image/png,xx','javascript:foto.png','a%5Cb.jpg','%2e%2e/f.png','.latex-local/f.jpg','f.tex','%xx.png'])
    expect(resolverImagen('doc.md',src)).toBeNull();
});

test('no reemplaza una imagen existente y valida archivos', () => {
  expect(nombreDisponible('Mi foto.PNG',['imagenes/Mi-foto.png'])).toBe('imagenes/Mi-foto-2.png');
  expect(validarImagen(new File(['x'],'x.html',{type:'text/html'}))).not.toBe('');
  expect(validarImagen(new File(['x'],'x.png',{type:'image/png'}))).toBe('');
});

test('solo se renderizan imágenes con la URL protegida del proyecto', () => {
  const html = vistaPrevia('<h1>Texto</h1><img src="../img/figura%201.png" title="65% · derecha" alt="Figura" onerror="error()"><img src="https://externo.example/f.png"><input src="https://externo.example/x"><script>x()</script>', 'Mi paper','notas/a.md',purify);
  const root = document.createElement('div');
  root.innerHTML = html;
  expect(root.querySelector('h1')?.textContent).toBe('Texto');
  expect(root.querySelectorAll('img')).toHaveLength(1);
  const img = root.querySelector('img')!;
  expect(img.getAttribute('src')).toBe('/api/motor/projects/Mi%20paper/raw/img/figura%201.png');
  expect(img.style.width).toBe('65%');
  expect(img.className).toBe('imagen-derecha');
  expect(html).not.toMatch(/externo.example|onerror|script/);
});
