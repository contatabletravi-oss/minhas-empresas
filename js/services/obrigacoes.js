// Acesso a dados de obrigações. O status "atrasada" vem calculado pela visão obligations_view.
import { supabase } from '../config/supabase.js';
import { hojeISO } from '../utils/formatacao.js';

const FINAIS = '(transmitida,concluida,dispensada)';

// Evita duplicidade: mesma empresa + tipo + competência = mesmo evento.
const chaveEvento = d => (d.obligation_type_id && d.competencia && !d.cancelada)
  ? `${d.company_id}:${d.obligation_type_id}:${d.competencia}` : null;

async function porIds(tabela, colunas, ids) {
  if (!ids.length) return [];
  const { data, error } = await supabase.from(tabela).select(colunas).in('id', ids);
  if (error) throw error;
  return data;
}

// Junta nome da empresa e do tipo (consultas separadas, sem depender de relacionamentos na visão).
async function hidratar(linhas) {
  const ids = campo => [...new Set(linhas.map(l => l[campo]).filter(Boolean))];
  const [empresas, tipos] = await Promise.all([
    porIds('companies', 'id,razao_social,nome_fantasia,regime_tributario', ids('company_id')),
    porIds('obligation_types', 'id,nome', ids('obligation_type_id'))
  ]);
  const e = new Map(empresas.map(x => [x.id, x])), t = new Map(tipos.map(x => [x.id, x]));
  return linhas.map(l => ({ ...l, empresa: e.get(l.company_id), tipo: t.get(l.obligation_type_id) }));
}

function aplicarFiltros(q, {
  empresa = '', tipo = '', competencia = '', de = '', ate = '',
  status = 'abertas', departamento = '', responsavel = '', busca = ''
} = {}, meuId) {
  if (empresa) q = q.eq('company_id', empresa);
  if (tipo) q = q.eq('obligation_type_id', tipo);
  if (competencia) q = q.eq('competencia', competencia.length === 7 ? competencia + '-01' : competencia);
  if (de) q = q.gte('data_vencimento', de);
  if (ate) q = q.lte('data_vencimento', ate);
  if (departamento) q = q.eq('departamento', departamento);
  if (responsavel === 'minhas') q = q.eq('responsavel_id', meuId);
  else if (responsavel === 'nenhum') q = q.is('responsavel_id', null);
  else if (responsavel) q = q.eq('responsavel_id', responsavel);
  if (status === 'abertas') q = q.not('status_efetivo', 'in', FINAIS);
  else if (status && status !== 'todas') q = q.eq('status_efetivo', status);
  if (busca) q = q.or(`titulo.ilike.%${busca}%,observacoes.ilike.%${busca}%`);
  return q;
}

export async function listar(filtros = {}, meuId) {
  const { pagina = 0, tamanho = 25 } = filtros;
  let q = supabase.from('obligations_view').select('*', { count: 'exact' })
    .order('data_vencimento').order('created_at')
    .range(pagina * tamanho, pagina * tamanho + tamanho - 1);
  q = aplicarFiltros(q, filtros, meuId);
  const { data, count, error } = await q;
  if (error) throw error;
  return { itens: await hidratar(data), total: count ?? 0 };
}

/** Contagens rápidas por status (para chips de filtro). */
export async function contagensRapidas(filtros = {}, meuId) {
  const base = (status) => {
    let q = supabase.from('obligations_view').select('id', { count: 'exact', head: true });
    // ignora status do filtro ao contar cada bucket
    const f = { ...filtros, status: status || 'todas', pagina: 0, tamanho: 1 };
    return aplicarFiltros(q, f, meuId);
  };
  const statuses = ['abertas', 'atrasada', 'pendente', 'em_andamento', 'aguardando_documentacao', 'aguardando_cliente'];
  const results = await Promise.all(
    statuses.map(async s => {
      const { count, error } = await base(s);
      return [s, error ? 0 : (count ?? 0)];
    })
  );
  return Object.fromEntries(results);
}

export async function criar(workspaceId, dados) {
  const { error } = await supabase.from('obligations')
    .insert({ ...dados, workspace_id: workspaceId, chave_evento: chaveEvento(dados) });
  if (error) throw traduzir(error);
}

export async function atualizar(id, dados) {
  const { error } = await supabase.from('obligations')
    .update({ ...dados, chave_evento: chaveEvento(dados) }).eq('id', id);
  if (error) throw traduzir(error);
}

export async function concluir(id) {
  const { error } = await supabase.from('obligations')
    .update({ status: 'concluida', data_conclusao: hojeISO() }).eq('id', id);
  if (error) throw traduzir(error);
}

// Cancelamento seguro: o registro e o histórico são mantidos; libera a chave para recriar o evento.
export async function cancelar(id) {
  const { error } = await supabase.from('obligations')
    .update({ cancelada: true, chave_evento: null }).eq('id', id);
  if (error) throw traduzir(error);
}

/** Ações em lote — retorna quantidade afetada. */
export async function concluirLote(ids) {
  if (!ids.length) return 0;
  const { data, error } = await supabase.from('obligations')
    .update({ status: 'concluida', data_conclusao: hojeISO() })
    .in('id', ids).select('id');
  if (error) throw traduzir(error);
  return data.length;
}

export async function cancelarLote(ids) {
  if (!ids.length) return 0;
  const { data, error } = await supabase.from('obligations')
    .update({ cancelada: true, chave_evento: null })
    .in('id', ids).select('id');
  if (error) throw traduzir(error);
  return data.length;
}

export async function statusLote(ids, status) {
  if (!ids.length) return 0;
  const payload = { status };
  if (status === 'concluida') payload.data_conclusao = hojeISO();
  const { data, error } = await supabase.from('obligations')
    .update(payload).in('id', ids).select('id');
  if (error) throw traduzir(error);
  return data.length;
}

export async function atribuirLote(ids, responsavelId) {
  if (!ids.length) return 0;
  const { data, error } = await supabase.from('obligations')
    .update({ responsavel_id: responsavelId || null })
    .in('id', ids).select('id');
  if (error) throw traduzir(error);
  return data.length;
}

export async function historico(id) {
  const { data, error } = await supabase.from('obligation_history')
    .select('id,operacao,created_at,user_id,dados_anteriores,dados_novos')
    .eq('obligation_id', id).order('created_at', { ascending: false }).limit(30);
  if (error) throw error;
  return data;
}

export async function empresasParaSelecao() {
  const { data, error } = await supabase.from('companies').select('id,razao_social')
    .eq('ativa', true).order('razao_social').limit(1000);
  if (error) throw error;
  return data;
}

export async function membros(workspaceId) {
  const { data, error } = await supabase.rpc('listar_membros', { p_ws: workspaceId });
  if (error) throw error;
  return data;
}

function traduzir(error) {
  if (error.code === '23505') return new Error('Já existe uma obrigação desta empresa, tipo e competência.');
  if (error.code === '42501') return new Error('Seu perfil não tem permissão para esta operação.');
  return error;
}

// Registro completo de uma obrigação (tabela base, inclui canceladas).
export async function obter(id) {
  const { data, error } = await supabase.from('obligations').select('*').eq('id', id).maybeSingle();
  if (error) throw error;
  return data;
}
