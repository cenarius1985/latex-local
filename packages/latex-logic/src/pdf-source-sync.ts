/* Coordenadas SyncTeX: puntos del PDF, independientes del zoom y de la densidad de píxeles.
   Port de frontend/vendor/local/pdf-source-sync.js. */

interface Viewport {
  width: number;
  height: number;
  convertToPdfPoint(x: number, y: number): [number, number];
}

type View = [number, number, number, number];

interface Rect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export function coordinates(viewport: Viewport, view: View, rect: Rect, clientX: number, clientY: number, unit = 1): { x: number; y: number } {
  const [x, y] = viewport.convertToPdfPoint(
    ((clientX - rect.left) * viewport.width) / rect.width,
    ((clientY - rect.top) * viewport.height) / rect.height
  );
  return { x: Math.max(0, (x - view[0]) * unit), y: Math.max(0, (view[3] - y) * unit) };
}

export async function sha256(bytes: ArrayBuffer | Uint8Array): Promise<string> {
  const data = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const result = await crypto.subtle.digest('SHA-256', data as unknown as ArrayBuffer);
  return Array.from(new Uint8Array(result), (b) => b.toString(16).padStart(2, '0')).join('');
}
