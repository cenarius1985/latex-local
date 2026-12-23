import { conIdioma } from '@/i18n/respuestas';
import { NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { csrfValido, exigirSesion } from '@/lib/auth/session';
import { cifrar, descifrar } from '@/lib/crypto';
import { consumir, listarModelos, proveedorPorId, sembrarProveedores, type ProveedorIa } from '@/lib/ia';
import { ErrorProveedor, enmascararClave, validarUrlProveedor, type RolProveedorIa, type TipoProveedorIa } from '@/lib/ia-reglas';
import { errorEngine } from '@/lib/engine';

/* Proveedores del asistente (Ajustes › Asistente de IA). Al navegador solo
   llegan la URL, el modelo y "…últimos4" de la llave: nunca la llave entera.
   Leer exige sesión; guardar, asignar roles, probar, consultar el catálogo
   y eliminar queda para el dueño de la instalación. */
const TIPOS: TipoProveedorIa[] = ['anthropic', 'openai', 'openai_compatible', 'google'];
const ROLES: RolProveedorIa[] = ['ninguno', 'principal', 'respaldo'];

interface FilaProveedor {
  id: string;
  nombre: string;
  tipo: TipoProveedorIa;
  url_base: string;
  es_local: boolean;
  credencial_cifrado: string | null;
  modelo_predeterminado: string;
  limite_mensual_usd: string | null;
  autorizado_para_documentos: boolean;
  rol: RolProveedorIa;
  estado: 'sin_probar' | 'ok' | 'error';
  ultimo_error: string | null;
  ultima_prueba_en: Date | null;
  preset_clave: string | null;
}

function esUuid(valor: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(valor);
}

function malDetalle(detalle: string, estado = 400): NextResponse {
  return NextResponse.json({ detail: detalle }, { status: estado });
}

/* Solo los últimos cuatro caracteres de la llave; el resto no sale del servidor. */
function claveParaVista(f: Pick<FilaProveedor, 'id' | 'credencial_cifrado'>): string | null {
  if (!f.credencial_cifrado) return null;
  try {
    return enmascararClave(
      descifrar(String(f.credencial_cifrado), { tabla: 'proveedores_ia', columna: 'credencial_cifrado', id: String(f.id) })
    );
  } catch {
    return null;
  }
}

/* Guarda la llave cifrada; el texto nunca se registra ni se devuelve. */
async function guardarLlave(id: string, clave: string): Promise<void> {
  await db`
    UPDATE proveedores_ia SET credencial_cifrado = ${cifrar(clave, {
      tabla: 'proveedores_ia',
      columna: 'credencial_cifrado',
      id,
    })}
    WHERE id = ${id}::uuid
  `;
}

/** undefined = valor no válido; null = sin tope. */
function limiteDe(valor: unknown): number | null | undefined {
  if (valor === '' || valor === null || valor === undefined) return null;
  const numero = Number(valor);
  return Number.isFinite(numero) && numero >= 0 ? numero : undefined;
}

async function anotarVerificacion(id: string, estado: 'ok' | 'error', detalle: string | null): Promise<void> {
  await db`
    UPDATE proveedores_ia
    SET estado = ${estado}, ultimo_error = ${detalle}, ultima_prueba_en = now()
    WHERE id = ${id}::uuid
  `;
}

/* Verificación sin gastar tokens: lee el catálogo con la llave guardada y
   anota el resultado en el proveedor. Sin llave en un proveedor de nube no hay
   nada que verificar. */
async function verificar(proveedor: ProveedorIa) {
  if (!proveedor.es_local && !proveedor.credencial_cifrado) {
    return { estado: 'sin_probar' as const, detail: null };
  }
  try {
    const modelos = await listarModelos(proveedor);
    await anotarVerificacion(proveedor.id, 'ok', null);
    return { estado: 'ok' as const, detail: null, modelos: modelos.length };
  } catch (error) {
    const detail = error instanceof Error ? error.message : 'No se pudo conectar.';
    await anotarVerificacion(proveedor.id, 'error', detail);
    return { estado: 'error' as const, detail };
  }
}

async function getRoute(_request: Request) {
  try {
    const sesion = await exigirSesion();
    await sembrarProveedores();
    const filas = await db<FilaProveedor[]>`
      SELECT id, nombre, tipo, url_base, es_local, credencial_cifrado, modelo_predeterminado,
             limite_mensual_usd, autorizado_para_documentos, rol, estado, ultimo_error,
             ultima_prueba_en, preset_clave
      FROM proveedores_ia
      ORDER BY CASE rol WHEN 'principal' THEN 0 WHEN 'respaldo' THEN 1 ELSE 2 END, creado_en
    `;
    return NextResponse.json({
      es_dueno: sesion.rol_instalacion === 'dueno',
      proveedores: filas.map((f) => ({
        id: String(f.id),
        nombre: f.nombre,
        tipo: f.tipo,
        url_base: f.url_base,
        es_local: f.es_local,
        modelo_predeterminado: f.modelo_predeterminado,
        limite_mensual_usd: f.limite_mensual_usd ? Number(f.limite_mensual_usd) : null,
        autorizado_para_documentos: f.autorizado_para_documentos,
        rol: f.rol,
        estado: f.estado,
        ultimo_error: f.ultimo_error,
        ultima_prueba_en: f.ultima_prueba_en ? new Date(f.ultima_prueba_en).toISOString() : null,
        es_preset: Boolean(f.preset_clave),
        configurado: Boolean(f.credencial_cifrado) || f.es_local,
        clave_ultimos: claveParaVista(f),
      })),
    });
  } catch (error) {
    return errorEngine(error);
  }
}

async function postRoute(request: Request) {
  if (!(await csrfValido(request))) {
    return NextResponse.json({ detail: 'Solicitud no autorizada' }, { status: 403 });
  }
  try {
    const sesion = await exigirSesion();
    if (sesion.rol_instalacion !== 'dueno') {
      return malDetalle('Solo el dueño de la instalación puede cambiar los proveedores de IA.', 403);
    }
    const cuerpo = (await request.json()) as Record<string, unknown>;
    const accion = String(cuerpo.accion ?? 'guardar');
    const clave = typeof cuerpo.clave === 'string' ? cuerpo.clave.trim() : '';
    const limite = limiteDe(cuerpo.limite);
    if (limite === undefined) return malDetalle('El tope mensual debe ser cero o un número positivo.');

    if (accion === 'crear') {
      const nombre = String(cuerpo.nombre ?? '').trim().slice(0, 80);
      const tipo = String(cuerpo.tipo ?? '') as TipoProveedorIa;
      const esLocal = cuerpo.es_local === true;
      const urlBase = String(cuerpo.url_base ?? '').trim();
      if (!nombre) return malDetalle('Escribe un nombre para el proveedor.');
      if (!TIPOS.includes(tipo)) return malDetalle('Tipo de proveedor desconocido.');
      const errorUrl = validarUrlProveedor(urlBase, esLocal);
      if (errorUrl) return malDetalle(errorUrl);
      const filas = await db<{ id: string }[]>`
        INSERT INTO proveedores_ia
          (nombre, tipo, url_base, es_local, modelo_predeterminado, limite_mensual_usd,
           autorizado_para_documentos, rol, estado, preset_clave)
        VALUES (${nombre}, ${tipo}, ${urlBase}, ${esLocal}, ${String(cuerpo.modelo ?? '').trim()},
                ${limite}, ${cuerpo.autorizado_para_documentos === true}, 'ninguno', 'sin_probar', NULL)
        RETURNING id
      `;
      const creado = String(filas[0].id);
      if (clave) await guardarLlave(creado, clave);
      const proveedor = await proveedorPorId(creado);
      return NextResponse.json({ ok: true, id: creado, ...(proveedor ? await verificar(proveedor) : { estado: 'sin_probar', detail: null }) });
    }

    const id = String(cuerpo.id ?? '');
    if (!esUuid(id)) return malDetalle('Proveedor no válido.');
    const actual = await proveedorPorId(id);
    if (!actual) return malDetalle('Proveedor no encontrado.', 404);

    if (accion === 'guardar') {
      const urlBase = String(cuerpo.url_base ?? actual.url_base).trim();
      const errorUrl = validarUrlProveedor(urlBase, actual.es_local);
      if (errorUrl) return malDetalle(errorUrl);
      await db`
        UPDATE proveedores_ia SET
          url_base = ${urlBase},
          modelo_predeterminado = ${String(cuerpo.modelo ?? actual.modelo_predeterminado).trim()},
          limite_mensual_usd = ${limite},
          autorizado_para_documentos = ${cuerpo.autorizado_para_documentos === true},
          estado = 'sin_probar', ultimo_error = NULL
        WHERE id = ${id}::uuid
      `;
      if (clave) await guardarLlave(id, clave);
      return NextResponse.json({ ok: true, ...(await verificar(await proveedorPorId(id) ?? actual)) });
    }

    if (accion === 'probar') {
      // Prueba real de conexión ejecutada en el servidor, con mensaje depurado.
      try {
        const respuesta = await consumir(actual, [{ rol: 'usuario', contenido: 'Responde solo con la palabra: listo' }], undefined, { max_tokens: 16 });
        await anotarVerificacion(id, 'ok', null);
        return NextResponse.json({ ok: true, estado: 'ok', detail: null, respuesta: respuesta.contenido.slice(0, 120) });
      } catch (error) {
        // Un modelo que conecta pero gasta el tope de la prueba en razonar
        // devuelve texto vacío: la conexión está bien, no es un error.
        if (error instanceof ErrorProveedor && error.causa === 'vacio') {
          await anotarVerificacion(id, 'ok', null);
          return NextResponse.json({ ok: true, estado: 'ok', detail: null, respuesta: '(conectó; el modelo no devolvió texto en la prueba)' });
        }
        const detail = error instanceof Error ? error.message : 'No se pudo conectar';
        await anotarVerificacion(id, 'error', detail);
        return NextResponse.json({ ok: false, estado: 'error', detail });
      }
    }

    if (accion === 'rol') {
      const rol = String(cuerpo.rol ?? 'ninguno') as RolProveedorIa;
      if (!ROLES.includes(rol)) return malDetalle('Rol desconocido.');
      // Un proveedor no ocupa los dos roles: para eso se agrega dos veces.
      if (rol !== 'ninguno' && actual.rol !== 'ninguno' && actual.rol !== rol) {
        return malDetalle(
          `${actual.nombre} ya es el proveedor de ${actual.rol}. Para los dos roles, agrégalo otra vez con distinto modelo.`,
          400
        );
      }
      await db.begin(async (tx) => {
        await tx`UPDATE proveedores_ia SET rol = 'ninguno' WHERE rol = ${rol}`;
        if (rol !== 'ninguno') await tx`UPDATE proveedores_ia SET rol = ${rol} WHERE id = ${id}::uuid`;
      });
      return NextResponse.json({ ok: true, rol });
    }

    if (accion === 'modelo') {
      const modelo = String(cuerpo.modelo ?? '').trim().slice(0, 200);
      if (!modelo) return malDetalle('Escribe el nombre del modelo.');
      await db`UPDATE proveedores_ia SET modelo_predeterminado = ${modelo} WHERE id = ${id}::uuid`;
      return NextResponse.json({ ok: true, modelo });
    }

    if (accion === 'eliminar') {
      if (actual.es_preset) {
        return malDetalle('Los proveedores preconfigurados no se eliminan: puedes dejarlos sin rol y sin llave.', 403);
      }
      await db`DELETE FROM proveedores_ia WHERE id = ${id}::uuid`;
      return NextResponse.json({ ok: true });
    }

    return malDetalle('Acción desconocida.');
  } catch (error) {
    return errorEngine(error);
  }
}

export const GET = conIdioma(getRoute);
export const POST = conIdioma(postRoute);
