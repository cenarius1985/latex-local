import { conIdioma } from '@/i18n/respuestas';
import { NextResponse } from 'next/server';
import postgres from 'postgres';
import { db } from '@/lib/db';
import { csrfValido, exigirSesion } from '@/lib/auth/session';
import { errorEngine } from '@/lib/engine';

/* Tablero del proyecto: el SQL vive en los RPC de 0006 (port de DATA-TRACK);
   aquí solo se autentica, se fija el actor y se devuelve lo que cambió.
   Toda mutación va en una transacción con app.usuario_id para que los
   disparadores firmen la actividad con el usuario correcto. */
type Contexto = { params: Promise<{ proyecto: string }> };

async function proyectoId(nombre: string): Promise<string> {
  const filas = await db<{ id: string }[]>`SELECT id FROM proyectos WHERE carpeta = ${nombre} LIMIT 1`;
  if (!filas.length) throw new Error('Proyecto no encontrado');
  return filas[0].id;
}

/* Mutación con actor: los triggers leen app.usuario_id. */
async function conActor<T>(usuarioId: string, trabajo: (tx: postgres.TransactionSql) => Promise<T>): Promise<T> {
  return db.begin(async (tx) => {
    await tx`select set_config('app.usuario_id', ${usuarioId}, true)`;
    return trabajo(tx as unknown as postgres.TransactionSql);
  });
}

async function getRoute(request: Request, contexto: Contexto) {
  try {
    await exigirSesion();
    const { proyecto: nombre } = await contexto.params;
    const id = await proyectoId(decodeURIComponent(nombre));
    const busqueda = new URL(request.url).searchParams;
    const tableros = await db`select tareas_listar_tableros(${id}, true) as datos`;
    const tableroId = busqueda.get('tablero');
    let tablero = null;
    if (tableroId) {
      tablero = (await db`select tareas_cargar_tablero(${tableroId}::uuid) as datos`)[0]?.datos;
    } else {
      const primero = (tableros[0].datos as { tableros: Array<{ id: string }> }).tableros[0];
      if (primero) tablero = (await db`select tareas_cargar_tablero(${primero.id}::uuid) as datos`)[0]?.datos;
    }
    const archivo = (await db`select tareas_listar_archivo(${id}, ${busqueda.get('busqueda') ?? ''}) as datos`)[0]?.datos;
    return NextResponse.json({ proyecto_id: id, tableros: tableros[0].datos, tablero, archivo });
  } catch (error) {
    return errorEngine(error);
  }
}

