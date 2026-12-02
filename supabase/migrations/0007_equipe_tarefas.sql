-- =====================================================================
-- Central Contábil — Migration 0007: equipe, convites e tarefas (Etapa 8)
-- Pode ser executada mais de uma vez sem problema.
-- =====================================================================

-- ---------- Ambiente atual do usuário (versão definitiva; prefere o ambiente escolhido) ----------
create or replace function public.meu_workspace()
returns table(id uuid, nome text, perfil text)
language sql stable security definer set search_path = public as $$
  select w.id, w.nome, m.perfil
  from workspace_members m join workspaces w on w.id = m.workspace_id
  where m.user_id = auth.uid() and m.ativo
  order by (w.id = (select up.workspace_id from user_preferences up where up.user_id = auth.uid())) desc nulls last, m.created_at
  limit 1
$$;

create or replace function public.meus_workspaces()
returns table(id uuid, nome text, perfil text)
language sql stable security definer set search_path = public as $$
  select w.id, w.nome, m.perfil
  from workspace_members m join workspaces w on w.id = m.workspace_id
  where m.user_id = auth.uid() and m.ativo order by w.nome
$$;

create or replace function public.trocar_workspace(p_ws uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_member(p_ws) then raise exception 'Você não pertence a este ambiente.' using errcode = '42501'; end if;
  insert into user_preferences (user_id, workspace_id) values (auth.uid(), p_ws)
  on conflict (user_id) do update set workspace_id = excluded.workspace_id;
end $$;

-- ---------- Equipe ----------
create or replace function public.listar_equipe(p_ws uuid)
returns table(membro_id uuid, user_id uuid, email text, perfil text, ativo boolean, created_at timestamptz)
language sql stable security definer set search_path = public, auth as $$
  select m.id, m.user_id, u.email::text, m.perfil, m.ativo, m.created_at
  from workspace_members m join auth.users u on u.id = m.user_id
  where m.workspace_id = p_ws and public.is_member(p_ws)
  order by m.ativo desc, u.email
$$;

-- Nunca deixa o ambiente sem administrador ativo
create or replace function public.guard_ultimo_admin() returns trigger
language plpgsql security definer set search_path = public as $$
declare restantes int;
begin
  if old.perfil = 'administrador' and old.ativo
     and (tg_op = 'DELETE' or new.perfil <> 'administrador' or not new.ativo) then
    select count(*) into restantes from workspace_members
     where workspace_id = old.workspace_id and perfil = 'administrador' and ativo and id <> old.id;
    if restantes = 0 then
      raise exception 'O ambiente precisa ter ao menos um administrador ativo.';
    end if;
  end if;
  return coalesce(new, old);
end $$;
drop trigger if exists trg_guard_ultimo_admin on public.workspace_members;
create trigger trg_guard_ultimo_admin before update or delete on public.workspace_members
  for each row execute function public.guard_ultimo_admin();

-- ---------- Convites (sem expor a chave Service Role: a pessoa cria a conta e aceita o convite) ----------
create table if not exists public.workspace_invites (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  email text not null check (email = lower(email) and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  perfil text not null check (perfil in ('administrador','contador','fiscal','departamento_pessoal','auxiliar')),
  status text not null default 'pendente' check (status in ('pendente','aceito','cancelado')),
  invited_by uuid references auth.users(id) default auth.uid(),
  accepted_by uuid references auth.users(id),
  accepted_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index if not exists workspace_invites_pendente_uk on public.workspace_invites (workspace_id, email) where status = 'pendente';
alter table public.workspace_invites enable row level security;
drop policy if exists inv_sel on public.workspace_invites;
drop policy if exists inv_ins on public.workspace_invites;
drop policy if exists inv_upd on public.workspace_invites;
create policy inv_sel on public.workspace_invites for select using (public.has_role(workspace_id, array['administrador']));
create policy inv_ins on public.workspace_invites for insert with check (public.has_role(workspace_id, array['administrador']));
create policy inv_upd on public.workspace_invites for update using (public.has_role(workspace_id, array['administrador']));

create or replace function public.meus_convites()
returns table(id uuid, workspace_id uuid, workspace_nome text, perfil text)
language sql stable security definer set search_path = public as $$
  select i.id, i.workspace_id, w.nome, i.perfil
  from workspace_invites i join workspaces w on w.id = i.workspace_id
  where i.status = 'pendente' and i.email = lower(coalesce(auth.jwt() ->> 'email', ''))
$$;

create or replace function public.aceitar_convite(p_id uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare i public.workspace_invites;
begin
  select * into i from public.workspace_invites
   where id = p_id and status = 'pendente' and email = lower(coalesce(auth.jwt() ->> 'email', '')) for update;
  if not found then raise exception 'Convite não encontrado ou já utilizado.'; end if;
  insert into public.workspace_members (workspace_id, user_id, perfil, ativo)
  values (i.workspace_id, auth.uid(), i.perfil, true)
  on conflict (workspace_id, user_id) do update set perfil = excluded.perfil, ativo = true;
  update public.workspace_invites set status = 'aceito', accepted_by = auth.uid(), accepted_at = now() where id = i.id;
  insert into public.user_preferences (user_id, workspace_id) values (auth.uid(), i.workspace_id)
  on conflict (user_id) do update set workspace_id = excluded.workspace_id;
  return i.workspace_id;
end $$;

create or replace function public.recusar_convite(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.workspace_invites set status = 'cancelado'
   where id = p_id and status = 'pendente' and email = lower(coalesce(auth.jwt() ->> 'email', ''));
end $$;

-- ---------- Tarefas: auxiliar vê e atualiza só as suas ----------
drop policy if exists tasks_sel on public.tasks;
create policy tasks_sel on public.tasks for select using (
  public.is_member(workspace_id)
  and (public.has_role(workspace_id, array['administrador','contador','fiscal']) or responsavel_id = auth.uid()));

create or replace function public.guard_tarefa() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- quem não é gestor só altera o andamento (situação e data de conclusão) das próprias tarefas
  if auth.uid() is not null and not public.has_role(new.workspace_id, array['administrador','contador','fiscal']) then
    if (to_jsonb(new) - 'status' - 'data_conclusao' - 'updated_at') is distinct from (to_jsonb(old) - 'status' - 'data_conclusao' - 'updated_at') then
      raise exception 'Seu perfil só pode alterar o andamento das tarefas atribuídas a você.' using errcode = '42501';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists trg_guard_tarefa on public.tasks;
create trigger trg_guard_tarefa before update on public.tasks for each row execute function public.guard_tarefa();

-- ---------- Permissões das funções ----------
grant execute on function public.meu_workspace() to authenticated;
grant execute on function public.meus_workspaces() to authenticated;
grant execute on function public.trocar_workspace(uuid) to authenticated;
grant execute on function public.listar_equipe(uuid) to authenticated;
grant execute on function public.meus_convites() to authenticated;
grant execute on function public.aceitar_convite(uuid) to authenticated;
grant execute on function public.recusar_convite(uuid) to authenticated;
