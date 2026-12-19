-- Esquema de nube compartida de LaTeX Local (Etapa 6).
-- Un mismo script para Neon y para Supabase (ambos son PostgreSQL 17): se
-- puede ejecutar varias veces sin dañar nada (todas las sentencias son
-- idempotentes). Lo aplica automáticamente la web desde Ajustes › Nube con
-- las credenciales que entregue el usuario; también puede pegarse a mano en
-- el editor SQL del proveedor.
--
-- Ideas (00-arquitectura/09-diseno-de-sincronizacion):
--   * La nube no es dueña de los datos: es el registro compartido donde las
--     instalaciones intercambian cambios del tablero y el avance.
--   * Cada cambio queda numerado en sync_cambios y avisa con pg_notify.
--   * Las políticas RLS limitan cada miembro a los proyectos que le
--     compartieron, vía current_setting('app.miembro_id', true).
--   * Las credenciales de los usuarios (claves IA, Git, correos) NUNCA
--     viajan a la nube: aquí solo vive el tablero y el avance.

-- =====================================================================
-- 1. Identidad
-- =====================================================================
create table if not exists sync_miembros (
  id uuid primary key default gen_random_uuid(),
  nombre text not null,
  correo text not null default '',
  rol text not null default 'miembro' check (rol in ('lider', 'miembro')),
  token_hash text not null unique, -- resumen SHA-256 del token personal
  creado_en timestamptz not null default now(),
  desactivado_en timestamptz
);

create table if not exists sync_proyectos (
  id uuid primary key default gen_random_uuid(),
  nombre text not null,
  repositorio_url text not null default '',
  creado_en timestamptz not null default now()
);

create table if not exists sync_miembros_proyectos (
  miembro_id uuid not null references sync_miembros (id) on delete cascade,
  proyecto_id uuid not null references sync_proyectos (id) on delete cascade,
  creado_en timestamptz not null default now(),
  primary key (miembro_id, proyecto_id)
);

-- =====================================================================
-- 2. Tablas replicadas (misma forma que la base local)
-- =====================================================================
create table if not exists tareas_tableros (
  id uuid primary key,
  proyecto_id uuid not null references sync_proyectos (id) on delete cascade,
  nombre text not null,
  descripcion text not null default '',
  etiquetas jsonb not null default '[]'::jsonb,
  archivado_en timestamptz,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  version int not null default 1,
  dispositivo_id text not null default '',
  eliminado_en timestamptz
);

create table if not exists tareas_listas (
  id uuid primary key,
  tablero_id uuid not null references tareas_tableros (id) on delete cascade,
  nombre text not null,
  orden int not null default 0,
  completa boolean not null default false,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  version int not null default 1,
  dispositivo_id text not null default '',
  eliminado_en timestamptz
);

create table if not exists tareas_tarjetas (
  id uuid primary key,
  proyecto_id uuid not null references sync_proyectos (id) on delete cascade,
  tablero_id uuid not null references tareas_tableros (id) on delete cascade,
  lista_id uuid references tareas_listas (id) on delete set null,
  titulo text not null,
  descripcion text not null default '',
  orden int not null default 0,
  vence_en timestamptz,
  prioridad text not null default 'normal',
  etiqueta_ids uuid[] not null default '{}',
  asignados uuid[] not null default '{}',
  completada_en timestamptz,
  completada_por uuid,
  archivada_en timestamptz,
  archivada_motivo text,
  ultima_actividad_en timestamptz,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  version int not null default 1,
  dispositivo_id text not null default '',
  eliminado_en timestamptz
);

create table if not exists tareas_checklist (
  id uuid primary key,
  tarjeta_id uuid not null references tareas_tarjetas (id) on delete cascade,
  titulo text not null,
  hecho boolean not null default false,
  orden int not null default 0,
  hecho_por uuid,
  hecho_en timestamptz,
  created_at timestamptz not null default now(),
  version int not null default 1,
  dispositivo_id text not null default '',
  eliminado_en timestamptz
);

