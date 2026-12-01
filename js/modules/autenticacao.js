// Autenticação e workspace do usuário (Supabase Auth).
import { supabase } from '../config/supabase.js';

export async function entrar(email, senha) {
  const { error } = await supabase.auth.signInWithPassword({ email, password: senha });
  if (error) throw new Error(traduzir(error.message));
}

export async function cadastrar(email, senha) {
  const { data, error } = await supabase.auth.signUp({ email, password: senha });
  if (error) throw new Error(traduzir(error.message));
  return { precisaConfirmar: !data.session };
}

export const sair = async () => { await supabase.auth.signOut(); location.href = '/login'; };

// Garante sessão ativa; redireciona ao login caso contrário.
export async function exigirSessao() {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) { location.href = '/login'; return null; }
  return session.user;
}

// Workspace do usuário via função do banco (null se ainda não existir).
export async function obterWorkspace() {
  const { data, error } = await supabase.rpc('meu_workspace');
  if (error) throw error;
  return data?.[0] ?? null;
}

export async function criarWorkspace(nome) {
  const { error } = await supabase.rpc('criar_workspace', { p_nome: nome });
  if (error) throw new Error(traduzir(error.message));
}

function traduzir(msg) {
  const mapa = {
    'Invalid login credentials': 'E-mail ou senha incorretos.',
    'Email not confirmed': 'Confirme seu e-mail antes de entrar.',
    'User already registered': 'Este e-mail já está cadastrado.'
  };
  for (const k in mapa) if (msg.includes(k)) return mapa[k];
  if (msg.includes('at least')) return 'A senha deve ter no mínimo 6 caracteres.';
  return msg;
}
