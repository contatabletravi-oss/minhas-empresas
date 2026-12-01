-- =====================================================================
-- Central Contábil — Migration 0003: automatização (Etapa 4)
-- Regras de recorrência, sugestões, exceções, geração e registro de execuções.
-- Pode ser executada mais de uma vez sem problema.
-- Regras fiscais NÃO vêm prontas: prazos e aplicabilidade são definidos pelo usuário.
-- =====================================================================

-- ---------- Colunas novas nas regras ----------
alter table public.obligation_rules add column if not exists nome text;
alter table public.obligation_rules add column if not exists modo text not null default 'sugerir';
do $$ begin
  alter table public.obligation_rules add constraint obligation_rules_modo_chk check (modo in ('sugerir','automatico'));
exception when duplicate_object then null; end $$;

-- ---------- Exceções / dispensas por empresa ----------
create table if not exists public.rule_exceptions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  rule_id uuid not null references public.obligation_rules(id) on delete cascade,
  company_id uuid not null references public.companies(id) on delete cascade,
  motivo text,
  created_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now(),
  unique (rule_id, company_id)
);

-- ---------- Sugestões de obrigações (aceitar / rejeitar) ----------
create table if not exists public.obligation_suggestions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  company_id uuid not null references public.companies(id) on delete cascade,
  obligation_type_id uuid not null references public.obligation_types(id) on delete cascade,
  rule_id uuid references public.obligation_rules(id) on delete set null,
  competencia date not null,
  data_vencimento date not null,
  status text not null default 'pendente' check (status in ('pendente','aceita','rejeitada')),
  obligation_id uuid references public.obligations(id) on delete set null,
  motivo_rejeicao text,
  tratada_por uuid references auth.users(id),
  tratada_em timestamptz,
  created_at timestamptz not null default now(),
  -- impede duplicidade do mesmo evento (empresa + tipo + competência)
  unique (workspace_id, company_id, obligation_type_id, competencia)
);
create index if not exists obligation_suggestions_ws_status on public.obligation_suggestions (workspace_id, status);

-- ---------- Registro de execuções da geração ----------
create table if not exists public.generation_runs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  origem text not null check (origem in ('manual','agendada')),
  iniciado_por uuid references auth.users(id),
  parametros jsonb not null default '{}'::jsonb,
  criadas int not null default 0,
  sugeridas int not null default 0,
  ignoradas int not null default 0,
  erros jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists generation_runs_ws on public.generation_runs (workspace_id, created_at desc);

-- ---------- RLS ----------
alter table public.rule_exceptions enable row level security;
alter table public.obligation_suggestions enable row level security;
alter table public.generation_runs enable row level security;

drop policy if exists rexc_sel on public.rule_exceptions;
drop policy if exists rexc_ins on public.rule_exceptions;
drop policy if exists rexc_del on public.rule_exceptions;
create policy rexc_sel on public.rule_exceptions for select using (public.is_member(workspace_id));
create policy rexc_ins on public.rule_exceptions for insert with check (public.has_role(workspace_id, array['administrador','contador']));
create policy rexc_del on public.rule_exceptions for delete using (public.has_role(workspace_id, array['administrador','contador']));

-- sugestões e execuções: leitura para membros; escrita somente pelas funções abaixo
drop policy if exists sug_sel on public.obligation_suggestions;
drop policy if exists runs_sel on public.generation_runs;
create policy sug_sel on public.obligation_suggestions for select using (public.is_member(workspace_id));
create policy runs_sel on public.generation_runs for select using (public.is_member(workspace_id));

-- ---------- Funções auxiliares de data ----------
-- Dia 'dia' do mês (base + meses), limitado ao último dia do mês.
create or replace function public._data_no_mes(base date, meses int, dia int) returns date
language sql immutable as $$
  select ((date_trunc('month', base::timestamp) + make_interval(months => meses))::date)
    + (least(dia, extract(day from (date_trunc('month', base::timestamp) + make_interval(months => meses + 1) - interval '1 day'))::int) - 1)
$$;

-- Ajuste opcional de fim de semana (não considera feriados).
create or replace function public._ajustar_fim_semana(d date, modo text) returns date
language sql immutable as $$
  select case
    when modo = 'postergar' then d + (case extract(isodow from d)::int when 6 then 2 when 7 then 1 else 0 end)
    when modo = 'antecipar' then d - (case extract(isodow from d)::int when 6 then 1 when 7 then 2 else 0 end)
    else d end
