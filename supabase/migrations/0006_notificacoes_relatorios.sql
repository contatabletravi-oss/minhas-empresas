-- =====================================================================
-- Central Contábil — Migration 0006: notificações e relatórios (Etapa 7)
-- Pode ser executada mais de uma vez sem problema.
-- =====================================================================

-- ---------- Notificações ----------
-- Cada alerta tem uma chave (chave_dedup) única por usuário: o mesmo alerta nunca é criado duas vezes.
-- Destinatário de uma obrigação: o responsável; sem responsável, administradores e contadores.
-- A antecedência vem de user_preferences.dias_antecedencia (padrão 0, 1, 3 e 7 dias).
create or replace function public._notificar(p_ws uuid, p_user uuid default null)
returns int language plpgsql security definer set search_path = public as $$
declare
  m record; o record; d record; k int; r int; n int := 0; hoje date := current_date; quando text;
begin
  for m in
    select wm.user_id, wm.perfil, coalesce(up.dias_antecedencia, array[0,1,3,7]) as dias
    from workspace_members wm
    left join user_preferences up on up.user_id = wm.user_id
    where wm.workspace_id = p_ws and wm.ativo and (p_user is null or wm.user_id = p_user)
  loop
    -- vencimentos próximos e atrasos dos últimos 30 dias
    for o in
      select ob.id, ob.data_vencimento, ob.titulo, c.razao_social, t.nome as tipo_nome
      from obligations ob
      join companies c on c.id = ob.company_id
      left join obligation_types t on t.id = ob.obligation_type_id
      where ob.workspace_id = p_ws and not ob.cancelada and c.ativa
        and ob.status not in ('transmitida','concluida','dispensada')
        and ob.data_vencimento between hoje - 30 and hoje + 60
        and (ob.responsavel_id = m.user_id or (ob.responsavel_id is null and m.perfil in ('administrador','contador')))
    loop
      if o.data_vencimento < hoje then
        insert into notifications (workspace_id, user_id, tipo, titulo, mensagem, obligation_id, chave_dedup)
        values (p_ws, m.user_id, 'atraso', 'Obrigação atrasada',
                o.razao_social || ' — ' || coalesce(o.tipo_nome, o.titulo, 'Obrigação') || ' venceu em ' || to_char(o.data_vencimento, 'DD/MM/YYYY'),
                o.id, 'atraso:' || o.id || ':' || o.data_vencimento)
        on conflict (user_id, chave_dedup) do nothing;
        get diagnostics r = row_count; n := n + r;
      else
        -- menor limite configurado que já alcançou o vencimento (alerta único por limite)
        select min(x) into k from unnest(m.dias) x where x >= (o.data_vencimento - hoje);
        if k is not null then
          quando := case (o.data_vencimento - hoje) when 0 then 'vence hoje' when 1 then 'vence amanhã'
                    else 'vence em ' || (o.data_vencimento - hoje) || ' dias' end;
          insert into notifications (workspace_id, user_id, tipo, titulo, mensagem, obligation_id, chave_dedup)
          values (p_ws, m.user_id, 'vencimento', 'Obrigação ' || quando,
                  o.razao_social || ' — ' || coalesce(o.tipo_nome, o.titulo, 'Obrigação') || ' (' || to_char(o.data_vencimento, 'DD/MM/YYYY') || ')',
                  o.id, 'venc:' || o.id || ':' || o.data_vencimento || ':' || k)
          on conflict (user_id, chave_dedup) do nothing;
          get diagnostics r = row_count; n := n + r;
        end if;
      end if;
    end loop;

    -- empresas com documentação pendente (um alerta por empresa por mês)
    for d in
      select c.id as cid, c.razao_social, count(*) as q
      from obligations ob join companies c on c.id = ob.company_id
      where ob.workspace_id = p_ws and not ob.cancelada and c.ativa and ob.status = 'aguardando_documentacao'
        and (ob.responsavel_id = m.user_id or (ob.responsavel_id is null and m.perfil in ('administrador','contador')))
      group by c.id, c.razao_social
    loop
      insert into notifications (workspace_id, user_id, tipo, titulo, mensagem, chave_dedup)
      values (p_ws, m.user_id, 'documentacao', 'Documentação pendente',
              d.razao_social || ': ' || d.q || ' obrigação(ões) aguardando documentação', 'doc:' || d.cid || ':' || to_char(hoje, 'YYYYMM'))
      on conflict (user_id, chave_dedup) do nothing;
      get diagnostics r = row_count; n := n + r;
    end loop;

    -- tarefas pendentes do usuário com prazo próximo ou vencido
    for d in
      select t.id, t.titulo, t.prazo from tasks t
      where t.workspace_id = p_ws and t.responsavel_id = m.user_id and t.status in ('pendente','em_andamento')
        and t.prazo is not null and t.prazo between hoje - 30 and hoje + 3
    loop
      insert into notifications (workspace_id, user_id, tipo, titulo, mensagem, chave_dedup)
      values (p_ws, m.user_id, 'tarefa', case when d.prazo < hoje then 'Tarefa atrasada' else 'Tarefa com prazo próximo' end,
              d.titulo || ' (prazo ' || to_char(d.prazo, 'DD/MM/YYYY') || ')', 'tarefa:' || d.id || ':' || d.prazo)
      on conflict (user_id, chave_dedup) do nothing;
      get diagnostics r = row_count; n := n + r;
    end loop;
  end loop;
  return n;