create table if not exists tareas_comentarios (
  id uuid primary key,
  tarjeta_id uuid not null references tareas_tarjetas (id) on delete cascade,
  autor_id uuid,
  texto text not null,
  editado_en timestamptz,
  created_at timestamptz not null default now(),
  version int not null default 1,
  dispositivo_id text not null default '',
  eliminado_en timestamptz
);

-- Solo metadatos: el archivo queda en el equipo que lo subió (v1).
create table if not exists tareas_adjuntos (
  id uuid primary key,
  tarjeta_id uuid not null references tareas_tarjetas (id) on delete cascade,
  nombre text not null,
  tipo text not null,
  tamano_bytes bigint not null,
  clave text not null,
  subido_por uuid,
  created_at timestamptz not null default now(),
  version int not null default 1,
  dispositivo_id text not null default '',
  eliminado_en timestamptz
);

-- Avance visible de un vistazo, recalculado por el worker.
create table if not exists avance_proyecto (
  proyecto_id uuid primary key references sync_proyectos (id) on delete cascade,
  datos jsonb not null default '{}'::jsonb,
  actualizado_en timestamptz not null default now(),
  dispositivo_id text not null default ''
);

-- Coordinación del equipo (Etapa 7).
create table if not exists equipo_anuncios (
  id uuid primary key,
  proyecto_id uuid not null references sync_proyectos (id) on delete cascade,
  autor_id uuid,
  texto text not null,
  created_at timestamptz not null default now(),
  version int not null default 1,
  dispositivo_id text not null default '',
  eliminado_en timestamptz
);
create table if not exists equipo_anuncios_lecturas (
  anuncio_id uuid not null references equipo_anuncios (id) on delete cascade,
  miembro_id uuid not null references sync_miembros (id) on delete cascade,
  leido_en timestamptz not null default now(),
  primary key (anuncio_id, miembro_id)
);
create table if not exists equipo_presencia (
  miembro_id uuid primary key references sync_miembros (id) on delete cascade,
  proyecto_id uuid references sync_proyectos (id) on delete cascade,
  rama_actual text not null default '',
  ultima_actividad_en timestamptz not null default now()
);

create index if not exists tareas_tarjetas_nube_lista
  on tareas_tarjetas (lista_id, orden) where eliminado_en is null;

-- Rol de aplicación. La web lo crea con su propia clave generada antes de
-- aplicar este script; si alguien pega el script a mano y el rol no existe,
-- se crea con una clave aleatoria que debe cambiar con ALTER ROLE.
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'latex_app') then
    execute format('create role latex_app login password %L', gen_random_uuid()::text);
    raise notice 'Rol latex_app creado con clave aleatoria: cámbiala con ALTER ROLE latex_app WITH PASSWORD ''...'' y úsala en la cadena de conexión.';
  end if;
end $$;

grant usage on schema public to latex_app;
grant select, insert, update, delete on tareas_tableros, tareas_listas, tareas_tarjetas,
  tareas_checklist, tareas_comentarios, tareas_adjuntos, avance_proyecto,
  equipo_anuncios, equipo_anuncios_lecturas, equipo_presencia to latex_app;
grant usage on all sequences in schema public to latex_app;

-- =====================================================================
-- 3. Registro numerado de cambios + aviso en vivo
-- =====================================================================
create table if not exists sync_cambios (
  seq bigint generated always as identity primary key,
  proyecto_id uuid not null,
  tabla text not null,
  registro_id uuid not null,
  operacion text not null check (operacion in ('upsert', 'delete')),
  datos jsonb not null default '{}'::jsonb,
  miembro_id uuid,
  dispositivo_id text not null default '',
  creado_en timestamptz not null default now()
);

create index if not exists sync_cambios_proyecto_seq
  on sync_cambios (proyecto_id, seq);

create or replace function sync_cambios_registra() returns trigger
language plpgsql as $$
declare
  v_proyecto uuid;
  v_miembro uuid := nullif(current_setting('app.miembro_id', true), '')::uuid;
  v_seq bigint;
