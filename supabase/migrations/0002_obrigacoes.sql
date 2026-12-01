-- =====================================================================
-- Central Contábil — Migration 0002: obrigações (Etapa 3)
-- Pode ser executada mais de uma vez sem problema.
-- =====================================================================

-- Permissões básicas da API (o RLS continua decidindo o acesso a cada linha)
grant usage on schema public to authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant execute on all functions in schema public to authenticated;
alter default privileges in schema public grant select, insert, update, delete on tables to authenticated;
alter default privileges in schema public grant execute on functions to authenticated;

-- Prazo de vencimento descrito livremente no catálogo (regras automáticas vêm na Etapa 4)
alter table public.obligation_types add column if not exists prazo_vencimento text;

-- Membros do ambiente (e-mail e perfil) para escolher o responsável
create or replace function public.listar_membros(p_ws uuid)
returns table(user_id uuid, email text, perfil text)
language sql stable security definer set search_path = public, auth as $$
  select m.user_id, u.email::text, m.perfil
  from workspace_members m join auth.users u on u.id = m.user_id
  where m.workspace_id = p_ws and m.ativo and public.is_member(p_ws)
  order by u.email
$$;
grant execute on function public.listar_membros(uuid) to authenticated;
