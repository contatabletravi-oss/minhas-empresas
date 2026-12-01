-- =====================================================================
-- Central Contábil — Migration 0004: painel e calendário (Etapa 5)
-- Visão única com dados da empresa e do tipo, para filtros por regime etc.
-- Pode ser executada mais de uma vez sem problema.
-- =====================================================================
create or replace view public.obligations_painel with (security_invoker = true) as
select v.*,
       c.razao_social, c.nome_fantasia, c.regime_tributario, c.ativa as empresa_ativa,
       t.nome as tipo_nome
from public.obligations_view v
join public.companies c on c.id = v.company_id
left join public.obligation_types t on t.id = v.obligation_type_id;

grant select on public.obligations_painel to authenticated;
