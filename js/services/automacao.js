// Regras de recorrência, sugestões e execuções da geração automática.
import { supabase } from '../config/supabase.js';

async function porIds(tabela, colunas, ids) {
  if (!ids.length) return [];
  const { data, error } = await supabase.from(tabela).select(colunas).in('id', ids);
  if (error) throw error;
  return data;
}
const unicos = (linhas, campo) => [...new Set(linhas.map(l => l[campo]).filter(Boolean))];
const mapa = lista => new Map(lista.map(x => [x.id, x]));

function traduzir(error) {
  if (error.code === '42501') return new Error('Seu perfil não tem permissão para esta operação.');
  if (error.code === '23505') return new Error('Este registro já existe.');
  return new Error(error.message);
}

// ---------- Regras ----------
export async function regras() {
  const { data, error } = await supabase.from('obligation_rules').select('*').order('created_at');
  if (error) throw error;
  const tipos = mapa(await porIds('obligation_types', 'id,nome,periodicidade,ativo,regimes_aplicaveis', unicos(data, 'obligation_type_id')));
  return data.map(r => ({ ...r, tipo: tipos.get(r.obligation_type_id) }));
}
export async function tiposParaRegra() {
  const { data, error } = await supabase.from('obligation_types')
    .select('id,nome,periodicidade,ativo,regimes_aplicaveis,estados_aplicaveis,atividades_aplicaveis').order('nome');
  if (error) throw error;
  return data;
}
export async function criarRegra(workspaceId, dados) {
  const { error } = await supabase.from('obligation_rules').insert({ ...dados, workspace_id: workspaceId });
  if (error) throw traduzir(error);
}
export async function atualizarRegra(id, dados) {
  const { error } = await supabase.from('obligation_rules').update(dados).eq('id', id);
  if (error) throw traduzir(error);
}

// ---------- Exceções (dispensas) ----------
export async function excecoes(regraId) {
  const { data, error } = await supabase.from('rule_exceptions').select('*').eq('rule_id', regraId).order('created_at');
  if (error) throw error;
  const emp = mapa(await porIds('companies', 'id,razao_social', unicos(data, 'company_id')));
  return data.map(x => ({ ...x, empresa: emp.get(x.company_id) }));
}
export async function adicionarExcecao(workspaceId, regraId, empresaId, motivo) {
  const { error } = await supabase.from('rule_exceptions')
    .insert({ workspace_id: workspaceId, rule_id: regraId, company_id: empresaId, motivo: motivo || null });
  if (error) throw traduzir(error);
}
export async function removerExcecao(id) {
  const { error } = await supabase.from('rule_exceptions').delete().eq('id', id);
  if (error) throw traduzir(error);
}

// ---------- Sugestões ----------
export async function sugestoes(status = 'pendente') {
  let q = supabase.from('obligation_suggestions').select('*').order('data_vencimento').limit(500);
  if (status !== 'todas') q = q.eq('status', status);
  const { data, error } = await q;
  if (error) throw error;
  const [emp, tip] = await Promise.all([
    porIds('companies', 'id,razao_social', unicos(data, 'company_id')),
    porIds('obligation_types', 'id,nome', unicos(data, 'obligation_type_id'))
  ]);
  const e = mapa(emp), t = mapa(tip);
  return data.map(s => ({ ...s, empresa: e.get(s.company_id), tipo: t.get(s.obligation_type_id) }));
}
export async function aceitar(id) {
  const { error } = await supabase.rpc('aceitar_sugestao', { p_id: id });
  if (error) throw traduzir(error);
}
export async function rejeitar(id, motivo) {
  const { error } = await supabase.rpc('rejeitar_sugestao', { p_id: id, p_motivo: motivo || null });
  if (error) throw traduzir(error);
}

// ---------- Execuções ----------
export async function execucoes() {
  const { data, error } = await supabase.from('generation_runs').select('*').order('created_at', { ascending: false }).limit(20);
  if (error) throw error;
  return data;
}
// de/ate no formato 'AAAA-MM-01'. Reprocessar é seguro: nada é duplicado.
export async function gerar(workspaceId, de, ate, empresaId = null) {
  const { error } = await supabase.rpc('gerar_obrigacoes', { p_ws: workspaceId, p_de: de, p_ate: ate, p_company: empresaId });
  if (error) throw traduzir(error);
}
