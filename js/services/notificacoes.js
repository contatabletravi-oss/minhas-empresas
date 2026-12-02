// Notificações do usuário e preferências de antecedência.
import { supabase } from '../config/supabase.js';

export async function gerarMinhas() {
  const { data, error } = await supabase.rpc('gerar_minhas_notificacoes');
  if (error) throw error;
  return data;
}
export async function listar({ somenteNaoLidas = true, pagina = 0, tamanho = 25 } = {}) {
  let q = supabase.from('notifications').select('*', { count: 'exact' }).order('created_at', { ascending: false })
    .range(pagina * tamanho, pagina * tamanho + tamanho - 1);
  if (somenteNaoLidas) q = q.eq('lida', false);
  const { data, count, error } = await q;
  if (error) throw error;
  return { itens: data, total: count ?? 0 };
}
export async function contarNaoLidas() {
  const { count, error } = await supabase.from('notifications').select('id', { count: 'exact', head: true }).eq('lida', false);
  if (error) throw error;
  return count ?? 0;
}
export async function marcarLida(id) {
  const { error } = await supabase.from('notifications').update({ lida: true }).eq('id', id);
  if (error) throw error;
}
export async function marcarTodas() {
  const { error } = await supabase.from('notifications').update({ lida: true }).eq('lida', false);
  if (error) throw error;
}
export async function obrigacaoPorId(id) {
  const { data, error } = await supabase.from('obligations_painel').select('*').eq('id', id).maybeSingle();
  if (error) throw error;
  return data;
}

// ---------- Preferências ----------
export async function diasAntecedencia(userId) {
  const { data, error } = await supabase.from('user_preferences').select('dias_antecedencia').eq('user_id', userId).maybeSingle();
  if (error) throw error;
  return data?.dias_antecedencia || [0, 1, 3, 7];
}
export async function salvarDias(userId, dias) {
  const { error } = await supabase.from('user_preferences').upsert({ user_id: userId, dias_antecedencia: dias });
  if (error) throw error;
}
// "0, 1, 3, 7" -> [0,1,3,7] (inteiros de 0 a 60, sem repetição, no máximo 8 valores)
export function lerDias(texto) {
  const v = [...new Set(String(texto).split(/[,;\s]+/).filter(Boolean).map(Number))];
  if (!v.length) throw new Error('Informe ao menos um número de dias.');
  if (v.some(n => !Number.isInteger(n) || n < 0 || n > 60)) throw new Error('Use apenas números inteiros de 0 a 60, separados por vírgula.');
  if (v.length > 8) throw new Error('Use no máximo 8 valores.');
  return v.sort((a, b) => a - b);
}
