-- 0006_tablero — port del módulo 36 de DATA-TRACK (0103_tareas.sql, commit
-- 9cfff89) a LaTeX Local: tableros tipo Trello por proyecto, sin empresas ni
-- roles (una instalación, un dueño). Se conservan las cinco ideas del
-- original: «completada» la decide la base por la lista; «archivada» es un
-- estado aparte; la política la ejecuta el mantenimiento; borrar estructura
-- archiva contenido; y el historial vive en tareas_actividad.
--
-- Cambios respecto de DATA-TRACK:
--   * project_id → proyecto_id (proyectos.id de esta base).
--   * Sin authz.*, auth.uid(), audit_log, RLS ni grants: la aplicación es el
--     único cliente y se conecta como dueña. El actor de la actividad llega
--     con set_config('app.usuario_id', …) dentro de la transacción.
--   * Los adjuntos guardan su ruta relativa en el volumen de datos; vaciar
--     el archivo devuelve esas rutas para que la web borre los archivos.
--   * Columnas de sincronización (version, dispositivo_id, eliminado_en)
--     desde el inicio, para la Etapa 6.

-- =====================================================================
-- 1. Tableros
-- =====================================================================
create table tareas_tableros (
  id            uuid primary key default gen_random_uuid(),
  proyecto_id   uuid not null references proyectos (id) on delete cascade,
  nombre        text not null,
  descripcion   text not null default '',
  -- [{ id: uuid, nombre: text, color: '#rrggbb' }]: lo valida la web con zod.
  etiquetas     jsonb not null default '[]'::jsonb,
  archivado_en  timestamptz,
  created_by    uuid references usuarios (id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  version       int not null default 1,
  dispositivo_id text not null default '',
  eliminado_en  timestamptz,
  constraint tareas_tableros_nombre_not_blank check (btrim(nombre) <> ''),
  constraint tareas_tableros_nombre_largo check (length(btrim(nombre)) <= 120),
  constraint tareas_tableros_etiquetas_arreglo check (jsonb_typeof(etiquetas) = 'array')
);

create unique index tareas_tableros_unico_nombre
  on tareas_tableros (proyecto_id, lower(btrim(nombre)))
  where archivado_en is null;
create index tareas_tableros_activos
  on tareas_tableros (proyecto_id)
  where archivado_en is null;

-- =====================================================================
-- 2. Listas (columnas del tablero)
-- =====================================================================
create table tareas_listas (
  id          uuid primary key default gen_random_uuid(),
  tablero_id  uuid not null references tareas_tableros (id) on delete cascade,
  nombre      text not null,
  orden       int not null default 0,
  -- Lista de fin («Hecho»): toda tarjeta que entra queda completada.
  completa    boolean not null default false,
  created_by  uuid references usuarios (id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  version       int not null default 1,
  dispositivo_id text not null default '',
  eliminado_en  timestamptz,
  constraint tareas_listas_nombre_not_blank check (btrim(nombre) <> ''),
  constraint tareas_listas_nombre_largo check (length(btrim(nombre)) <= 80)
);

create unique index tareas_listas_unico_nombre
  on tareas_listas (tablero_id, lower(btrim(nombre)));
create index tareas_listas_orden
  on tareas_listas (tablero_id, orden);

-- =====================================================================
-- 3. Tarjetas
-- =====================================================================
create table tareas_tarjetas (
  id                  uuid primary key default gen_random_uuid(),
  proyecto_id         uuid not null references proyectos (id) on delete cascade,
  tablero_id          uuid not null references tareas_tableros (id) on delete cascade,
  lista_id            uuid references tareas_listas (id) on delete set null,
  titulo              text not null,
  descripcion         text not null default '',
  orden               int not null default 0,
  vence_en            timestamptz,
  prioridad           text not null default 'normal'
                        constraint tareas_tarjetas_prioridad_check
                        check (prioridad in ('baja', 'normal', 'alta', 'urgente')),
  etiqueta_ids        uuid[] not null default '{}',
  asignados           uuid[] not null default '{}',
  completada_en       timestamptz,
  completada_por      uuid references usuarios (id) on delete set null,
  archivada_en        timestamptz,
  archivada_motivo    text
                        constraint tareas_tarjetas_archivada_motivo_check
                        check (archivada_motivo in ('manual', 'auto', 'lista', 'tablero')),
  ultima_actividad_en timestamptz,
  created_by          uuid references usuarios (id) on delete set null,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  version       int not null default 1,
  dispositivo_id text not null default '',
  eliminado_en  timestamptz,
  constraint tareas_tarjetas_titulo_not_blank check (btrim(titulo) <> ''),
  constraint tareas_tarjetas_titulo_largo check (length(btrim(titulo)) <= 300),
  constraint tareas_tarjetas_archivada_coherente
    check ((archivada_en is null) = (archivada_motivo is null))
);

create index tareas_tarjetas_tablero
  on tareas_tarjetas (tablero_id)
  where archivada_en is null;
create index tareas_tarjetas_lista
  on tareas_tarjetas (lista_id, orden)
  where archivada_en is null;
create index tareas_tarjetas_por_archivar
  on tareas_tarjetas (proyecto_id, completada_en)
  where completada_en is not null and archivada_en is null;
create index tareas_tarjetas_archivadas
  on tareas_tarjetas (proyecto_id, archivada_en)
  where archivada_en is not null;

-- =====================================================================
-- 4. Hijas de la tarjeta
-- =====================================================================
create table tareas_checklist (
  id          uuid primary key default gen_random_uuid(),
  tarjeta_id  uuid not null references tareas_tarjetas (id) on delete cascade,
  titulo      text not null,
  hecho       boolean not null default false,
  orden       int not null default 0,
  hecho_por   uuid references usuarios (id) on delete set null,
  hecho_en    timestamptz,
  created_at  timestamptz not null default now(),
  version       int not null default 1,
  dispositivo_id text not null default '',
  eliminado_en  timestamptz,
  constraint tareas_checklist_titulo_not_blank check (btrim(titulo) <> ''),
  constraint tareas_checklist_hecho_coherente check (not hecho or hecho_en is not null)
);

create index tareas_checklist_tarjeta on tareas_checklist (tarjeta_id, orden);

create table tareas_comentarios (
  id          uuid primary key default gen_random_uuid(),
  tarjeta_id  uuid not null references tareas_tarjetas (id) on delete cascade,
  autor_id    uuid not null references usuarios (id) on delete cascade,
  texto       text not null,
  editado_en  timestamptz,
  created_at  timestamptz not null default now(),
  version       int not null default 1,
  dispositivo_id text not null default '',
  eliminado_en  timestamptz,
  constraint tareas_comentarios_texto_not_blank check (btrim(texto) <> ''),
  constraint tareas_comentarios_texto_largo check (length(texto) <= 5000)
);

create index tareas_comentarios_tarjeta on tareas_comentarios (tarjeta_id, created_at);

-- clave = ruta relativa del archivo en el volumen de datos (adjuntos/…).
create table tareas_adjuntos (
  id            uuid primary key default gen_random_uuid(),
  tarjeta_id    uuid not null references tareas_tarjetas (id) on delete cascade,
  nombre        text not null,
  tipo          text not null,
  tamano_bytes  bigint not null,
  clave         text not null,
  subido_por    uuid references usuarios (id) on delete set null,
  created_at    timestamptz not null default now(),
  version       int not null default 1,
  dispositivo_id text not null default '',
  eliminado_en  timestamptz
);

create index tareas_adjuntos_tarjeta on tareas_adjuntos (tarjeta_id);

-- Historial visible de la tarjeta (nace y muere con ella). No se replica.
create table tareas_actividad (
  id          bigint generated always as identity primary key,
  tarjeta_id  uuid not null references tareas_tarjetas (id) on delete cascade,
  usuario_id  uuid references usuarios (id) on delete set null,
  tipo        text not null,
  detalle     jsonb not null default '{}'::jsonb,
  creado_en   timestamptz not null default now()
);

create index tareas_actividad_tarjeta
  on tareas_actividad (tarjeta_id, creado_en desc);

-- =====================================================================
-- 5. updated_at
-- =====================================================================
create or replace function tareas_set_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

create trigger tareas_tableros_set_updated_at before update on tareas_tableros
  for each row execute function tareas_set_updated_at();
create trigger tareas_listas_set_updated_at before update on tareas_listas
  for each row execute function tareas_set_updated_at();
create trigger tareas_tarjetas_set_updated_at before update on tareas_tarjetas
  for each row execute function tareas_set_updated_at();

-- =====================================================================
-- 6. Tarjeta: reglas de integridad (BEFORE), igual que en DATA-TRACK
-- =====================================================================
create or replace function tareas_tarjetas_reglas() returns trigger
language plpgsql as $$
declare
  v_completa   boolean;
  v_proyecto   uuid;
  v_etiquetas  jsonb;
begin
  if tg_op = 'UPDATE' and (new.proyecto_id <> old.proyecto_id or new.tablero_id <> old.tablero_id) then
    raise exception 'La tarjeta no puede cambiar de proyecto ni de tablero.' using errcode = 'LL015';
  end if;

  if new.archivada_en is null and new.lista_id is null then
    raise exception 'La tarjeta debe estar en una lista.' using errcode = 'LL015';
  end if;

  if new.lista_id is not null then
    select l.completa, t.proyecto_id, t.etiquetas
      into v_completa, v_proyecto, v_etiquetas
      from tareas_listas l
      join tareas_tableros t on t.id = l.tablero_id
     where l.id = new.lista_id;
    if not found or v_proyecto <> new.proyecto_id
       or not exists (select 1 from tareas_listas x where x.id = new.lista_id and x.tablero_id = new.tablero_id) then
      raise exception 'La lista no pertenece a este tablero.' using errcode = 'LL015';
    end if;
  end if;

  select coalesce(array_agg(distinct x order by x), '{}'::uuid[]) into new.asignados from unnest(new.asignados) x;

  -- Etiquetas: siempre del catálogo del tablero, sin repetir.
  if new.lista_id is not null then
    if exists (
      select 1 from unnest(new.etiqueta_ids) e (id)
      where not exists (
        select 1 from jsonb_array_elements(v_etiquetas) et where et->>'id' = e.id::text
      )
    ) then
      raise exception 'Una etiqueta no pertenece a este tablero.' using errcode = 'LL015';
    end if;
  end if;
  select coalesce(array_agg(distinct x order by x), '{}'::uuid[]) into new.etiqueta_ids from unnest(new.etiqueta_ids) x;

  -- Completada ⇔ lista de fin: lo decide la base, nunca el cliente.
  if new.lista_id is not null and v_completa then
    if new.completada_en is null then
      new.completada_en := now();
      new.completada_por := nullif(current_setting('app.usuario_id', true), '')::uuid;
    end if;
  else
    new.completada_en := null;
    new.completada_por := null;
  end if;

  -- Momento de la última actividad (el aviso «sin movimiento» se calcula aquí).
  if tg_op = 'INSERT' then
    new.ultima_actividad_en := now();
  elsif new.archivada_en is distinct from old.archivada_en
     or new.lista_id is distinct from old.lista_id
     or new.completada_en is distinct from old.completada_en
     or new.titulo is distinct from old.titulo
     or new.descripcion is distinct from old.descripcion
     or new.vence_en is distinct from old.vence_en
     or new.prioridad is distinct from old.prioridad
     or new.etiqueta_ids is distinct from old.etiqueta_ids
     or new.asignados is distinct from old.asignados then
    new.ultima_actividad_en := now();
  end if;

  return new;
end $$;

create trigger tareas_tarjetas_reglas before insert or update on tareas_tarjetas
  for each row execute function tareas_tarjetas_reglas();

-- =====================================================================
-- 7. Tarjeta: historial de actividad (AFTER)
-- =====================================================================
create or replace function tareas_tarjetas_despues() returns trigger
language plpgsql as $$
declare
  actor       uuid := nullif(current_setting('app.usuario_id', true), '')::uuid;
  campos      text[] := '{}';
begin
  if tg_op = 'DELETE' then
    return old;
  end if;

  if tg_op = 'INSERT' then
    insert into tareas_actividad (tarjeta_id, usuario_id, tipo, detalle)
    values (new.id, actor, 'creada', jsonb_build_object('lista_id', new.lista_id));
    return new;
  end if;

  -- UPDATE
  if old.archivada_en is null and new.archivada_en is not null then
    insert into tareas_actividad (tarjeta_id, usuario_id, tipo, detalle)
    values (new.id, actor, 'archivada', jsonb_build_object('motivo', new.archivada_motivo));
  elsif old.archivada_en is not null and new.archivada_en is null then
    insert into tareas_actividad (tarjeta_id, usuario_id, tipo, detalle)
    values (new.id, actor, 'restaurada', jsonb_build_object('lista_id', new.lista_id));
  elsif new.archivada_en is null and new.lista_id is distinct from old.lista_id then
    if new.completada_en is not null and old.completada_en is null then
      insert into tareas_actividad (tarjeta_id, usuario_id, tipo, detalle)
      values (new.id, actor, 'completada', jsonb_build_object('origen', old.lista_id, 'destino', new.lista_id));
    elsif old.completada_en is not null and new.completada_en is null then
      insert into tareas_actividad (tarjeta_id, usuario_id, tipo, detalle)
      values (new.id, actor, 'reabierta', jsonb_build_object('origen', old.lista_id, 'destino', new.lista_id));
    else
      insert into tareas_actividad (tarjeta_id, usuario_id, tipo, detalle)
      values (new.id, actor, 'movida', jsonb_build_object('origen', old.lista_id, 'destino', new.lista_id));
    end if;
  elsif new.archivada_en is null and new.completada_en is distinct from old.completada_en then
    -- La lista cambió de marca «completa» con tarjetas dentro.
    insert into tareas_actividad (tarjeta_id, usuario_id, tipo, detalle)
    values (new.id, actor, case when new.completada_en is not null then 'completada' else 'reabierta' end,
            jsonb_build_object('lista_id', new.lista_id, 'por_lista', true));
  elsif new.archivada_en is null then
    campos := array_remove(array[
      case when new.titulo is distinct from old.titulo then 'titulo' end,
      case when new.descripcion is distinct from old.descripcion then 'descripcion' end,
      case when new.vence_en is distinct from old.vence_en then 'vence_en' end,
      case when new.prioridad is distinct from old.prioridad then 'prioridad' end,
      case when new.etiqueta_ids is distinct from old.etiqueta_ids then 'etiquetas' end,
      case when new.asignados is distinct from old.asignados then 'responsables' end
    ], null);
    if cardinality(campos) > 0 then
      insert into tareas_actividad (tarjeta_id, usuario_id, tipo, detalle)
      values (new.id, actor, 'actualizada', jsonb_build_object('campos', to_jsonb(campos)));
    end if;
  end if;

  return new;
end $$;

create trigger tareas_tarjetas_despues after insert or update or delete on tareas_tarjetas
  for each row execute function tareas_tarjetas_despues();

-- =====================================================================
-- 8. Hijas: checklist y comentarios dejan rastro en el historial
-- =====================================================================
create or replace function tareas_hijo_despues() returns trigger
language plpgsql as $$
declare
  v_tarjeta uuid;
  v_tipo    text;
  v_detalle jsonb := '{}'::jsonb;
begin
  if tg_op = 'DELETE' then v_tarjeta := old.tarjeta_id; else v_tarjeta := new.tarjeta_id; end if;

  if tg_table_name = 'tareas_comentarios' then
    if tg_op = 'INSERT' then
      v_tipo := 'comentario'; v_detalle := jsonb_build_object('comentario_id', new.id);
    elsif tg_op = 'DELETE' then
      v_tipo := 'comentario_quitado'; v_detalle := jsonb_build_object('comentario_id', old.id);
    else
      return new; -- editar un comentario no deja rastro en el historial
    end if;
  else
    if tg_op = 'INSERT' then
      v_tipo := 'checklist_agregada'; v_detalle := jsonb_build_object('item_id', new.id);
    elsif tg_op = 'DELETE' then
      v_tipo := 'checklist_quitada'; v_detalle := jsonb_build_object('item_id', old.id);
    elsif new.hecho and not old.hecho then
      v_tipo := 'checklist_hecha'; v_detalle := jsonb_build_object('item_id', new.id);
    elsif old.hecho and not new.hecho then
      v_tipo := 'checklist_deshecha'; v_detalle := jsonb_build_object('item_id', new.id);
    else
      return new;
    end if;
  end if;

  if exists (select 1 from tareas_tarjetas where id = v_tarjeta) then
    insert into tareas_actividad (tarjeta_id, usuario_id, tipo, detalle)
    values (v_tarjeta, nullif(current_setting('app.usuario_id', true), '')::uuid, v_tipo, v_detalle);
    update tareas_tarjetas set ultima_actividad_en = now() where id = v_tarjeta;
  end if;
  return null;
end $$;

create trigger tareas_checklist_despues after insert or update or delete on tareas_checklist
  for each row execute function tareas_hijo_despues();
create trigger tareas_comentarios_despues after insert or update or delete on tareas_comentarios
  for each row execute function tareas_hijo_despues();

-- =====================================================================
-- 9. Listas: guarda + propagación de «completa»
-- =====================================================================
create or replace function tareas_listas_reglas() returns trigger
language plpgsql as $$
declare v_archivado timestamptz;
begin
  if tg_op = 'UPDATE' and new.tablero_id <> old.tablero_id then
    raise exception 'La lista no puede cambiar de tablero.' using errcode = 'LL015';
  end if;
  select archivado_en into v_archivado from tareas_tableros where id = new.tablero_id;
  if not found then
    raise exception 'El tablero no existe.' using errcode = 'LL015';
  end if;
  if tg_op = 'INSERT' and v_archivado is not null then
    raise exception 'El tablero está archivado.' using errcode = 'LL015';
  end if;
  return new;
end $$;

create trigger tareas_listas_reglas before insert or update on tareas_listas
  for each row execute function tareas_listas_reglas();

-- Marcar / desmarcar una lista como «de fin» se propaga a sus tarjetas
-- activas: el trigger de la tarjeta es el que pone o quita completada_en.
create or replace function tareas_listas_completa() returns trigger
language plpgsql as $$
begin
  update tareas_tarjetas set updated_at = now()
   where lista_id = new.id and archivada_en is null;
  return new;
end $$;

create trigger tareas_listas_completa after update of completa on tareas_listas
  for each row when (new.completa is distinct from old.completa)
  execute function tareas_listas_completa();

-- =====================================================================
-- 10. Tableros: guarda (sin roles: solo archivar antes de borrar)
-- =====================================================================
create or replace function tareas_tableros_guard() returns trigger
language plpgsql as $$
begin
  if tg_op = 'DELETE' then
    -- La cascada de borrar el proyecto no encuentra la fila: se permite.
    if not exists (select 1 from proyectos where id = old.proyecto_id) then
      return old;
    end if;
    if old.archivado_en is null then
      raise exception 'Archiva el tablero antes de eliminarlo.' using errcode = 'LL015';
    end if;
    return old;
  end if;
  if new.proyecto_id <> old.proyecto_id then
    raise exception 'El tablero no puede cambiar de proyecto.' using errcode = 'LL015';
  end if;
  if tg_op = 'UPDATE' and new.archivado_en is not null and old.archivado_en is null then
    new.archivado_por := nullif(current_setting('app.usuario_id', true), '')::uuid;
  end if;
  return new;
end $$;

create trigger tareas_tableros_guard before update or delete on tareas_tableros
  for each row execute function tareas_tableros_guard();

-- =====================================================================
-- 11. RPC de escritura
-- =====================================================================
-- Tablero nuevo con sus tres listas de arranque, en UNA transacción.
create or replace function tareas_crear_tablero(p_proyecto_id uuid, p_nombre text) returns uuid
language plpgsql as $$
declare v_id uuid;
begin
  insert into tareas_tableros (proyecto_id, nombre, created_by)
  values (p_proyecto_id, btrim(p_nombre), nullif(current_setting('app.usuario_id', true), '')::uuid)
  returning id into v_id;
  insert into tareas_listas (tablero_id, nombre, orden, completa, created_by)
  values (v_id, 'Por hacer', 1, false, nullif(current_setting('app.usuario_id', true), '')::uuid),
         (v_id, 'En curso', 2, false, nullif(current_setting('app.usuario_id', true), '')::uuid),
         (v_id, 'Hecho', 3, true, nullif(current_setting('app.usuario_id', true), '')::uuid);
  return v_id;
end $$;

-- Mueve y renumera las tarjetas de las listas indicadas:
--   p_listas = [{ lista_id, tarjetas: [id, …] }, …]
-- Lo enviado queda 1..n; lo no enviado conserva su lugar relativo al final.
create or replace function tareas_reordenar(p_tablero_id uuid, p_listas jsonb) returns void
language plpgsql as $$
declare
  item    jsonb;
  card    jsonb;
  v_lista uuid;
  v_pos   int;
begin
  if p_listas is null or jsonb_typeof(p_listas) <> 'array' or jsonb_array_length(p_listas) > 60 then
    raise exception 'Formato de listas inválido.' using errcode = 'LL015';
  end if;
  if not exists (select 1 from tareas_tableros where id = p_tablero_id) then
    raise exception 'Tablero no encontrado.' using errcode = 'LL015';
  end if;
  for item in select jsonb_array_elements(p_listas) loop
    v_lista := nullif(item->>'lista_id', '')::uuid;
    perform 1 from tareas_listas l where l.id = v_lista and l.tablero_id = p_tablero_id;
    if not found then
      raise exception 'Una de las listas no pertenece a este tablero.' using errcode = 'LL015';
    end if;
    v_pos := 0;
    for card in select jsonb_array_elements(coalesce(item->'tarjetas', '[]'::jsonb)) loop
      v_pos := v_pos + 1;
      update tareas_tarjetas
         set lista_id = v_lista, orden = v_pos, updated_at = now()
       where id = (card->>'id')::uuid and tablero_id = p_tablero_id and archivada_en is null;
      if not found then
        raise exception 'Una de las tarjetas no pertenece a este tablero.' using errcode = 'LL015';
      end if;
    end loop;
  end loop;
  for item in select jsonb_array_elements(p_listas) loop
    v_lista := nullif(item->>'lista_id', '')::uuid;
    with numeradas as (
      select c.id, row_number() over (order by c.orden, c.created_at) as nuevo
        from tareas_tarjetas c
       where c.lista_id = v_lista and c.tablero_id = p_tablero_id and c.archivada_en is null
    )
    update tareas_tarjetas t
       set orden = n.nuevo
      from numeradas n
     where t.id = n.id and t.orden <> n.nuevo;
  end loop;
end $$;

-- Elimina una lista ARCHIVANDO antes sus tarjetas activas (motivo «lista»).
create or replace function tareas_eliminar_lista(p_lista_id uuid) returns int
language plpgsql as $$
declare
  v_tablero uuid;
  v_n       int;
begin
  select l.tablero_id into v_tablero
    from tareas_listas l where l.id = p_lista_id;
  if v_tablero is null then
    raise exception 'Lista no encontrada.' using errcode = 'LL015';
  end if;
  if (select count(*) from tareas_listas where tablero_id = v_tablero) <= 1 then
    raise exception 'Un tablero necesita al menos una lista.' using errcode = 'LL015';
  end if;
  update tareas_tarjetas
     set archivada_en = now(), archivada_motivo = 'lista'
   where lista_id = p_lista_id and archivada_en is null;
  get diagnostics v_n = row_count;
  delete from tareas_listas where id = p_lista_id;
  return v_n;
end $$;

-- Archiva el tablero y, con motivo «tablero», sus tarjetas activas.
create or replace function tareas_archivar_tablero(p_tablero_id uuid) returns int
language plpgsql as $$
declare v_n int;
begin
  update tareas_tarjetas
     set archivada_en = now(), archivada_motivo = 'tablero'
   where tablero_id = p_tablero_id and archivada_en is null;
  get diagnostics v_n = row_count;
  update tareas_tableros
     set archivado_en = now(), archivado_por = nullif(current_setting('app.usuario_id', true), '')::uuid
   where id = p_tablero_id and archivado_en is null;
  return v_n;
end $$;

create or replace function tareas_restaurar_tablero(p_tablero_id uuid) returns void
language plpgsql as $$
begin
  update tareas_tableros set archivado_en = null where id = p_tablero_id and archivado_en is not null;
end $$;

-- Borra definitivamente lo archivado (todo o un solo tablero) y devuelve las
-- rutas de adjuntos que la web debe borrar del volumen de datos.
create or replace function tareas_vaciar_archivo(p_proyecto_id uuid, p_tablero_id uuid default null) returns jsonb
language plpgsql as $$
declare
  v_ids    uuid[];
  v_claves text[] := '{}';
  v_n      int;
begin
  if p_tablero_id is not null and not exists (
    select 1 from tareas_tableros t where t.id = p_tablero_id and t.proyecto_id = p_proyecto_id
  ) then
    raise exception 'El tablero no pertenece a este proyecto.' using errcode = 'LL015';
  end if;
  select array_agg(c.id) into v_ids
    from tareas_tarjetas c
   where c.proyecto_id = p_proyecto_id and c.archivada_en is not null
     and (p_tablero_id is null or c.tablero_id = p_tablero_id);
  if v_ids is null then
    return jsonb_build_object('eliminadas', 0, 'claves', '[]'::jsonb);
  end if;
  select coalesce(array_agg(a.clave), '{}') into v_claves
    from tareas_adjuntos a where a.tarjeta_id = any (v_ids);
  perform set_config('app.tareas_motivo', 'vaciado', true);
  delete from tareas_tarjetas where id = any (v_ids) and archivada_en is not null;
  get diagnostics v_n = row_count;
  return jsonb_build_object('eliminadas', v_n, 'claves', to_jsonb(v_claves));
end $$;

-- =====================================================================
-- 12. Mantenimiento (lo llama el worker). La política vive en
--     ajustes_generales, clave 'tablero_politica':
--     {"dias_archivar": 7|null, "dias_purgar": 365|null}
-- =====================================================================
create or replace function tareas_mantenimiento(p_lote int default 500) returns jsonb
language plpgsql as $$
declare
  v_politica jsonb;
  v_dias_archivar int;
  v_dias_purgar   int;
  v_arch int := 0;
  v_purg int := 0;
  v_n    int;
  v_claves text[] := '{}';
begin
  select coalesce(
    (select valor from ajustes_generales where clave = 'tablero_politica'),
    '{"dias_archivar":7,"dias_purgar":365}'::jsonb
  ) into v_politica;
  v_dias_archivar := case
    when v_politica -> 'dias_archivar' = 'null'::jsonb then null
    when v_politica ->> 'dias_archivar' ~ '^[0-9]{1,5}$' then (v_politica ->> 'dias_archivar')::int
    else 7 end;
  v_dias_purgar := case
    when v_politica -> 'dias_purgar' = 'null'::jsonb then null
    when v_politica ->> 'dias_purgar' ~ '^[0-9]{1,5}$' then (v_politica ->> 'dias_purgar')::int
    else 365 end;

  -- 1) Archivar completadas viejas con motivo «auto».
  if v_dias_archivar is not null then
    update tareas_tarjetas
       set archivada_en = now(), archivada_motivo = 'auto', updated_at = now()
     where id in (
       select id from tareas_tarjetas
        where completada_en is not null and archivada_en is null
          and completada_en <= now() - make_interval(days => v_dias_archivar)
        order by completada_en
        limit greatest(coalesce(p_lote, 500), 1)
     );
    get diagnostics v_n = row_count;
    v_arch := v_n;
  end if;

  -- 2) Purgar archivadas viejas con todo su contenido.
  if v_dias_purgar is not null then
    perform set_config('app.tareas_motivo', 'purga', true);
    select coalesce(array_agg(a.clave), '{}') into v_claves
      from tareas_adjuntos a
     where a.tarjeta_id in (
       select id from tareas_tarjetas
        where archivada_en is not null and archivada_en <= now() - make_interval(days => v_dias_purgar)
        order by archivada_en
        limit greatest(coalesce(p_lote, 500), 1)
     );
    delete from tareas_tarjetas
     where id in (
       select id from tareas_tarjetas
        where archivada_en is not null and archivada_en <= now() - make_interval(days => v_dias_purgar)
        order by archivada_en
        limit greatest(coalesce(p_lote, 500), 1)
     );
    get diagnostics v_n = row_count;
    v_purg := v_n;
  end if;

  return jsonb_build_object('archivadas', v_arch, 'purgadas', v_purg, 'claves', to_jsonb(v_claves));
