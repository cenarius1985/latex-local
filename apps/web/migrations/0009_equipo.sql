-- 0009_equipo — miembros del proyecto para la instalación compartida (Etapa 7).
-- Roles de proyecto, no de la instalación: el líder aprueba y fusiona, el
-- miembro trabaja en su rama. No hay empresas ni roles de plataforma.
create table if not exists proyecto_miembros (
  proyecto_id uuid not null references proyectos(id) on delete cascade,
  usuario_id uuid not null references usuarios(id) on delete cascade,
  rol text not null default 'miembro' check (rol in ('lider', 'miembro')),
  creado_en timestamptz not null default now(),
  primary key (proyecto_id, usuario_id)
);

-- Al crear un proyecto, su creador es el líder (disparador único por proyecto).
create or replace function proyecto_miembros_lider() returns trigger
language plpgsql as $$
begin
  insert into proyecto_miembros (proyecto_id, usuario_id, rol)
  values (new.id, nullif(current_setting('app.usuario_id', true), '')::uuid, 'lider')
  on conflict do nothing;
  return new;
end $$;

create trigger proyecto_miembros_lider after insert on proyectos
  for each row execute function proyecto_miembros_lider();