$$;

-- Calcula o vencimento a partir da regra definida pelo usuário.
--  {"tipo":"dia_do_mes","dia":20,"mes_offset":1}          -> dia 20 do mês seguinte ao da competência
--  {"tipo":"dia_mes_ano","dia":31,"mes":5,"ano_offset":1} -> 31/05 do ano seguinte ao da competência
-- opcional: "fim_de_semana": "antecipar" | "postergar"
create or replace function public._calcular_vencimento(v jsonb, comp date) returns date
language plpgsql immutable as $$
declare tipo text := v->>'tipo'; d int := (v->>'dia')::int; r date;
begin
  if d is null or d < 1 or d > 31 then raise exception 'Dia de vencimento inválido'; end if;
  if tipo = 'dia_do_mes' then
    r := public._data_no_mes(comp, coalesce((v->>'mes_offset')::int, 0), d);
  elsif tipo = 'dia_mes_ano' then
    if (v->>'mes')::int is null or (v->>'mes')::int not between 1 and 12 then raise exception 'Mês de vencimento inválido'; end if;
    r := public._data_no_mes(make_date(extract(year from comp)::int + coalesce((v->>'ano_offset')::int, 0), (v->>'mes')::int, 1), 0, d);
  else
    raise exception 'Tipo de regra de vencimento não reconhecido';
  end if;
  return public._ajustar_fim_semana(r, v->>'fim_de_semana');
end $$;

-- ---------- Elegibilidade (somente critérios explícitos; nada é presumido) ----------
create or replace function public._empresa_elegivel(c public.companies, r public.obligation_rules, t public.obligation_types)
returns boolean language plpgsql stable as $$
declare
  regs text[]; ufs text[]; pref text[]; k text; ok boolean;
  req jsonb := coalesce(r.regras_elegibilidade->'requisitos', '{}'::jsonb);
begin
  -- regimes: os da regra; se vazio, os do tipo; se continuar vazio, só vale com "todas_empresas"
  regs := coalesce(array(select jsonb_array_elements_text(coalesce(r.regras_elegibilidade->'regimes', '[]'::jsonb))), '{}');
  if coalesce(array_length(regs, 1), 0) = 0 then regs := t.regimes_aplicaveis; end if;
  if coalesce(array_length(regs, 1), 0) = 0 then
    if coalesce((r.regras_elegibilidade->>'todas_empresas')::boolean, false) is not true then return false; end if;
  elsif c.regime_tributario is null or not (c.regime_tributario = any(regs)) then
    return false;
  end if;

  ufs := coalesce(array(select jsonb_array_elements_text(coalesce(r.regras_elegibilidade->'estados', '[]'::jsonb))), '{}');
  if coalesce(array_length(ufs, 1), 0) = 0 then ufs := t.estados_aplicaveis; end if;
  if coalesce(array_length(ufs, 1), 0) > 0 and (c.estado is null or not (c.estado::text = any(ufs))) then return false; end if;

  -- requisitos operacionais (empresa precisa ter o campo informado e igual ao exigido)
  for k in select jsonb_object_keys(req) loop
    if k not in ('possui_funcionarios','possui_inscricao_estadual','contribuinte_icms','operacoes_interestaduais','possui_retencoes') then
      return false;
    end if;
    if (to_jsonb(c)->>k) is distinct from (req->>k) then return false; end if;
  end loop;

  pref := coalesce(array(select jsonb_array_elements_text(coalesce(r.regras_elegibilidade->'cnae_prefixos', '[]'::jsonb))), '{}');
  if coalesce(array_length(pref, 1), 0) > 0 then
    select exists (
      select 1 from unnest(pref) p
      where c.cnae_principal is not null
        and regexp_replace(c.cnae_principal, '\D', '', 'g') like regexp_replace(p, '\D', '', 'g') || '%'
    ) into ok;
    if not ok then return false; end if;
  end if;
  return true;
end $$;

