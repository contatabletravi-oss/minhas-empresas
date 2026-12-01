-- =====================================================================
-- Central Contábil — Migration 0001: fundação (tabelas, RLS, storage)
-- Execute no SQL Editor do Supabase ou com `supabase db push`.
-- =====================================================================
create extension if not exists pgcrypto;

create or replace function public.set_updated_at() returns trigger
language plpgsql as $$ begin new.updated_at = now(); return new; end $$;

-- ---------- Workspaces e membros ----------
create table public.workspaces (
  id uuid primary key default gen_random_uuid(),
  nome text not null check (length(trim(nome)) >= 2),
  criado_por uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.workspace_members (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  perfil text not null check (perfil in ('administrador','contador','fiscal','departamento_pessoal','auxiliar')),
  ativo boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, user_id)
);
create index on public.workspace_members (user_id);

create table public.user_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  workspace_id uuid references public.workspaces(id) on delete set null,
  tema text not null default 'claro' check (tema in ('claro','escuro')),
  menu_recolhido boolean not null default false,
  dias_antecedencia int[] not null default '{0,1,3,7}',
  updated_at timestamptz not null default now()
);

-- Helpers de autorização (security definer evita recursão de RLS)
create or replace function public.is_member(ws uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from workspace_members
                 where workspace_id = ws and user_id = auth.uid() and ativo);
$$;

create or replace function public.has_role(ws uuid, perfis text[]) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from workspace_members
                 where workspace_id = ws and user_id = auth.uid() and ativo and perfil = any(perfis));
$$;

-- Cria o primeiro workspace do usuário e o torna administrador
create or replace function public.criar_workspace(p_nome text) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if auth.uid() is null then raise exception 'Não autenticado'; end if;
  insert into workspaces (nome, criado_por) values (trim(p_nome), auth.uid()) returning id into v_id;
  insert into workspace_members (workspace_id, user_id, perfil) values (v_id, auth.uid(), 'administrador');
  insert into user_preferences (user_id, workspace_id) values (auth.uid(), v_id)
    on conflict (user_id) do update set workspace_id = excluded.workspace_id;
  return v_id;
end $$;

-- ---------- Empresas ----------
create table public.companies (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  razao_social text not null,
  nome_fantasia text,
  cnpj text not null check (cnpj ~ '^\d{14}$'),          -- somente dígitos
  inscricao_estadual text,
  inscricao_municipal text,
  endereco jsonb not null default '{}'::jsonb,
  municipio text, estado char(2), cep text, telefone text, email text,
  regime_tributario text check (regime_tributario in ('simples_nacional','lucro_presumido','lucro_real','mei')),
  cnae_principal text, cnaes_secundarios text[] not null default '{}',
  atividade_economica text, data_inicio_atividades date, situacao_cadastral text,
  particularidades_tributarias text,
  possui_funcionarios boolean, possui_inscricao_estadual boolean, contribuinte_icms boolean,
  operacoes_interestaduais boolean, possui_retencoes boolean,
  observacoes text,
  ativa boolean not null default true,
  created_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, cnpj)
);
create index on public.companies (workspace_id, ativa);
create index on public.companies (workspace_id, regime_tributario);

-- ---------- Catálogo e regras ----------
create table public.obligation_types (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  nome text not null,
  descricao text,
  departamento text not null default 'fiscal',
  periodicidade text not null check (periodicidade in ('diaria','semanal','mensal','trimestral','semestral','anual','personalizada')),
  regimes_aplicaveis text[] not null default '{}',
  estados_aplicaveis text[] not null default '{}',
  atividades_aplicaveis text[] not null default '{}',
  fonte_normativa text,
  vigencia_inicio date, vigencia_fim date,
  ativo boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (workspace_id, nome)
);