begin
  v_proyecto := case tg_table_name
    when 'tareas_tableros' then coalesce(new.proyecto_id, old.proyecto_id)
    when 'tareas_tarjetas' then coalesce(new.proyecto_id, old.proyecto_id)
    when 'tareas_listas' then (select proyecto_id from tareas_tableros where id = coalesce(new.tablero_id, old.tablero_id))
    when 'avance_proyecto' then coalesce(new.proyecto_id, old.proyecto_id)
    when 'equipo_anuncios' then coalesce(new.proyecto_id, old.proyecto_id)
    else (select proyecto_id from tareas_tarjetas where id = coalesce(new.tarjeta_id, old.tarjeta_id))
  end case;
  if v_proyecto is null then
    return coalesce(new, old);
  end if;
  insert into sync_cambios (proyecto_id, tabla, registro_id, operacion, datos, miembro_id, dispositivo_id)
  values (
    v_proyecto, tg_table_name, coalesce(new.id, old.id),
    case when tg_op = 'DELETE' then 'delete' else 'upsert' end,
    case when tg_op = 'DELETE' then '{}'::jsonb else to_jsonb(new) end,
    v_miembro,
    coalesce(case when tg_op <> 'DELETE' then new.dispositivo_id end, old.dispositivo_id, '')
  )
  returning seq into v_seq;
  perform pg_notify('sync_cambios', v_proyecto::text || ':' || v_seq::text);
  return coalesce(new, old);
end $$;