end $$;

-- =====================================================================
-- 13. RPC de lectura
-- =====================================================================
create or replace function tareas_listar_tableros(p_proyecto_id uuid, p_incluir_archivados boolean default false)
returns jsonb
language sql stable as $$
  select jsonb_build_object(
    'tableros', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', t.id, 'nombre', t.nombre, 'descripcion', t.descripcion, 'etiquetas', t.etiquetas,
               'archivado_en', t.archivado_en,
               'total', (select count(*) from tareas_tarjetas c
                          where c.tablero_id = t.id and c.archivada_en is null),
               'vencidas', (select count(*) from tareas_tarjetas c
                             where c.tablero_id = t.id and c.archivada_en is null and c.vence_en < now())
             ) order by t.nombre)
      from tareas_tableros t
     where t.proyecto_id = p_proyecto_id and (p_incluir_archivados or t.archivado_en is null)
    ), '[]'::jsonb),
    'archivadas', (select count(*) from tareas_tarjetas c
                    where c.proyecto_id = p_proyecto_id and c.archivada_en is not null)
  );
$$;

create or replace function tareas_cargar_tablero(p_tablero_id uuid) returns jsonb
language sql stable as $$
  select jsonb_build_object(
    'id', t.id,
    'proyecto_id', t.proyecto_id,
    'nombre', t.nombre,
    'descripcion', t.descripcion,
    'etiquetas', t.etiquetas,
    'archivado_en', t.archivado_en,
    'listas', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', l.id, 'nombre', l.nombre, 'orden', l.orden, 'completa', l.completa, 'tarjetas', l.tarjetas
             ) order by l.orden, l.creada)
      from (
        select ls.id, ls.nombre, ls.orden, ls.completa, ls.created_at as creada,
               coalesce((
                 select jsonb_agg(jsonb_build_object(
                          'id', c.id, 'lista_id', c.lista_id, 'titulo', c.titulo, 'descripcion', c.descripcion,
                          'orden', c.orden, 'vence_en', c.vence_en, 'prioridad', c.prioridad,
                          'etiqueta_ids', c.etiqueta_ids, 'asignados', c.asignados,
                          'completada_en', c.completada_en, 'ultima_actividad_en', c.ultima_actividad_en,
                          'created_at', c.created_at, 'created_by', c.created_by, 'creador', c.creador,
                          'checklist_total', c.checklist_total, 'checklist_hechos', c.checklist_hechos,
                          'comentarios', c.comentarios, 'adjuntos', c.adjuntos
                        ) order by c.orden, c.creada)
                 from (
                   select c.*,
                          (select u.nombre from usuarios u where u.id = c.created_by) as creador,
                          (select count(*) from tareas_checklist k where k.tarjeta_id = c.id) as checklist_total,
                          (select count(*) from tareas_checklist k where k.tarjeta_id = c.id and k.hecho) as checklist_hechos,
                          (select count(*) from tareas_comentarios m where m.tarjeta_id = c.id) as comentarios,
                          (select count(*) from tareas_adjuntos a where a.tarjeta_id = c.id) as adjuntos,
                          c.created_at as creada
                     from tareas_tarjetas c
                    where c.lista_id = ls.id and c.archivada_en is null
                    order by c.orden, c.created_at
                    limit 2000
                 ) c
               ), '[]'::jsonb) as tarjetas
          from tareas_listas ls
         where ls.tablero_id = t.id
      ) l
    ), '[]'::jsonb)
  )
  from tareas_tableros t
 where t.id = p_tablero_id;
