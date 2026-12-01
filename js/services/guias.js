// Guias de impostos. Nenhum valor é calculado pelo sistema: tudo é informado pelo usuário.
import { supabase } from '../config/supabase.js';
import { porIds } from './documentos.js';

const FINAIS = '(pago,cancelado)';

function traduzir(error) {
  if (error.code === '42501') return new Error('Seu perfil não tem permissão para esta operação.');
  if (error.code === '23514') return new Error('Uma guia paga precisa ter a data de pagamento.');
  return new Error(error.message);
}

export async function listar({ empresa = '', tipo = '', competencia = '', de = '', ate = '', status = 'abertas', pagina = 0, tamanho = 25 } = {}) {
  let q = supabase.from('tax_guides_painel').select('*', { count: 'exact' })
    .order('data_vencimento', { nullsFirst: false }).order('created_at').range(pagina * tamanho, pagina * tamanho + tamanho - 1);
  if (empresa) q = q.eq('company_id', empresa);
  const termo = tipo.trim().replace(/[,()%*]/g, ' ');
  if (termo) q = q.ilike('tipo_imposto', `%${termo}%`);
  if (competencia) q = q.eq('competencia', competencia + '-01');
  if (de) q = q.gte('data_vencimento', de);
  if (ate) q = q.lte('data_vencimento', ate);
  if (status === 'abertas') q = q.not('status_efetivo', 'in', FINAIS);
  else if (status !== 'todas') q = q.eq('status_efetivo', status);
  const { data, count, error } = await q;
  if (error) throw error;
  const ids = [...new Set(data.flatMap(g => [g.documento_guia_id, g.comprovante_id]).filter(Boolean))];
  const docs = new Map((await porIds(ids)).map(d => [d.id, d]));
  return { itens: data.map(g => ({ ...g, doc_guia: docs.get(g.documento_guia_id), doc_comprovante: docs.get(g.comprovante_id) })), total: count ?? 0 };
}

export async function criar(workspaceId, dados) {
  const { data, error } = await supabase.from('tax_guides').insert({ ...dados, workspace_id: workspaceId }).select('id').single();
  if (error) throw traduzir(error);
  return data.id;
}
export async function atualizar(id, dados) {
  const { error } = await supabase.from('tax_guides').update(dados).eq('id', id);
  if (error) throw traduzir(error);
}
export async function obter(id) {
  const { data, error } = await supabase.from('tax_guides').select('*').eq('id', id).maybeSingle();
  if (error) throw error;
  return data;
}
export async function tiposUsados() {
  const { data, error } = await supabase.from('tax_guides').select('tipo_imposto').limit(500);
  if (error) throw error;
  return [...new Set(data.map(x => x.tipo_imposto))].sort();
}
