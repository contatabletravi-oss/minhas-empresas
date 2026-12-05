// Layout principal: menu recolhível, tema claro/escuro e avisos visuais.
import { supabase } from '../config/supabase.js';

export function aplicarPreferenciasLocais() {
  document.documentElement.dataset.tema = localStorage.getItem('tema') || 'claro';
  // Em mobile não aplicamos menu-recolhido por padrão
  if (!window.matchMedia('(max-width: 860px)').matches) {
    document.body.classList.toggle('menu-recolhido', localStorage.getItem('menu') === '1');
  }
}

export function iniciarLayout(user, workspace) {
  aplicarPreferenciasLocais();
  const emailEl = document.getElementById('usuario-email');
  const wsEl = document.getElementById('workspace-nome');
  if (emailEl) emailEl.textContent = user.email;
  if (wsEl) wsEl.textContent = workspace.nome;

  // Tema
  const btnTema = document.getElementById('btn-tema');
  if (btnTema) {
    btnTema.onclick = () => {
      const novo = document.documentElement.dataset.tema === 'escuro' ? 'claro' : 'escuro';
      document.documentElement.dataset.tema = novo;
      localStorage.setItem('tema', novo);
      salvarPref({ tema: novo });
    };
  }

  // Persiste recolhimento vindo do shell (desktop)
  document.addEventListener('menu-toggle', (e) => {
    salvarPref({ menu_recolhido: e.detail?.recolhido ?? false });
  });
}

// Persiste preferências no banco (não bloqueia a interface se falhar).
async function salvarPref(campos) {
  try {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    const { error } = await supabase.from('user_preferences').upsert({ user_id: user.id, ...campos });
    if (error) aviso('Não foi possível salvar a preferência.', 'erro');
  } catch (_) { /* silencioso */ }
}

export function aviso(texto, tipo = 'ok') {
  const el = document.createElement('div');
  el.className = `aviso aviso-${tipo}`;
  el.setAttribute('role', 'status');
  el.textContent = texto;
  const container = document.getElementById('avisos');
  if (container) {
    container.append(el);
    setTimeout(() => el.remove(), 4500);
  }
}