$$;

create or replace function tareas_cargar_tarjeta(p_tarjeta_id uuid) returns jsonb
language sql stable as $$
  select jsonb_build_object(
    'tablero', jsonb_build_object('id', t.id, 'nombre', t.nombre, 'etiquetas', t.etiquetas,
                                  'archivado_en', t.archivado_en),
    'listas', coalesce((
      select jsonb_agg(jsonb_build_object('id', l.id, 'nombre', l.nombre, 'orden', l.orden, 'completa', l.completa)
                       order by l.orden, l.created_at)
        from tareas_listas l where l.tablero_id = t.id
    ), '[]'::jsonb),
    'tarjeta', jsonb_build_object(
      'id', c.id, 'proyecto_id', c.proyecto_id, 'tablero_id', c.tablero_id, 'lista_id', c.lista_id,
      'titulo', c.titulo, 'descripcion', c.descripcion, 'orden', c.orden,
      'vence_en', c.vence_en, 'prioridad', c.prioridad, 'etiqueta_ids', c.etiqueta_ids, 'asignados', c.asignados,
      'completada_en', c.completada_en, 'archivada_en', c.archivada_en, 'archivada_motivo', c.archivada_motivo,
      'created_at', c.created_at, 'created_by', c.created_by,
      'creador', (select u.nombre from usuarios u where u.id = c.created_by),
      'checklist', coalesce((
        select jsonb_agg(jsonb_build_object('id', k.id, 'titulo', k.titulo, 'hecho', k.hecho,
                                            'hecho_en', k.hecho_en, 'creado_en', k.created_at)
                         order by k.orden, k.created_at)
          from tareas_checklist k where k.tarjeta_id = c.id
      ), '[]'::jsonb),
      'comentarios', coalesce((
        select jsonb_agg(jsonb_build_object('id', m.id, 'texto', m.texto, 'autor_id', m.autor_id,
                                            'autor', (select u.nombre from usuarios u where u.id = m.autor_id),
                                            'editado_en', m.editado_en, 'creado_en', m.created_at)
                         order by m.created_at)
          from tareas_comentarios m where m.tarjeta_id = c.id
      ), '[]'::jsonb),
      'adjuntos', coalesce((
        select jsonb_agg(jsonb_build_object('id', a.id, 'nombre', a.nombre, 'tipo', a.tipo,
                                            'tamano_bytes', a.tamano_bytes, 'creado_en', a.created_at)
                         order by a.created_at)
          from tareas_adjuntos a where a.tarjeta_id = c.id
      ), '[]'::jsonb),
      'actividad', coalesce((
        select jsonb_agg(jsonb_build_object('id', x.id, 'tipo', x.tipo, 'detalle', x.detalle,
                                            'usuario_id', x.usuario_id,
                                            'usuario', (select u.nombre from usuarios u where u.id = x.usuario_id),
                                            'creado_en', x.creado_en)
                         order by x.creado_en desc)
          from (select g.* from tareas_actividad g
                 where g.tarjeta_id = c.id order by g.creado_en desc limit 50) x
      ), '[]'::jsonb)
    )
  )
  from tareas_tarjetas c
  join tareas_tableros t on t.id = c.tablero_id
 where c.id = p_tarjeta_id;
