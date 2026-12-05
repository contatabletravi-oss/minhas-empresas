// Tarefas. Gestores veem todas; auxiliares veem só as atribuídas a eles (política do banco).
import { supabase } from '../config/supabase.js';

const ABERTAS = '(concluida,cancelada)';

function traduzir(error) {
  if (error.code === '42501') return new Error(error.message.includes('andamento') ? error.message : 'Seu perfil não tem permissão para esta operação.');
  return new Error(error.message);
}

async function enriquecerEmpresas(data) {
  const ids = [...new Set(data.map(t => t.company_id).filter(Boolean))];
  let nomes = new Map();
  if (ids.length) {
    const r = await supabase.from('companies').select('id,razao_social').in('id', ids);
    if (r.error) throw r.error;
    nomes = new Map(r.data.map(c => [c.id, c.razao_social]));
  }
  return data.map(t => ({ ...t, empresa_nome: nomes.get(t.company_id) }));
}

function aplicarFiltros(q, { responsavel, empresa, prioridade, status, de, ate }, meuId) {
  if (responsavel === 'minhas') q = q.eq('responsavel_id', meuId);
  else if (responsavel === 'nenhum') q = q.is('responsavel_id', null);
  else if (responsavel) q = q.eq('responsavel_id', responsavel);
  if (empresa) q = q.eq('company_id', empresa);
  if (prioridade) q = q.eq('prioridade', prioridade);
  if (status === 'abertas') q = q.not('status', 'in', ABERTAS);
  else if (status && status !== 'todas') q = q.eq('status', status);
  if (de) q = q.gte('prazo', de);
  if (ate) q = q.lte('prazo', ate);
  return q;
}

export async function listar({ responsavel = '', empresa = '', prioridade = '', status = 'abertas', de = '', ate = '', pagina = 0, tamanho = 25 } = {}, meuId) {
  let q = supabase.from('tasks').select('*', { count: 'exact' })
    .order('prazo', { nullsFirst: false }).order('created_at')
    .range(pagina * tamanho, pagina * tamanho + tamanho - 1);
  q = aplicarFiltros(q, { responsavel, empresa, prioridade, status, de, ate }, meuId);
  const { data, count, error } = await q;
  if (error) throw error;
  return { itens: await enriquecerEmpresas(data), total: count ?? 0 };
}

/** Lista até `limite` tarefas para o quadro Kanban (sem paginação de página). */
export async function listarKanban({ responsavel = '', empresa = '', prioridade = '', status = 'todas', de = '', ate = '', limite = 200 } = {}, meuId) {
  let q = supabase.from('tasks').select('*')
    .order('prazo', { nullsFirst: false }).order('prioridade')
    .limit(limite);
  q = aplicarFiltros(q, { responsavel, empresa, prioridade, status, de, ate }, meuId);
  const { data, error } = await q;
  if (error) throw error;
  return enriquecerEmpresas(data || []);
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

/** Atualiza só o status (e data_conclusao quando aplicável). Usado pelo drag-and-drop. */
export async function atualizarStatus(id, status) {
  const dados = { status };
  if (status === 'concluida') {
    const hoje = new Date();
    hoje.setMinutes(hoje.getMinutes() - hoje.getTimezoneOffset());
    dados.data_conclusao = hoje.toISOString().slice(0, 10);
  } else {
    dados.data_conclusao = null;
  }
  return atualizar(id, dados);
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

/** Tarefas com prazo em um intervalo (para o calendário unificado). */
export async function periodoTarefas({ empresa = '', de, ate, limite = 500 } = {}) {
  let q = supabase.from('tasks').select('*')
    .not('prazo', 'is', null)
    .gte('prazo', de).lte('prazo', ate)
    .order('prazo').order('prioridade')
    .limit(limite);
  if (empresa) q = q.eq('company_id', empresa);
  const { data, error } = await q;
  if (error) throw error;
  const ids = [...new Set((data || []).map(t => t.company_id).filter(Boolean))];
  let nomes = new Map();
  if (ids.length) {
    const r = await supabase.from('companies').select('id,razao_social').in('id', ids);
    if (!r.error) nomes = new Map(r.data.map(c => [c.id, c.razao_social]));
  }
  return (data || []).map(t => ({ ...t, empresa_nome: nomes.get(t.company_id) }));
}