create table public.obligation_rules (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  obligation_type_id uuid not null references public.obligation_types(id) on delete cascade,
  regras_elegibilidade jsonb not null default '{}'::jsonb,   -- definidas pelo usuário; nada é presumido
  regra_vencimento jsonb not null default '{}'::jsonb,       -- ex.: {"tipo":"dia_do_mes","dia":20,"mes_offset":1}
  vigencia_inicio date, vigencia_fim date,
  fonte_normativa text,
  ativa boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.obligation_rules (workspace_id, obligation_type_id);

-- ---------- Obrigações ----------
create table public.obligations (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  company_id uuid not null references public.companies(id) on delete restrict,
  obligation_type_id uuid references public.obligation_types(id) on delete set null,
  rule_id uuid references public.obligation_rules(id) on delete set null,
  titulo text,
  departamento text not null default 'fiscal',
  competencia date,                                  -- sempre o 1º dia do mês de competência
  data_vencimento date not null,
  data_conclusao date, data_transmissao date, numero_recibo text,
  responsavel_id uuid references auth.users(id),
  status text not null default 'pendente' check (status in
    ('pendente','em_andamento','aguardando_documentacao','aguardando_cliente','transmitida','concluida','dispensada','atrasada')),
  observacoes text,
  chave_evento text,                                 -- impede duplicidade (empresa+tipo+competência)
  cancelada boolean not null default false,
  created_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index obligations_evento_uk on public.obligations (workspace_id, chave_evento) where chave_evento is not null;
create index on public.obligations (workspace_id, data_vencimento);
create index on public.obligations (workspace_id, status);
create index on public.obligations (company_id);
create index on public.obligations (responsavel_id);

-- Visão com status "atrasada" calculado automaticamente
create view public.obligations_view with (security_invoker = true) as
select o.*,
  case when o.status in ('transmitida','concluida','dispensada') then o.status
       when o.data_vencimento < current_date then 'atrasada'
       else o.status end as status_efetivo
from public.obligations o
where not o.cancelada;

create table public.obligation_history (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  obligation_id uuid not null references public.obligations(id) on delete cascade,
  operacao text not null,
  dados_anteriores jsonb, dados_novos jsonb,
  user_id uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now()
);
create index on public.obligation_history (obligation_id, created_at desc);

create or replace function public.log_obligation() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into obligation_history (workspace_id, obligation_id, operacao, dados_anteriores, dados_novos)
  values (new.workspace_id, new.id, tg_op,
          case when tg_op = 'UPDATE' then to_jsonb(old) end, to_jsonb(new));
  return new;
end $$;
create trigger trg_obligations_history after insert or update on public.obligations
  for each row execute function public.log_obligation();

-- ---------- Documentos, guias, tarefas, notificações ----------
create table public.documents (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  company_id uuid references public.companies(id) on delete set null,
  obligation_id uuid references public.obligations(id) on delete set null,
  nome text not null,
  tipo text not null,
  competencia date,
  storage_path text not null unique,                 -- <workspace_id>/<arquivo> no bucket privado
  tamanho_bytes bigint, mime_type text,
  enviado_por uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.documents (workspace_id, company_id);

create table public.tax_guides (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  company_id uuid not null references public.companies(id) on delete restrict,
  obligation_id uuid references public.obligations(id) on delete set null,
  tipo_imposto text not null,
  competencia date not null,
  valor numeric(14,2) check (valor >= 0),
  data_apuracao date, data_vencimento date, data_pagamento date,
  status text not null default 'a_apurar' check (status in
    ('a_apurar','apurado','guia_emitida','aguardando_pagamento','pago','vencido','cancelado')),
  numero_guia text,
  documento_guia_id uuid references public.documents(id) on delete set null,
  comprovante_id uuid references public.documents(id) on delete set null,
  created_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.tax_guides (workspace_id, company_id, competencia);

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  titulo text not null, descricao text,
  company_id uuid references public.companies(id) on delete set null,
  obligation_id uuid references public.obligations(id) on delete set null,
  responsavel_id uuid references auth.users(id),
  prioridade text not null default 'media' check (prioridade in ('baixa','media','alta','urgente')),
  prazo date,
  status text not null default 'pendente' check (status in ('pendente','em_andamento','concluida','cancelada')),
  data_conclusao date,
  created_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.tasks (workspace_id, status, prazo);
create index on public.tasks (responsavel_id);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  tipo text not null, titulo text not null, mensagem text,
  obligation_id uuid references public.obligations(id) on delete cascade,
  chave_dedup text,                                  -- evita alertas duplicados
  lida boolean not null default false,
  canal text not null default 'app',                 -- preparado para e-mail e outros canais
  created_at timestamptz not null default now(),
  unique (user_id, chave_dedup)
);
create index on public.notifications (user_id, lida, created_at desc);

-- ---------- Triggers updated_at ----------
do $$ declare t text; begin
  foreach t in array array['workspaces','workspace_members','companies','obligation_types','obligation_rules',
                           'obligations','tax_guides','tasks','documents','user_preferences'] loop
    execute format('create trigger trg_%1$s_upd before update on public.%1$s for each row execute function public.set_updated_at()', t);
  end loop; end $$;

-- ---------- RLS ----------
do $$ declare t text; begin
  foreach t in array array['workspaces','workspace_members','companies','obligation_types','obligation_rules',
     'obligations','obligation_history','tax_guides','tasks','documents','notifications','user_preferences'] loop
    execute format('alter table public.%I enable row level security', t);
  end loop; end $$;

create policy ws_select on public.workspaces for select using (public.is_member(id));
create policy ws_update on public.workspaces for update using (public.has_role(id, array['administrador']));
create policy wm_select on public.workspace_members for select using (public.is_member(workspace_id));
create policy wm_insert on public.workspace_members for insert with check (public.has_role(workspace_id, array['administrador']));
create policy wm_update on public.workspace_members for update using (public.has_role(workspace_id, array['administrador']));
create policy wm_delete on public.workspace_members for delete using (public.has_role(workspace_id, array['administrador']));

-- Leitura para membros; escrita por perfil; exclusão só por administrador
do $$ declare r record; begin
  for r in select * from (values
    ('companies',        array['administrador','contador']),
    ('obligation_types', array['administrador','contador']),
    ('obligation_rules', array['administrador','contador']),
    ('obligations',      array['administrador','contador','fiscal']),
    ('tax_guides',       array['administrador','contador','fiscal']),
    ('documents',        array['administrador','contador','fiscal'])
  ) as v(tabela, perfis) loop
    execute format('create policy %1$s_sel on public.%1$s for select using (public.is_member(workspace_id))', r.tabela);
    execute format('create policy %1$s_ins on public.%1$s for insert with check (public.has_role(workspace_id, %2$L))', r.tabela, r.perfis);
    execute format('create policy %1$s_upd on public.%1$s for update using (public.has_role(workspace_id, %2$L)) with check (public.has_role(workspace_id, %2$L))', r.tabela, r.perfis);
    execute format('create policy %1$s_del on public.%1$s for delete using (public.has_role(workspace_id, array[''administrador'']))', r.tabela);
  end loop; end $$;

create policy hist_sel on public.obligation_history for select using (public.is_member(workspace_id));

create policy tasks_sel on public.tasks for select using (public.is_member(workspace_id));
create policy tasks_ins on public.tasks for insert with check (public.has_role(workspace_id, array['administrador','contador','fiscal']));
create policy tasks_upd on public.tasks for update using (
  public.has_role(workspace_id, array['administrador','contador','fiscal']) or responsavel_id = auth.uid());
create policy tasks_del on public.tasks for delete using (public.has_role(workspace_id, array['administrador','contador']));

create policy notif_sel on public.notifications for select using (user_id = auth.uid() and public.is_member(workspace_id));
create policy notif_upd on public.notifications for update using (user_id = auth.uid());
create policy pref_all on public.user_preferences for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ---------- Storage privado (caminho: <workspace_id>/...) ----------
insert into storage.buckets (id, name, public) values ('documentos', 'documentos', false)
  on conflict (id) do nothing;
create policy doc_obj_sel on storage.objects for select to authenticated
  using (bucket_id = 'documentos' and public.is_member(((storage.foldername(name))[1])::uuid));
create policy doc_obj_ins on storage.objects for insert to authenticated
  with check (bucket_id = 'documentos' and public.has_role(((storage.foldername(name))[1])::uuid, array['administrador','contador','fiscal']));
create policy doc_obj_del on storage.objects for delete to authenticated
  using (bucket_id = 'documentos' and public.has_role(((storage.foldername(name))[1])::uuid, array['administrador']));
