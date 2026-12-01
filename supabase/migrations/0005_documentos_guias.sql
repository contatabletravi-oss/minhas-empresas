-- =====================================================================
-- Central Contábil — Migration 0005: documentos e guias (Etapa 6)
-- Pode ser executada mais de uma vez sem problema.
-- =====================================================================

-- Guias com situação "vencido" calculada automaticamente (não paga/cancelada e vencimento passado)
create or replace view public.tax_guides_painel with (security_invoker = true) as
select g.*,
  case when g.status in ('pago','cancelado') then g.status
       when g.data_vencimento is not null and g.data_vencimento < current_date then 'vencido'
       else g.status end as status_efetivo,
  c.razao_social, c.ativa as empresa_ativa
from public.tax_guides g
join public.companies c on c.id = g.company_id;
grant select on public.tax_guides_painel to authenticated;

-- Guia paga precisa de data de pagamento
do $$ begin
  alter table public.tax_guides add constraint tax_guides_pago_chk check (status <> 'pago' or data_pagamento is not null);
exception when duplicate_object then null; end $$;

create index if not exists documents_obligation on public.documents (obligation_id);
create index if not exists documents_ws_tipo on public.documents (workspace_id, tipo, competencia);

-- Armazenamento privado: limite de 20 MB e tipos de arquivo permitidos (também validados no navegador)
update storage.buckets
   set public = false,
       file_size_limit = 20971520,
       allowed_mime_types = array[
         'application/pdf','image/png','image/jpeg','image/webp',
         'application/xml','text/xml','text/csv','text/plain',
         'application/vnd.ms-excel','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
         'application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document',
         'application/zip','application/x-zip-compressed']
 where id = 'documentos';
