-- 0008_sincronizacion — cola de salida, estado y conflictos (Etapa 6).
-- Diseño local-first (00-arquitectura/09): escribir el cambio y avisar a la
-- cola ocurre en LA MISMA transacción. Si no hay conexión configurada, los
-- disparadores no encolan nada y el tablero funciona igual que siempre.

create table if not exists sync_outbox (
  id bigint generated always as identity primary key,
  proyecto_id uuid not null,
  tabla text not null,
  registro_id uuid not null,
  intentos int not null default 0,
  estado text not null default 'pendiente' check (estado in ('pendiente', 'enviada', 'error')),
  ultimo_error text,
  creado_en timestamptz not null default now(),
  enviada_en timestamptz
);
create index if not exists sync_outbox_pendientes
  on sync_outbox (proyecto_id, id) where estado = 'pendiente';

create table if not exists sync_estado (
  proyecto_id uuid primary key references proyectos(id) on delete cascade,
  ultimo_seq bigint not null default 0,
  ultimo_envio_en timestamptz,
  ultimo_pull_en timestamptz,
  ultimo_error text,
  ultimo_error_en timestamptz
);

create table if not exists sync_conflictos (
  id uuid primary key default gen_random_uuid(),
  proyecto_id uuid not null,
  tabla text not null,
  registro_id uuid not null,
  contenido_perdido jsonb not null,
  contenido_aplicado jsonb not null,
  resuelto text not null default 'pendiente' check (resuelto in ('pendiente', 'descartado', 'restaurado')),
  creado_en timestamptz not null default now()
);
create index if not exists sync_conflictos_pendientes
  on sync_conflictos (proyecto_id) where resuelto = 'pendiente';

-- El proyecto de cada tabla replicada (las hijas lo heredan de su tarjeta).
create or replace function sync_proyecto_de(nombre_tabla text, fila anyelement) returns uuid
language plpgsql as $$
begin
  case nombre_tabla
    when 'tareas_tableros' then return fila.proyecto_id;
    when 'tareas_tarjetas' then return fila.proyecto_id;
    when 'tareas_listas' then return (select t.proyecto_id from tareas_tableros t where t.id = fila.tablero_id);
    else return (select c.proyecto_id from tareas_tarjetas c where c.id = fila.tarjeta_id);
  end case;
end $$;

-- Escritura: versión, sello, dispositivo y aviso a la cola, juntos.
create or replace function sync_toca() returns trigger
language plpgsql as $$
declare
  v_proyecto uuid;
  v_hay_nube boolean;
begin
  if tg_op = 'DELETE' then
    return coalesce(old, new);
  end if;
  select exists (select 1 from conexiones_nube) into v_hay_nube;
  if not v_hay_nube then
    if tg_op = 'UPDATE' then new.version := old.version + 1; else new.version := 1; end if;
    return new;
  end if;
  v_proyecto := sync_proyecto_de(tg_table_name, new);
  if v_proyecto is null then
    return new;
  end if;
  if tg_op = 'UPDATE' then new.version := old.version + 1; else new.version := 1; end if;
  new.dispositivo_id := coalesce(nullif(current_setting('app.dispositivo_id', true), ''), 'local');
  new.actualizado_en := now();
  insert into sync_outbox (proyecto_id, tabla, registro_id) values (v_proyecto, tg_table_name, new.id);
  return new;
end $$;

-- Borrado con marcador cuando hay nube (nada desaparece de verdad), salvo la
-- purga y el vaciado, que sí eliminan para siempre (app.tareas_motivo fijo).
create or replace function sync_borra_tarjeta() returns trigger
language plpgsql as $$
declare v_hay_nube boolean;
begin
  select exists (select 1 from conexiones_nube) into v_hay_nube;
  if not v_hay_nube then
    return old;
  end if;
  if coalesce(nullif(current_setting('app.tareas_motivo', true), ''), '') in ('vaciado', 'purga') then
    return old; -- purga y vaciado: borrado real
  end if;
  update tareas_tarjetas
     set eliminado_en = now(), actualizado_en = now(), version = version + 1,
         dispositivo_id = coalesce(nullif(current_setting('app.dispositivo_id', true), ''), 'local')
   where id = old.id;
  insert into sync_outbox (proyecto_id, tabla, registro_id) values (old.proyecto_id, 'tareas_tarjetas', old.id);
  return null;
end $$;

create or replace function sync_borra_lista() returns trigger
language plpgsql as $$
declare
  v_hay_nube boolean;
  v_proyecto uuid;
begin
  select exists (select 1 from conexiones_nube) into v_hay_nube;
  if not v_hay_nube then
    return old;
  end if;
  select t.proyecto_id into v_proyecto from tareas_tableros t where t.id = old.tablero_id;
  if v_proyecto is null then
    return old;
  end if;
  update tareas_listas
     set eliminado_en = now(), actualizado_en = now(), version = version + 1,
         dispositivo_id = coalesce(nullif(current_setting('app.dispositivo_id', true), ''), 'local')
   where id = old.id;
  insert into sync_outbox (proyecto_id, tabla, registro_id) values (v_proyecto, 'tareas_listas', old.id);
  return null;
end $$;

create trigger sync_toca_tableros before insert or update on tareas_tableros
  for each row execute function sync_toca();
create trigger sync_toca_listas before insert or update on tareas_listas
  for each row execute function sync_toca();
create trigger sync_toca_tarjetas before insert or update on tareas_tarjetas
  for each row execute function sync_toca();
create trigger sync_toca_checklist before insert or update on tareas_checklist
  for each row execute function sync_toca();
create trigger sync_toca_comentarios before insert or update on tareas_comentarios
  for each row execute function sync_toca();
create trigger sync_toca_adjuntos before insert or update on tareas_adjuntos
  for each row execute function sync_toca();

create trigger sync_borra_tarjetas before delete on tareas_tarjetas
  for each row execute function sync_borra_tarjeta();
create trigger sync_borra_listas before delete on tareas_listas
  for each row execute function sync_borra_lista();
