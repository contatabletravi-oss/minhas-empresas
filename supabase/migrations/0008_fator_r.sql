-- =====================================================================
-- Central Contábil — Migration 0008: Fator R (acompanhamento)
-- Pode ser executada mais de uma vez sem problema.
-- O sistema só guarda os valores mensais e calcula a razão folha / receita.
-- A janela de 12 meses e o limite são definidos no aplicativo (e o limite é configurável).
-- =====================================================================

-- Empresas acompanhadas no Fator R
alter table public.companies add column if not exists fator_r boolean not null default false;

-- Parâmetros do ambiente
create table if not exists public.workspace_settings (
  workspace_id uuid primary key references public.workspaces(id) on delete cascade,
  fator_r_limite numeric(5,2) not null default 28.00 check (fator_r_limite > 0 and fator_r_limite <= 100),
  fator_r_fonte text,
  updated_by uuid references auth.users(id) default auth.uid(),
  updated_at timestamptz not null default now()
);
alter table public.workspace_settings enable row level security;
drop policy if exists wset_sel on public.workspace_settings;
drop policy if exists wset_ins on public.workspace_settings;
drop policy if exists wset_upd on public.workspace_settings;
create policy wset_sel on public.workspace_settings for select using (public.is_member(workspace_id));
create policy wset_ins on public.workspace_settings for insert with check (public.has_role(workspace_id, array['administrador','contador']));
create policy wset_upd on public.workspace_settings for update using (public.has_role(workspace_id, array['administrador','contador']));
drop trigger if exists trg_workspace_settings_upd on public.workspace_settings;
create trigger trg_workspace_settings_upd before update on public.workspace_settings for each row execute function public.set_updated_at();

-- Movimentos mensais: receita bruta e componentes da folha
create table if not exists public.fator_r_movimentos (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  company_id uuid not null references public.companies(id) on delete cascade,
  competencia date not null check (extract(day from competencia) = 1),       -- sempre o dia 1 do mês
  receita_bruta numeric(14,2) not null default 0 check (receita_bruta >= 0),
  salarios numeric(14,2) not null default 0 check (salarios >= 0),            -- salários e 13º
  pro_labore numeric(14,2) not null default 0 check (pro_labore >= 0),
  autonomos numeric(14,2) not null default 0 check (autonomos >= 0),          -- autônomos pessoa física
  encargos numeric(14,2) not null default 0 check (encargos >= 0),            -- FGTS e INSS patronal recolhidos
  observacoes text,
  created_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, company_id, competencia)
);
create index if not exists fator_r_mov_empresa on public.fator_r_movimentos (company_id, competencia desc);
drop trigger if exists trg_fator_r_movimentos_upd on public.fator_r_movimentos;
create trigger trg_fator_r_movimentos_upd before update on public.fator_r_movimentos for each row execute function public.set_updated_at();

alter table public.fator_r_movimentos enable row level security;
drop policy if exists frm_sel on public.fator_r_movimentos;
drop policy if exists frm_ins on public.fator_r_movimentos;
drop policy if exists frm_upd on public.fator_r_movimentos;
drop policy if exists frm_del on public.fator_r_movimentos;
create policy frm_sel on public.fator_r_movimentos for select using (public.is_member(workspace_id));
create policy frm_ins on public.fator_r_movimentos for insert with check (public.has_role(workspace_id, array['administrador','contador','fiscal']));
create policy frm_upd on public.fator_r_movimentos for update using (public.has_role(workspace_id, array['administrador','contador','fiscal']))
  with check (public.has_role(workspace_id, array['administrador','contador','fiscal']));
create policy frm_del on public.fator_r_movimentos for delete using (public.has_role(workspace_id, array['administrador','contador']));

-- Somas da janela informada (SECURITY INVOKER: respeita o RLS). O aplicativo define a janela.
create or replace function public.fator_r_calcular(p_ws uuid, p_inicio date, p_fim date)
returns table(company_id uuid, razao_social text, regime text, acompanhar boolean, data_inicio_atividades date,
              meses_informados int, folha numeric, receita numeric)
language sql stable as $$
  select c.id, c.razao_social, c.regime_tributario, c.fator_r, c.data_inicio_atividades,
         count(m.id)::int,
         coalesce(sum(m.salarios + m.pro_labore + m.autonomos + m.encargos), 0),
         coalesce(sum(m.receita_bruta), 0)
  from public.companies c
  left join public.fator_r_movimentos m on m.company_id = c.id and m.competencia between p_inicio and p_fim
  where c.workspace_id = p_ws and c.ativa and (c.fator_r or c.regime_tributario = 'simples_nacional')
  group by c.id, c.razao_social, c.regime_tributario, c.fator_r, c.data_inicio_atividades
  order by c.razao_social
$$;
grant execute on function public.fator_r_calcular(uuid, date, date) to authenticated;
