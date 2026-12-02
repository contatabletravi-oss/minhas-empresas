// Sino de notificações no cabeçalho: gera os alertas do usuário (no máximo a cada 30 min) e mostra o total não lido.
import { supabase } from '../config/supabase.js';

export async function iniciarSino() {
  const el = document.getElementById('sino-n');
  if (!el) return;
  try {
    const ultima = Number(sessionStorage.getItem('notif-ultima') || 0);
    if (Date.now() - ultima > 30 * 60 * 1000) {
      const { error } = await supabase.rpc('gerar_minhas_notificacoes');
      if (!error) sessionStorage.setItem('notif-ultima', String(Date.now()));
    }
    const { count, error } = await supabase.from('notifications').select('id', { count: 'exact', head: true }).eq('lida', false);
    if (!error && count) { el.textContent = count > 99 ? '99+' : String(count); el.hidden = false; }
  } catch (err) { console.error(err); }
}