$$;

create or replace function tareas_listar_archivo(p_proyecto_id uuid, p_busqueda text default '', p_limite int default 100)
returns jsonb
language sql stable as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', x.id, 'titulo', x.titulo, 'tablero_id', x.tablero_id, 'tablero', x.tablero_nombre,
           'lista_id', x.lista_id, 'archivada_en', x.archivada_en, 'archivada_motivo', x.archivada_motivo,
           'completada_en', x.completada_en, 'prioridad', x.prioridad, 'etiqueta_ids', x.etiqueta_ids,
           'asignados', x.asignados, 'vence_en', x.vence_en, 'adjuntos', x.adjuntos
         ) order by x.archivada_en desc), '[]'::jsonb)
  from (
    select c.*, t.nombre as tablero_nombre,
           (select count(*) from tareas_adjuntos a where a.tarjeta_id = c.id) as adjuntos
      from tareas_tarjetas c
      join tareas_tableros t on t.id = c.tablero_id
     where c.proyecto_id = p_proyecto_id and c.archivada_en is not null
       and (btrim(coalesce(p_busqueda, '')) = '' or c.titulo ilike '%' || btrim(p_busqueda) || '%')
     order by c.archivada_en desc
     limit least(greatest(coalesce(p_limite, 100), 1), 500)
  ) x;
$$;