-- ---------- Geração (interna; chamada pela rotina agendada e pela função manual) ----------
create or replace function public._gerar(p_ws uuid, p_de date, p_ate date, p_company uuid, p_origem text, p_user uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_run uuid := gen_random_uuid();
  reg public.obligation_rules; tip public.obligation_types; cmp public.companies;
  de date := date_trunc('month', p_de::timestamp)::date;
  ate date := date_trunc('month', p_ate::timestamp)::date;
  comp date; venc date; passo int; n int;
  v_criadas int := 0; v_sug int := 0; v_ign int := 0; v_erros jsonb := '[]'::jsonb;
begin
  -- evita duas gerações simultâneas no mesmo ambiente
  perform pg_advisory_xact_lock(hashtext('gerar:' || p_ws::text));

  for reg in select * from public.obligation_rules where workspace_id = p_ws and ativa order by created_at loop
    begin
      select * into tip from public.obligation_types where id = reg.obligation_type_id;
      if not found or not tip.ativo then continue; end if;

      passo := case tip.periodicidade when 'mensal' then 1 when 'trimestral' then 3 when 'semestral' then 6 when 'anual' then 12 else null end;
      if passo is null then
        v_erros := v_erros || jsonb_build_object('regra', reg.id, 'tipo', tip.nome,
          'erro', 'Periodicidade "' || tip.periodicidade || '" não é gerada automaticamente; cadastre manualmente.');
        continue;
      end if;
      if coalesce(array_length(tip.atividades_aplicaveis, 1), 0) > 0
         and jsonb_array_length(coalesce(reg.regras_elegibilidade->'cnae_prefixos', '[]'::jsonb)) = 0 then
        v_erros := v_erros || jsonb_build_object('regra', reg.id, 'tipo', tip.nome,
          'erro', 'O tipo restringe atividades, mas a regra não define prefixos de CNAE; não é possível verificar a aplicabilidade.');
        continue;
      end if;

      comp := de;
      while comp <= ate loop
        if ((extract(month from comp)::int - 1) % passo) = 0 then
          venc := public._calcular_vencimento(reg.regra_vencimento, comp);
          -- vigência da regra e do tipo (comparada ao vencimento)
          if not ((reg.vigencia_inicio is not null and venc < reg.vigencia_inicio) or (reg.vigencia_fim is not null and venc > reg.vigencia_fim)
               or (tip.vigencia_inicio is not null and venc < tip.vigencia_inicio) or (tip.vigencia_fim is not null and venc > tip.vigencia_fim)) then
            for cmp in select * from public.companies where workspace_id = p_ws and ativa and (p_company is null or id = p_company) loop
              if not public._empresa_elegivel(cmp, reg, tip) then continue; end if;
              if exists (select 1 from public.rule_exceptions where rule_id = reg.id and company_id = cmp.id)
                 or exists (select 1 from public.obligations where workspace_id = p_ws and company_id = cmp.id and obligation_type_id = tip.id and competencia = comp)
                 or exists (select 1 from public.obligation_suggestions where workspace_id = p_ws and company_id = cmp.id and obligation_type_id = tip.id and competencia = comp) then
                v_ign := v_ign + 1; continue;
              end if;
              if reg.modo = 'automatico' then
                insert into public.obligations (workspace_id, company_id, obligation_type_id, rule_id, departamento, competencia, data_vencimento, status, chave_evento, created_by)
                values (p_ws, cmp.id, tip.id, reg.id, tip.departamento, comp, venc, 'pendente', cmp.id || ':' || tip.id || ':' || comp, p_user)
                on conflict (workspace_id, chave_evento) where chave_evento is not null do nothing;
                get diagnostics n = row_count; v_criadas := v_criadas + n;
              else
                insert into public.obligation_suggestions (workspace_id, company_id, obligation_type_id, rule_id, competencia, data_vencimento)
                values (p_ws, cmp.id, tip.id, reg.id, comp, venc)
                on conflict (workspace_id, company_id, obligation_type_id, competencia) do nothing;
                get diagnostics n = row_count; v_sug := v_sug + n;
              end if;
            end loop;
          end if;
        end if;
        comp := (comp::timestamp + interval '1 month')::date;
      end loop;
    exception when others then
      v_erros := v_erros || jsonb_build_object('regra', reg.id, 'tipo', coalesce(tip.nome, '?'), 'erro', sqlerrm);
    end;
  end loop;

  insert into public.generation_runs (id, workspace_id, origem, iniciado_por, parametros, criadas, sugeridas, ignoradas, erros)
  values (v_run, p_ws, p_origem, p_user,
          jsonb_build_object('de', de, 'ate', ate, 'empresa', p_company), v_criadas, v_sug, v_ign, v_erros);
  return v_run;
end $$;

-- ---------- Funções públicas (verificam o perfil do usuário) ----------
create or replace function public.gerar_obrigacoes(p_ws uuid, p_de date, p_ate date, p_company uuid default null)
returns uuid language plpgsql security definer set search_path = public as $$
begin
  if not public.has_role(p_ws, array['administrador','contador']) then
    raise exception 'Seu perfil não tem permissão para gerar obrigações.' using errcode = '42501';
  end if;
  if p_ate < p_de then raise exception 'Período inválido: a competência final é anterior à inicial.'; end if;
  if (extract(year from p_ate)::int * 12 + extract(month from p_ate)::int) - (extract(year from p_de)::int * 12 + extract(month from p_de)::int) > 24 then
    raise exception 'O período máximo por execução é de 24 meses.';
  end if;
  return public._gerar(p_ws, p_de, p_ate, p_company, 'manual', auth.uid());
end $$;

create or replace function public.aceitar_sugestao(p_id uuid, p_vencimento date default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare s public.obligation_suggestions; v_ob uuid;
begin
  select * into s from public.obligation_suggestions where id = p_id for update;
  if not found then raise exception 'Sugestão não encontrada.'; end if;
  if not public.has_role(s.workspace_id, array['administrador','contador','fiscal']) then
    raise exception 'Seu perfil não tem permissão para esta operação.' using errcode = '42501';
  end if;
  if s.status <> 'pendente' then raise exception 'Esta sugestão já foi tratada.'; end if;
  insert into public.obligations (workspace_id, company_id, obligation_type_id, rule_id, departamento, competencia, data_vencimento, status, chave_evento, created_by)
  values (s.workspace_id, s.company_id, s.obligation_type_id, s.rule_id,
          coalesce((select departamento from public.obligation_types where id = s.obligation_type_id), 'fiscal'),
          s.competencia, coalesce(p_vencimento, s.data_vencimento), 'pendente',
          s.company_id || ':' || s.obligation_type_id || ':' || s.competencia, auth.uid())
  returning id into v_ob;
  update public.obligation_suggestions set status = 'aceita', obligation_id = v_ob, tratada_por = auth.uid(), tratada_em = now() where id = p_id;
  return v_ob;
exception when unique_violation then
  raise exception 'Já existe uma obrigação desta empresa, tipo e competência.';
end $$;

create or replace function public.rejeitar_sugestao(p_id uuid, p_motivo text default null)
returns void language plpgsql security definer set search_path = public as $$
declare s public.obligation_suggestions;
begin
  select * into s from public.obligation_suggestions where id = p_id for update;
  if not found then raise exception 'Sugestão não encontrada.'; end if;
  if not public.has_role(s.workspace_id, array['administrador','contador','fiscal']) then
    raise exception 'Seu perfil não tem permissão para esta operação.' using errcode = '42501';
  end if;
  if s.status <> 'pendente' then raise exception 'Esta sugestão já foi tratada.'; end if;
  update public.obligation_suggestions
     set status = 'rejeitada', motivo_rejeicao = nullif(trim(p_motivo), ''), tratada_por = auth.uid(), tratada_em = now()
   where id = p_id;
end $$;

-- Rotina agendada: todos os ambientes, competências do mês anterior, atual e seguinte.
create or replace function public.rodar_agendado() returns int
language plpgsql security definer set search_path = public as $$
declare w record; n int := 0;
begin
  for w in select id from public.workspaces loop
    perform public._gerar(w.id,
      (date_trunc('month', now()::timestamp) - interval '1 month')::date,
      (date_trunc('month', now()::timestamp) + interval '1 month')::date, null, 'agendada', null);
    n := n + 1;
  end loop;
  return n;
end $$;

-- Funções internas e a rotina agendada NÃO podem ser chamadas pelo navegador.
revoke execute on function public._gerar(uuid, date, date, uuid, text, uuid) from public, anon, authenticated;
revoke execute on function public.rodar_agendado() from public, anon, authenticated;
grant execute on function public.gerar_obrigacoes(uuid, date, date, uuid) to authenticated;
grant execute on function public.aceitar_sugestao(uuid, date) to authenticated;
grant execute on function public.rejeitar_sugestao(uuid, text) to authenticated;

-- ---------- Agendamento diário (requer a extensão pg_cron) ----------
-- Ative em Database → Extensions → pg_cron e execute este bloco de novo, se necessário.
do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('central-contabil-gerar', '0 9 * * *', 'select public.rodar_agendado()');
  end if;
end $$;