end $$;

-- Gera os alertas do próprio usuário (chamada ao abrir o sistema; funciona sem pg_cron).
create or replace function public.gerar_minhas_notificacoes() returns int
language plpgsql security definer set search_path = public as $$
declare w record; n int := 0;
begin
  if auth.uid() is null then return 0; end if;
  for w in select workspace_id from workspace_members where user_id = auth.uid() and ativo loop
    n := n + public._notificar(w.workspace_id, auth.uid());
  end loop;
  return n;
end $$;

-- Rotina agendada: todos os usuários de todos os ambientes.
create or replace function public.rodar_notificacoes() returns int
language plpgsql security definer set search_path = public as $$
declare w record; n int := 0;
begin
  for w in select id from workspaces loop n := n + public._notificar(w.id, null); end loop;
  return n;
end $$;

revoke execute on function public._notificar(uuid, uuid) from public, anon, authenticated;
revoke execute on function public.rodar_notificacoes() from public, anon, authenticated;
grant execute on function public.gerar_minhas_notificacoes() to authenticated;

do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('central-contabil-notificar', '10 9 * * *', 'select public.rodar_notificacoes()');
  end if;
end $$;

-- ---------- Relatórios (SECURITY INVOKER: respeitam o RLS do usuário) ----------
create or replace function public.relatorio_situacao_empresas(p_ws uuid, p_de date, p_ate date)
returns table(company_id uuid, razao_social text, regime text, abertas bigint, atrasadas bigint, concluidas bigint, guias_abertas bigint, guias_vencidas bigint)
language sql stable as $$
  select c.id, c.razao_social, c.regime_tributario,
    count(o.id) filter (where o.status_efetivo not in ('transmitida','concluida','dispensada')),
    count(o.id) filter (where o.status_efetivo = 'atrasada'),
    count(o.id) filter (where o.status_efetivo in ('concluida','transmitida')),
    (select count(*) from public.tax_guides_painel g where g.company_id = c.id and g.status_efetivo not in ('pago','cancelado')),
    (select count(*) from public.tax_guides_painel g where g.company_id = c.id and g.status_efetivo = 'vencido')
  from public.companies c
  left join public.obligations_view o on o.company_id = c.id and o.data_vencimento between p_de and p_ate
  where c.workspace_id = p_ws and c.ativa
  group by c.id, c.razao_social, c.regime_tributario
  order by c.razao_social
$$;

create or replace function public.relatorio_por_regime(p_ws uuid, p_de date, p_ate date)
returns table(regime text, empresas bigint, total bigint, concluidas bigint, abertas bigint, atrasadas bigint)
language sql stable as $$
  select coalesce(c.regime_tributario, 'nao_informado'), count(distinct c.id), count(o.id),
    count(o.id) filter (where o.status_efetivo in ('concluida','transmitida')),
    count(o.id) filter (where o.status_efetivo not in ('transmitida','concluida','dispensada')),
    count(o.id) filter (where o.status_efetivo = 'atrasada')
  from public.companies c
  left join public.obligations_view o on o.company_id = c.id and o.data_vencimento between p_de and p_ate
  where c.workspace_id = p_ws and c.ativa
  group by 1 order by 1
$$;

create or replace function public.relatorio_produtividade(p_ws uuid, p_de date, p_ate date)
returns table(responsavel_id uuid, total bigint, concluidas bigint, abertas bigint, atrasadas bigint)
language sql stable as $$
  select o.responsavel_id, count(*),
    count(*) filter (where o.status_efetivo in ('concluida','transmitida')),
    count(*) filter (where o.status_efetivo not in ('transmitida','concluida','dispensada')),
    count(*) filter (where o.status_efetivo = 'atrasada')
  from public.obligations_view o
  where o.workspace_id = p_ws and o.data_vencimento between p_de and p_ate
  group by o.responsavel_id order by 2 desc
$$;

grant execute on function public.relatorio_situacao_empresas(uuid, date, date) to authenticated;
grant execute on function public.relatorio_por_regime(uuid, date, date) to authenticated;
grant execute on function public.relatorio_produtividade(uuid, date, date) to authenticated;
