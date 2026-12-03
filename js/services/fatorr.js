// Dados do acompanhamento do Fator R.
import { supabase } from '../config/supabase.js';
import { LIMITE_PADRAO, FONTE_PADRAO } from '../utils/fatorr.js';

function traduzir(error) {
  if (error.code === '42501') return new Error('Seu perfil não tem permissão para esta operação.');
  if (error.code === '23514') return new Error('Valor fora do permitido (não pode ser negativo).');
  return new Error(error.message);
}

export async function calcular(workspaceId, inicio, fim) {
  const { data, error } = await supabase.rpc('fator_r_calcular', { p_ws: workspaceId, p_inicio: inicio, p_fim: fim });
  if (error) throw error;
  return data;
}
export async function movimentos(companyId, limite = 60) {
  const { data, error } = await supabase.from('fator_r_movimentos').select('*').eq('company_id', companyId).order('competencia', { ascending: false }).limit(limite);
  if (error) throw error;
  return data;
}
export async function movimento(companyId, competencia) {
  const { data, error } = await supabase.from('fator_r_movimentos').select('*').eq('company_id', companyId).eq('competencia', competencia).maybeSingle();
  if (error) throw error;
  return data;
}
export async function salvarMovimento(workspaceId, dados) {
  const { error } = await supabase.from('fator_r_movimentos').upsert({ ...dados, workspace_id: workspaceId }, { onConflict: 'workspace_id,company_id,competencia' });
  if (error) throw traduzir(error);
}
export async function excluirMovimento(id) {
  const { data, error } = await supabase.from('fator_r_movimentos').delete().eq('id', id).select('id');
  if (error) throw traduzir(error);
  if (!data.length) throw new Error('Seu perfil não tem permissão para excluir lançamentos.');
}
export async function definirAcompanhar(companyId, valor) {
  const { data, error } = await supabase.from('companies').update({ fator_r: valor }).eq('id', companyId).select('id');
  if (error) throw traduzir(error);
  if (!data.length) throw new Error('Seu perfil não tem permissão para alterar empresas.');
}
export async function configuracao(workspaceId) {
  const { data, error } = await supabase.from('workspace_settings').select('fator_r_limite,fator_r_fonte').eq('workspace_id', workspaceId).maybeSingle();
  if (error) throw error;
  return data ? { limite: Number(data.fator_r_limite), fonte: data.fator_r_fonte || FONTE_PADRAO, padrao: false } : { limite: LIMITE_PADRAO, fonte: FONTE_PADRAO, padrao: true };
}
export async function salvarConfiguracao(workspaceId, limite, fonte) {
  const { error } = await supabase.from('workspace_settings').upsert({ workspace_id: workspaceId, fator_r_limite: limite, fator_r_fonte: fonte || null }, { onConflict: 'workspace_id' });
  if (error) throw traduzir(error);
}