async function postRoute(request: Request, contexto: Contexto) {
  if (!(await csrfValido(request))) {
    return NextResponse.json({ detail: 'Solicitud no autorizada' }, { status: 403 });
  }
  try {
    const sesion = await exigirSesion();
    const { proyecto: nombre } = await contexto.params;
    const id = await proyectoId(decodeURIComponent(nombre));
    const cuerpo = await request.json();
    const accion = String(cuerpo.accion ?? '');

    const resultado = await conActor(sesion.usuario_id, async (tx) => {
      switch (accion) {
        case 'crear_tablero': {
          const filas = await tx`select tareas_crear_tablero(${id}::uuid, ${String(cuerpo.nombre ?? 'Tablero')}) as id`;
          const datos = await tx`select tareas_cargar_tablero(${filas[0].id}::uuid) as datos`;
          const resumen = await tx`select tareas_listar_tableros(${id}::uuid, true) as datos`;
          return { ok: true, tablero: datos[0].datos, tableros: resumen[0].datos };
        }
        case 'reordenar': {
          await tx`select tareas_reordenar(${String(cuerpo.tablero_id)}::uuid, ${JSON.stringify(cuerpo.listas)}::jsonb)`;
          const datos = await tx`select tareas_cargar_tablero(${String(cuerpo.tablero_id)}::uuid) as datos`;
          return { ok: true, tablero: datos[0].datos };
        }
        case 'nueva_tarjeta': {
          const filas = await tx`
            insert into tareas_tarjetas (proyecto_id, tablero_id, lista_id, titulo, descripcion, orden, vence_en, prioridad, created_by)
            values (${id}::uuid, ${String(cuerpo.tablero_id)}::uuid, ${String(cuerpo.lista_id)}::uuid,
                    ${String(cuerpo.titulo ?? 'Nueva tarjeta')}, ${String(cuerpo.descripcion ?? '')},
                    ${Number(cuerpo.orden ?? 0)},
                    ${cuerpo.vence_en ? new Date(String(cuerpo.vence_en)) : null},
                    ${String(cuerpo.prioridad ?? 'normal')}, ${sesion.usuario_id}::uuid)
            returning id
          `;
          const detalle = await tx`select tareas_cargar_tarjeta(${filas[0].id}::uuid) as datos`;
          const datos = await tx`select tareas_cargar_tablero(${String(cuerpo.tablero_id)}::uuid) as datos`;
          return { ok: true, tarjetaId: String(filas[0].id), tablero: datos[0].datos, detalle: detalle[0].datos };
        }
        case 'actualizar_tarjeta': {
          const campos: Record<string, unknown> = {};
          for (const campo of ['titulo', 'descripcion', 'prioridad']) {
            if (cuerpo[campo] !== undefined) campos[campo] = cuerpo[campo];
          }
          if (cuerpo.vence_en !== undefined) campos.vence_en = cuerpo.vence_en ? new Date(String(cuerpo.vence_en)) : null;
          if (cuerpo.etiqueta_ids !== undefined) campos.etiqueta_ids = cuerpo.etiqueta_ids;
          if (cuerpo.asignados !== undefined) campos.asignados = cuerpo.asignados;
          if (Object.keys(campos).length) {
            await tx`update tareas_tarjetas set ${tx(campos, ...Object.keys(campos))} where id = ${String(cuerpo.tarjeta_id)}::uuid`;
          }
          const detalle = await tx`select tareas_cargar_tarjeta(${String(cuerpo.tarjeta_id)}::uuid) as datos`;
          const tablero = detalle[0].datos.tarjeta.tablero_id;
          const datos = await tx`select tareas_cargar_tablero(${tablero}::uuid) as datos`;
          return { ok: true, tablero: datos[0].datos, detalle: detalle[0].datos, resumen: campos };
        }
        case 'archivar_tarjeta': {
          await tx`update tareas_tarjetas set archivada_en = now(), archivada_motivo = 'manual' where id = ${String(cuerpo.tarjeta_id)}::uuid`;
          const detalle = await tx`select tareas_cargar_tarjeta(${String(cuerpo.tarjeta_id)}::uuid) as datos`;
          const tablero = detalle[0].datos.tarjeta.tablero_id;
          const datos = await tx`select tareas_cargar_tablero(${tablero}::uuid) as datos`;
          const archivo = await tx`select tareas_listar_archivo(${id}::uuid) as datos`;
          return { ok: true, tablero: datos[0].datos, detalle: detalle[0].datos, archivo: archivo[0].datos };
        }
        case 'restaurar_tarjeta': {
          const detalle0 = await tx`select tareas_cargar_tarjeta(${String(cuerpo.tarjeta_id)}::uuid) as datos`;
          const tablero0 = detalle0[0].datos.tarjeta.tablero_id;
          // Vuelve a la lista que tenía, o a la primera del tablero si esta murió.
          const listas = await tx`select id from tareas_listas where tablero_id = ${tablero0}::uuid order by orden limit 1`;
          const listaDestino = cuerpo.lista_id ?? (listas[0] ? String(listas[0].id) : null);
          await tx`update tareas_tarjetas set archivada_en = null, archivada_motivo = null, lista_id = ${listaDestino}::uuid where id = ${String(cuerpo.tarjeta_id)}::uuid`;
          const datos = await tx`select tareas_cargar_tablero(${tablero0}::uuid) as datos`;
          const archivo = await tx`select tareas_listar_archivo(${id}::uuid) as datos`;
          const archivadas = await tx`select count(*)::int as n from tareas_tarjetas where proyecto_id = ${id}::uuid and archivada_en is not null`;
          return { ok: true, tablero: datos[0].datos, archivo: archivo[0].datos, archivadas: archivadas[0].n };
        }
        case 'nueva_lista': {
          await tx`insert into tareas_listas (tablero_id, nombre, orden, created_by)
                   values (${String(cuerpo.tablero_id)}::uuid, ${String(cuerpo.nombre)}, ${Number(cuerpo.orden ?? 99)}, ${sesion.usuario_id}::uuid)`;
          const datos = await tx`select tareas_cargar_tablero(${String(cuerpo.tablero_id)}::uuid) as datos`;
          return { ok: true, tablero: datos[0].datos };
        }
        case 'editar_lista': {
          const cambios: Record<string, unknown> = {};
          if (cuerpo.nombre !== undefined) cambios.nombre = String(cuerpo.nombre);
          if (cuerpo.completa !== undefined) cambios.completa = Boolean(cuerpo.completa);
          await tx`update tareas_listas set ${tx(cambios, ...Object.keys(cambios))} where id = ${String(cuerpo.lista_id)}::uuid`;
          const datos = await tx`select tareas_cargar_tablero(${String(cuerpo.tablero_id)}::uuid) as datos`;
          return { ok: true, tablero: datos[0].datos };
        }
        case 'eliminar_lista': {
          const archivadas = await tx`select tareas_eliminar_lista(${String(cuerpo.lista_id)}::uuid) as n`;
          const datos = await tx`select tareas_cargar_tablero(${String(cuerpo.tablero_id)}::uuid) as datos`;
          const archivo = await tx`select tareas_listar_archivo(${id}::uuid) as datos`;
          const total = await tx`select count(*)::int as n from tareas_tarjetas where proyecto_id = ${id}::uuid and archivada_en is not null`;
          return { ok: true, tablero: datos[0].datos, archivo: archivo[0].datos, archivadas: total[0].n, eliminadas: archivadas[0].n };
        }
        case 'etiquetas': {
          await tx`update tareas_tableros set etiquetas = ${JSON.stringify(cuerpo.etiquetas ?? [])}::jsonb where id = ${String(cuerpo.tablero_id)}::uuid`;
          const datos = await tx`select tareas_cargar_tablero(${String(cuerpo.tablero_id)}::uuid) as datos`;
          return { ok: true, tablero: datos[0].datos, etiquetas: cuerpo.etiquetas ?? [] };
        }
        case 'comentario': {
          if (cuerpo.quitar) {
            await tx`delete from tareas_comentarios where id = ${String(cuerpo.comentario_id)}::uuid and autor_id = ${sesion.usuario_id}::uuid`;
          } else {
            await tx`insert into tareas_comentarios (tarjeta_id, autor_id, texto)
                     values (${String(cuerpo.tarjeta_id)}::uuid, ${sesion.usuario_id}::uuid, ${String(cuerpo.texto ?? '')})`;
          }
          const detalle = await tx`select tareas_cargar_tarjeta(${String(cuerpo.tarjeta_id)}::uuid) as datos`;
          return { ok: true, detalle: detalle[0].datos };
        }
        case 'checklist': {
          if (cuerpo.operacion === 'agregar') {
            await tx`insert into tareas_checklist (tarjeta_id, titulo, orden)
                     select ${String(cuerpo.tarjeta_id)}::uuid, ${String(cuerpo.titulo)},
                            coalesce(max(orden), 0) + 1 from tareas_checklist where tarjeta_id = ${String(cuerpo.tarjeta_id)}::uuid`;
          } else if (cuerpo.operacion === 'marcar') {
            await tx`update tareas_checklist set hecho = ${Boolean(cuerpo.hecho)},
                     hecho_por = ${sesion.usuario_id}::uuid, hecho_en = case when ${Boolean(cuerpo.hecho)} then now() else null end
                     where id = ${String(cuerpo.item_id)}::uuid`;
          } else if (cuerpo.operacion === 'quitar') {
            await tx`delete from tareas_checklist where id = ${String(cuerpo.item_id)}::uuid`;
          }
          const detalle = await tx`select tareas_cargar_tarjeta(${String(cuerpo.tarjeta_id)}::uuid) as datos`;
          return { ok: true, detalle: detalle[0].datos };
        }
        case 'archivar_tablero': {
          await tx`select tareas_archivar_tablero(${String(cuerpo.tablero_id)}::uuid)`;
          const resumen = await tx`select tareas_listar_tableros(${id}::uuid, true) as datos`;
          const archivo = await tx`select tareas_listar_archivo(${id}::uuid) as datos`;
          const total = await tx`select count(*)::int as n from tareas_tarjetas where proyecto_id = ${id}::uuid and archivada_en is not null`;
          return { ok: true, tablero: null, tableros: resumen[0].datos, archivo: archivo[0].datos, archivadas: total[0].n };
        }
        case 'restaurar_tablero': {
          await tx`select tareas_restaurar_tablero(${String(cuerpo.tablero_id)}::uuid)`;
          const resumen = await tx`select tareas_listar_tableros(${id}::uuid, true) as datos`;
          return { ok: true, tableros: resumen[0].datos };
        }
        case 'vaciar_archivo': {
          const vaciado = await tx`select tareas_vaciar_archivo(${id}::uuid, ${cuerpo.tablero_id ? String(cuerpo.tablero_id) : null}::uuid) as datos`;
          const archivo = await tx`select tareas_listar_archivo(${id}::uuid) as datos`;
          const total = await tx`select count(*)::int as n from tareas_tarjetas where proyecto_id = ${id}::uuid and archivada_en is not null`;
          return { ok: true, vaciado: vaciado[0].datos, archivo: archivo[0].datos, archivadas: total[0].n };
        }
        case 'cargar_tarjeta': {
          const detalle = await tx`select tareas_cargar_tarjeta(${String(cuerpo.tarjeta_id)}::uuid) as datos`;
          return { ok: true, detalle: detalle[0].datos };
        }
        case 'politica': {
          const politica = {
            dias_archivar: cuerpo.dias_archivar === null ? null : Number(cuerpo.dias_archivar ?? 7),
            dias_purgar: cuerpo.dias_purgar === null ? null : Number(cuerpo.dias_purgar ?? 365),
          };
          await tx`
            insert into ajustes_generales (clave, valor) values ('tablero_politica', ${JSON.stringify(politica)}::jsonb)
            on conflict (clave) do update set valor = ${JSON.stringify(politica)}::jsonb, actualizado_en = now()
          `;
          return { ok: true };
        }
        default:
          return { ok: false, error: 'Acción desconocida' };
      }
    });

    return NextResponse.json(resultado);
  } catch (error) {
    return errorEngine(error);
  }
}

export const GET = conIdioma(getRoute);
export const POST = conIdioma(postRoute);
