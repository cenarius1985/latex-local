/* Envío (push) y lectura (pull) del tablero con la nube.
   Local primero: el worker lee su propia base, manda la cola de salida y
   aplica los cambios ajenos. La regla de conflicto es la misma en las dos
   direcciones: gana actualizado_en mayor, desempata dispositivo_id mayor. */
import postgres from 'postgres';

export const TABLAS_REPLICADAS = [
  'tareas_tableros',
  'tareas_listas',
  'tareas_tarjetas',
  'tareas_checklist',
  'tareas_comentarios',
  'tareas_adjuntos',
] as const;

type TipoTabla = (typeof TABLAS_REPLICADAS)[number];

export interface ConfiguracionSync {
  /** Postgres.js de la base local (el worker o la web la crean). */
  local: postgres.Sql;
  /** Cadena de conexión con el rol de aplicación de la nube. */
  cadenaNube: string;
  miembroId: string;
  dispositivoId: string;
  /** proyecto local uuid → proyecto en la nube (sync_proyectos.id). */
  proyectos: Map<string, string>;
}

interface FilaOutbox {
  id: string;
  proyecto_id: string;
  tabla: TipoTabla;
  registro_id: string;
  intentos: number;
}

export interface ResultadoCiclo {
  enviados: number;
  recibidos: number;
  conflictos: number;
  error: string | null;
}

/** Lee una tabla local por id y la entrega como jsonb en forma de fila. */
async function filaLocal(local: postgres.Sql, tabla: TipoTabla, registroId: string): Promise<Record<string, unknown> | null> {
  const filas = await local.unsafe(`select to_jsonb(t) as datos from ${tabla} t where id = $1`, [registroId]);
  return ((filas[0] as unknown as { datos: Record<string, unknown> } | undefined)?.datos) ?? null;
}

/** Envía hasta 200 cambios pendientes. Devuelve cuántos quedaron pendientes. */
export async function empujar(config: ConfiguracionSync, lote = 200): Promise<{ enviados: number; pendientes: number; conflicto: number; error: string | null }> {
  const filas = (await config.local`
    select o.id, o.proyecto_id, o.tabla::text as tabla, o.registro_id, o.intentos
    from sync_outbox o
    where o.estado = 'pendiente'
    order by o.id
    limit ${lote}
    for update of o skip locked
  `) as unknown as FilaOutbox[];

  if (!filas.length) return { enviados: 0, pendientes: 0, conflicto: 0, error: null };

  const nube = postgres(config.cadenaNube, { max: 2, connect_timeout: 10 });
  let enviados = 0;
  let conflicto = 0;
  let error: string | null = null;

  try {
    for (const fila of filas) {
      const proyectoNube = config.proyectos.get(fila.proyecto_id);
      if (!proyectoNube) {
        // Proyecto sin identidad en la nube: se salta sin marcar error.
        await config.local`update sync_outbox set estado = 'error', ultimo_error = 'sin proyecto en la nube' where id = ${fila.id}`;
        continue;
      }
      try {
        const datos = await filaLocal(config.local, fila.tabla, fila.registro_id);
        if (!datos) {
          // Ya no existe (borrado físico de la purga): nada que enviar.
          await config.local`update sync_outbox set estado = 'enviada', enviada_en = now() where id = ${fila.id}`;
          continue;
        }
        const respuesta = await nube.begin(async (tx) => {
          await tx`select set_config('app.miembro_id', ${config.miembroId}, true)`;
          return tx`select sync_aplicar(${proyectoNube}::uuid, ${fila.tabla}, ${fila.registro_id}::uuid,
                          ${JSON.stringify(datos)}::jsonb, ${config.miembroId}::uuid, ${config.dispositivoId}) as seq`;
        });
        void respuesta;
        enviados += 1;
        await config.local`update sync_outbox set estado = 'enviada', enviada_en = now(), intentos = intentos + 1 where id = ${fila.id}`;
      } catch (excepcion) {
        const mensaje = excepcion instanceof Error ? excepcion.message : 'error desconocido';
        // La nube tenía algo más reciente: no es un fallo, es un conflicto que
        // el panel muestra; el contenido local que perdió queda guardado.
        if (/version|mas reciente|conflict/i.test(mensaje)) {
          conflicto += 1;
          await config.local`
            insert into sync_conflictos (proyecto_id, tabla, registro_id, contenido_perdido, contenido_aplicado)
            values (${fila.proyecto_id}::uuid, ${fila.tabla}, ${fila.registro_id}::uuid,
                    ${JSON.stringify({ nota: 'la nube tenía una versión más reciente' })}::jsonb,
                    ${JSON.stringify({ nota: mensaje })}::jsonb)
          `;
          await config.local`update sync_outbox set estado = 'error', ultimo_error = ${mensaje}, intentos = intentos + 1 where id = ${fila.id}`;
        } else {
          error = mensaje;
          await config.local`
            update sync_outbox set estado = case when intentos + 1 >= 8 then 'error' else 'pendiente' end,
            ultimo_error = ${mensaje}, intentos = intentos + 1
            where id = ${fila.id}
          `;
        }
      }
    }
  } finally {
    await nube.end();
  }

  // Limpieza: lo enviado se purga a las 24 horas.
  await config.local`delete from sync_outbox where estado = 'enviada' and enviada_en < now() - make_interval(hours => 24)`;
  const pendientes = await config.local`select count(*)::int as n from sync_outbox where estado = 'pendiente'`;
  return { enviados, pendientes: pendientes[0].n, conflicto, error };
}

