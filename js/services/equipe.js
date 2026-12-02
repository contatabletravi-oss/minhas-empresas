// Equipe, convites e troca de ambiente. A autorização real está no banco (RLS e gatilhos).
import { supabase } from '../config/supabase.js';

function traduzir(error) {
  if (error.code === '23505') return new Error('Já existe um convite pendente para este e-mail.');
  if (error.code === '23514') return new Error('E-mail inválido.');
  if (error.code === '42501') return new Error('Seu perfil não tem permissão para esta operação.');
  return new Error(error.message);
}

export async function equipe(wsId) {
  const { data, error } = await supabase.rpc('listar_equipe', { p_ws: wsId });
  if (error) throw traduzir(error);
  return data;
}
export async function alterarMembro(membroId, campos) {
  const { data, error } = await supabase.from('workspace_members').update(campos).eq('id', membroId).select('id');
  if (error) throw traduzir(error);
  if (!data.length) throw new Error('Seu perfil não tem permissão para alterar membros.');
}
export async function convites(wsId) {
  const { data, error } = await supabase.from('workspace_invites').select('*').eq('workspace_id', wsId).eq('status', 'pendente').order('created_at', { ascending: false });
  if (error) throw traduzir(error);
  return data;
}
export async function convidar(wsId, email, perfil) {
  const { error } = await supabase.from('workspace_invites').insert({ workspace_id: wsId, email: email.trim().toLowerCase(), perfil });
  if (error) throw traduzir(error);
}
export async function cancelarConvite(id) {
  const { error } = await supabase.from('workspace_invites').update({ status: 'cancelado' }).eq('id', id);
  if (error) throw traduzir(error);
}
export async function meusConvites() {
  const { data, error } = await supabase.rpc('meus_convites');
  if (error) throw error;
  return data;
}
export async function aceitarConvite(id) {
  const { error } = await supabase.rpc('aceitar_convite', { p_id: id });
  if (error) throw new Error(error.message);
}
export async function recusarConvite(id) {
  const { error } = await supabase.rpc('recusar_convite', { p_id: id });
  if (error) throw new Error(error.message);
}
export async function meusWorkspaces() {
  const { data, error } = await supabase.rpc('meus_workspaces');
  if (error) throw error;
  return data;
}
export async function trocarWorkspace(id) {
  const { error } = await supabase.rpc('trocar_workspace', { p_ws: id });
  if (error) throw new Error(error.message);
}
