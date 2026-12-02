// Tarefas. Gestores veem todas; auxiliares veem só as atribuídas a eles (política do banco).
import { supabase } from '../config/supabase.js';

const ABERTAS = '(concluida,cancelada)';

function traduzir(error) {
  if (error.code === '42501') return new Error(error.message.includes('andamento') ? error.message : 'Seu perfil não tem permissão para esta operação.');
  return new Error(error.message);
}

export async function listar({ responsavel = '', empresa = '', prioridade = '', status = 'abertas', de = '', ate = '', pagina = 0, tamanho = 25 } = {}, meuId) {
  let q = supabase.from('tasks').select('*', { count: 'exact' }).order('prazo', { nullsFirst: false }).order('created_at')
    .range(pagina * tamanho, pagina * tamanho + tamanho - 1);
  if (responsavel === 'minhas') q = q.eq('responsavel_id', meuId);
  else if (responsavel === 'nenhum') q = q.is('responsavel_id', null);
  else if (responsavel) q = q.eq('responsavel_id', responsavel);
  if (empresa) q = q.eq('company_id', empresa);
  if (prioridade) q = q.eq('prioridade', prioridade);
  if (status === 'abertas') q = q.not('status', 'in', ABERTAS);
  else if (status !== 'todas') q = q.eq('status', status);
  if (de) q = q.gte('prazo', de);
  if (ate) q = q.lte('prazo', ate);
  const { data, count, error } = await q;
  if (error) throw error;
  const ids = [...new Set(data.map(t => t.company_id).filter(Boolean))];
  let nomes = new Map();
  if (ids.length) {
    const r = await supabase.from('companies').select('id,razao_social').in('id', ids);
    if (r.error) throw r.error;
    nomes = new Map(r.data.map(c => [c.id, c.razao_social]));
  }
  return { itens: data.map(t => ({ ...t, empresa_nome: nomes.get(t.company_id) })), total: count ?? 0 };
}
export async function criar(workspaceId, dados) {
  const { error } = await supabase.from('tasks').insert({ ...dados, workspace_id: workspaceId });
  if (error) throw traduzir(error);
}
export async function atualizar(id, dados) {
  const { data, error } = await supabase.from('tasks').update(dados).eq('id', id).select('id');
  if (error) throw traduzir(error);
  if (!data.length) throw new Error('Não foi possível atualizar a tarefa (sem permissão ou tarefa inexistente).');
}
export async function atribuirEmLote(ids, responsavelId) {
  const { data, error } = await supabase.from('tasks').update({ responsavel_id: responsavelId || null }).in('id', ids).select('id');
  if (error) throw traduzir(error);
  return data.length;
}
export async function obter(id) {
  const { data, error } = await supabase.from('tasks').select('*').eq('id', id).maybeSingle();
  if (error) throw error;
  return data;
}