/** Aplica en local un cambio de la nube si es más reciente (misma regla LWW). */
async function aplicarRemoto(
  config: ConfiguracionSync,
  cambio: { seq: string; tabla: string; registro_id: string; operacion: string; datos: Record<string, unknown>; dispositivo_id: string }
): Promise<'aplicado' | 'omitido' | 'conflicto'> {
  const tabla = cambio.tabla as TipoTabla;
  if (!TABLAS_REPLICADAS.includes(tabla)) return 'omitido';
  if (cambio.dispositivo_id === config.dispositivoId) return 'omitido'; // eco propio
  const actual = await filaLocal(config.local, tabla, cambio.registro_id);

  if (cambio.operacion === 'delete') {
    if (!actual) return 'omitido';
    await config.local`delete from ${config.local(tabla)} where id = ${cambio.registro_id}::uuid`;
    return 'aplicado';
  }

  const remoto = cambio.datos;
  if (actual) {
    const versionActual = Number(actual.version ?? 0);
    const versionRemota = Number(remoto.version ?? 0);
    const ganaRemoto =
      versionRemota > versionActual ||
      (versionRemota === versionActual && String(remoto.dispositivo_id ?? '') >= String(actual.dispositivo_id ?? ''));
    if (!ganaRemoto) {
      // El local es más reciente: se registra el conflicto con el remoto perdido.
      await config.local`
        insert into sync_conflictos (proyecto_id, tabla, registro_id, contenido_perdido, contenido_aplicado)
        select ${String(actual.proyecto_id)}::uuid, ${tabla}, ${cambio.registro_id}::uuid,
               ${JSON.stringify(remoto)}::jsonb, ${JSON.stringify(actual)}::jsonb
        where not exists (
          select 1 from sync_conflictos
          where registro_id = ${cambio.registro_id}::uuid and tabla = ${tabla} and resuelto = 'pendiente'
        )
      `;
      return 'conflicto';
    }
    await config.local.unsafe(
      `update ${tabla} set (${Object.keys(remoto).join(', ')}) = (select ${Object.keys(remoto).map((_, i) => `$${i + 2}`).join(', ')}) where id = $1`,
      [cambio.registro_id, ...Object.values(remoto)] as never
    );
    return 'aplicado';
  }
  const columnas = Object.keys(remoto);
  await config.local.unsafe(
    `insert into ${tabla} (${columnas.join(', ')}) values (${columnas.map((_, i) => `$${i + 1}`).join(', ')})
     on conflict (id) do nothing`,
    Object.values(remoto) as never
  );
  return 'aplicado';
}

/** Lee los cambios desde el último número leído y los aplica en local. */
export async function jalar(config: ConfiguracionSync, lote = 500): Promise<{ recibidos: number; conflictos: number; ultimoSeq: bigint; error: string | null }> {
  const estados = await config.local`select proyecto_id, ultimo_seq from sync_estado`;
  if (!estados.length) return { recibidos: 0, conflictos: 0, ultimoSeq: 0n, error: null };

  const nube = postgres(config.cadenaNube, { max: 2, connect_timeout: 10 });
  let recibidos = 0;
  let conflictos = 0;
  let error: string | null = null;
  let ultimoSeq = 0n;

  try {
    for (const estado of estados) {
      const proyectoNube = config.proyectos.get(String(estado.proyecto_id));
      if (!proyectoNube) continue;
      ultimoSeq = BigInt(estado.ultimo_seq);
      try {
        const cambios = (await nube`
          select seq::text as seq, tabla::text as tabla, registro_id::text as registro_id,
                 operacion::text as operacion, datos, dispositivo_id
          from sync_cambios
          where proyecto_id = ${proyectoNube}::uuid and seq > ${estado.ultimo_seq}
          order by seq limit ${lote}
        `) as unknown as Array<{ seq: string; tabla: string; registro_id: string; operacion: string; datos: Record<string, unknown>; dispositivo_id: string }>;
        for (const cambio of cambios) {
          const resultado = await aplicarRemoto(config, cambio);
          if (resultado === 'aplicado' || resultado === 'conflicto') recibidos += 1;
          if (resultado === 'conflicto') conflictos += 1;
          ultimoSeq = BigInt(cambio.seq);
        }
        await config.local`
          update sync_estado set ultimo_seq = ${ultimoSeq}, ultimo_pull_en = now(), ultimo_error = null, ultimo_error_en = null
          where proyecto_id = ${String(estado.proyecto_id)}::uuid
        `;
      } catch (excepcion) {
        error = excepcion instanceof Error ? excepcion.message : 'error desconocido';
        await config.local`
          update sync_estado set ultimo_error = ${error}, ultimo_error_en = now()
          where proyecto_id = ${String(estado.proyecto_id)}::uuid
        `;
        break;
      }
    }
  } finally {
    await nube.end();
  }
  return { recibidos, conflictos, ultimoSeq, error };
}
