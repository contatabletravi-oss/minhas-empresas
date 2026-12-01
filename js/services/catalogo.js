// Catálogo de tipos de obrigação.
import { supabase } from '../config/supabase.js';

export async function listar({ busca = '', situacao = 'ativos' } = {}) {
  let q = supabase.from('obligation_types').select('*').order('nome');
  if (situacao === 'ativos') q = q.eq('ativo', true);
  if (situacao === 'inativos') q = q.eq('ativo', false);
  const termo = busca.trim().replace(/[,()%*]/g, ' ');
  if (termo) q = q.ilike('nome', `%${termo}%`);
  const { data, error } = await q;
  if (error) throw error;
  return data;
}

export async function listarAtivos() {
  const { data, error } = await supabase.from('obligation_types').select('id,nome,departamento').eq('ativo', true).order('nome');
  if (error) throw error;
  return data;
}

export async function criar(workspaceId, dados) {
  const { error } = await supabase.from('obligation_types').insert({ ...dados, workspace_id: workspaceId });
  if (error) throw traduzir(error);
}

export async function atualizar(id, dados) {
  const { error } = await supabase.from('obligation_types').update(dados).eq('id', id);
  if (error) throw traduzir(error);
}

// Insere modelos iniciais, ignorando os nomes que já existem.
export async function semear(workspaceId, itens) {
  const linhas = itens.map(i => ({ ...i, workspace_id: workspaceId }));
  const { error } = await supabase.from('obligation_types')
    .upsert(linhas, { onConflict: 'workspace_id,nome', ignoreDuplicates: true });
  if (error) throw traduzir(error);
}

function traduzir(error) {
  if (error.code === '23505') return new Error('Já existe um tipo de obrigação com este nome.');
  if (error.code === '42501') return new Error('Seu perfil não tem permissão para esta operação.');
  return error;
}