do $$
declare t text;
begin
  foreach t in array array['tareas_tableros', 'tareas_listas', 'tareas_tarjetas',
                           'tareas_checklist', 'tareas_comentarios', 'tareas_adjuntos',
                           'avance_proyecto', 'equipo_anuncios']
  loop
    execute format('drop trigger if exists sync_cambios_toca on %I', t);
    execute format('create trigger sync_cambios_toca after insert or update or delete on %I
                    for each row execute function sync_cambios_registra()', t);
  end loop;
end $$;

-- =====================================================================
-- 4. Regla de conflicto en la nube: LWW atómico (función de subida)
-- =====================================================================
-- Aplica un cambio solo si es más reciente que el guardado. La comparación
-- ocurre dentro de esta instrucción atómica: dos instalaciones que envían a
-- la vez no se pisan por una carrera. Devuelve el seq del cambio registrado.
create or replace function sync_aplicar(
  p_proyecto uuid, p_tabla text, p_registro uuid,
  p_datos jsonb, p_miembro uuid, p_dispositivo text
) returns bigint
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_registrado uuid;

begin
  -- Solo el proyecto compartido con el miembro que envía.
  if not exists (
    select 1 from sync_miembros_proyectos m
    where m.proyecto_id = p_proyecto and m.miembro_id = p_miembro
  ) then
    raise exception 'El miembro no pertenece a este proyecto.' using errcode = '42501';
  end if;

  if p_tabla = 'tareas_tarjetas' then
    insert into tareas_tarjetas select * from jsonb_populate_record(null::tareas_tarjetas, p_datos)
    on conflict (id) do update set
      lista_id = excluded.lista_id, titulo = excluded.titulo, descripcion = excluded.descripcion,
      orden = excluded.orden, vence_en = excluded.vence_en, prioridad = excluded.prioridad,
      etiqueta_ids = excluded.etiqueta_ids, asignados = excluded.asignados,
      completada_en = excluded.completada_en, archivada_en = excluded.archivada_en,
      archivada_motivo = excluded.archivada_motivo, ultima_actividad_en = excluded.ultima_actividad_en,
      updated_at = excluded.updated_at, version = excluded.version,
      dispositivo_id = excluded.dispositivo_id, eliminado_en = excluded.eliminado_en
    where tareas_tarjetas.version < excluded.version
       or (tareas_tarjetas.version = excluded.version and tareas_tarjetas.dispositivo_id <= excluded.dispositivo_id);
  elsif p_tabla = 'tareas_listas' then
    insert into tareas_listas select * from jsonb_populate_record(null::tareas_listas, p_datos)
    on conflict (id) do update set
      nombre = excluded.nombre, orden = excluded.orden, completa = excluded.completa,
      updated_at = excluded.updated_at, version = excluded.version,
      dispositivo_id = excluded.dispositivo_id, eliminado_en = excluded.eliminado_en
    where tareas_listas.version < excluded.version
       or (tareas_listas.version = excluded.version and tareas_listas.dispositivo_id <= excluded.dispositivo_id);
  elsif p_tabla = 'tareas_tableros' then
    insert into tareas_tableros select * from jsonb_populate_record(null::tareas_tableros, p_datos)
    on conflict (id) do update set
      nombre = excluded.nombre, descripcion = excluded.descripcion, etiquetas = excluded.etiquetas,
      archivado_en = excluded.archivado_en, updated_at = excluded.updated_at, version = excluded.version,
      dispositivo_id = excluded.dispositivo_id, eliminado_en = excluded.eliminado_en
    where tareas_tableros.version < excluded.version
       or (tareas_tableros.version = excluded.version and tareas_tableros.dispositivo_id <= excluded.dispositivo_id);
  elsif p_tabla = 'tareas_checklist' then
    insert into tareas_checklist select * from jsonb_populate_record(null::tareas_checklist, p_datos)
    on conflict (id) do update set
      titulo = excluded.titulo, hecho = excluded.hecho, orden = excluded.orden,
      hecho_en = excluded.hecho_en, updated_at = excluded.updated_at, version = excluded.version,
      dispositivo_id = excluded.dispositivo_id, eliminado_en = excluded.eliminado_en
    where tareas_checklist.version < excluded.version
       or (tareas_checklist.version = excluded.version and tareas_checklist.dispositivo_id <= excluded.dispositivo_id);
  elsif p_tabla = 'tareas_comentarios' then
    insert into tareas_comentarios select * from jsonb_populate_record(null::tareas_comentarios, p_datos)
    on conflict (id) do update set
      texto = excluded.texto, editado_en = excluded.editado_en, version = excluded.version,
      dispositivo_id = excluded.dispositivo_id, eliminado_en = excluded.eliminado_en
    where tareas_comentarios.version < excluded.version
       or (tareas_comentarios.version = excluded.version and tareas_comentarios.dispositivo_id <= excluded.dispositivo_id);
  elsif p_tabla = 'tareas_adjuntos' then
    insert into tareas_adjuntos select * from jsonb_populate_record(null::tareas_adjuntos, p_datos)
    on conflict (id) do update set
      nombre = excluded.nombre, tipo = excluded.tipo, tamano_bytes = excluded.tamano_bytes,
      version = excluded.version, dispositivo_id = excluded.dispositivo_id, eliminado_en = excluded.eliminado_en
    where tareas_adjuntos.version < excluded.version
       or (tareas_adjuntos.version = excluded.version and tareas_adjuntos.dispositivo_id <= excluded.dispositivo_id);
  elsif p_tabla = 'avance_proyecto' then
    insert into avance_proyecto (proyecto_id, datos, actualizado_en, dispositivo_id)
    values (p_proyecto, p_datos, now(), p_dispositivo)
    on conflict (proyecto_id) do update set
      datos = excluded.datos, actualizado_en = excluded.actualizado_en, dispositivo_id = excluded.dispositivo_id
    where avance_proyecto.actualizado_en <= excluded.actualizado_en;
  elsif p_tabla = 'equipo_anuncios' then
    insert into equipo_anuncios select * from jsonb_populate_record(null::equipo_anuncios, p_datos)
    on conflict (id) do update set texto = excluded.texto, version = excluded.version,
      dispositivo_id = excluded.dispositivo_id, eliminado_en = excluded.eliminado_en
    where equipo_anuncios.version < excluded.version;
  else
    raise exception 'Tabla no replicada: %', p_tabla;
  end if;
  return (select seq from sync_cambios
          where registro_id = p_registro and tabla = p_tabla
          order by seq desc limit 1);
end $$;

-- =====================================================================
-- 5. RLS: cada miembro ve solo sus proyectos compartidos
-- =====================================================================
alter table tareas_tableros     enable row level security;
alter table tareas_listas       enable row level security;
alter table tareas_tarjetas     enable row level security;
alter table tareas_checklist    enable row level security;
alter table tareas_comentarios  enable row level security;
alter table tareas_adjuntos     enable row level security;
alter table avance_proyecto     enable row level security;
alter table equipo_anuncios     enable row level security;
alter table equipo_anuncios_lecturas enable row level security;
alter table equipo_presencia    enable row level security;
alter table sync_cambios        enable row level security;

do $$
declare t text;
begin
  foreach t in array array['tareas_tableros', 'tareas_tarjetas', 'avance_proyecto',
                           'equipo_anuncios', 'sync_cambios']
  loop
    execute format('drop policy if exists miembro_del_proyecto on %I', t);
    execute format($f$create policy miembro_del_proyecto on %I for all to latex_app
      using (exists (select 1 from sync_miembros_proyectos m
                     where m.proyecto_id = %I.proyecto_id
                       and m.miembro_id = nullif(current_setting('app.miembro_id', true), '')::uuid))
      with check (exists (select 1 from sync_miembros_proyectos m
                     where m.proyecto_id = %I.proyecto_id
                       and m.miembro_id = nullif(current_setting('app.miembro_id', true), '')::uuid))$f$, t, t, t);
  end loop;
end $$;

drop policy if exists miembro_del_proyecto on tareas_listas;
create policy miembro_del_proyecto on tareas_listas for all to latex_app
  using (exists (select 1 from tareas_tableros t
                 join sync_miembros_proyectos m on m.proyecto_id = t.proyecto_id
                 where t.id = tareas_listas.tablero_id
                   and m.miembro_id = nullif(current_setting('app.miembro_id', true), '')::uuid))
  with check (exists (select 1 from tareas_tableros t
                 join sync_miembros_proyectos m on m.proyecto_id = t.proyecto_id
                 where t.id = tareas_listas.tablero_id
                   and m.miembro_id = nullif(current_setting('app.miembro_id', true), '')::uuid));

do $$
declare t text;
begin
  foreach t in array array['tareas_checklist', 'tareas_comentarios', 'tareas_adjuntos']
  loop
    execute format('drop policy if exists miembro_del_proyecto on %I', t);
    execute format($f$create policy miembro_del_proyecto on %I for all to latex_app
      using (exists (select 1 from tareas_tarjetas c
                     join sync_miembros_proyectos m on m.proyecto_id = c.proyecto_id
                     where c.id = %I.tarjeta_id
                       and m.miembro_id = nullif(current_setting('app.miembro_id', true), '')::uuid))
      with check (exists (select 1 from tareas_tarjetas c
                     join sync_miembros_proyectos m on m.proyecto_id = c.proyecto_id
                     where c.id = %I.tarjeta_id
                       and m.miembro_id = nullif(current_setting('app.miembro_id', true), '')::uuid))$f$, t, t, t);
  end loop;
end $$;

drop policy if exists miembro_del_proyecto on equipo_anuncios_lecturas;
create policy miembro_del_proyecto on equipo_anuncios_lecturas for all to latex_app
  using (miembro_id = nullif(current_setting('app.miembro_id', true), '')::uuid)
  with check (miembro_id = nullif(current_setting('app.miembro_id', true), '')::uuid);

drop policy if exists miembro_del_proyecto on equipo_presencia;
create policy miembro_del_proyecto on equipo_presencia for all to latex_app
  using (miembro_id = nullif(current_setting('app.miembro_id', true), '')::uuid)
  with check (miembro_id = nullif(current_setting('app.miembro_id', true), '')::uuid);

-- sync_cambios: el rol de aplicación solo escribe (los triggers) y lee; jamás
-- borra el historial. sync_miembros queda fuera de su alcance.
revoke all on sync_cambios from latex_app;
grant select, insert on sync_cambios to latex_app;
revoke all on sync_miembros from latex_app;
