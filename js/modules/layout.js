// Layout principal: menu recolhível, tema claro/escuro e avisos visuais.
import { supabase } from '../config/supabase.js';

export function aplicarPreferenciasLocais() {
  document.documentElement.dataset.tema = localStorage.getItem('tema') || 'claro';
  document.body.classList.toggle('menu-recolhido', localStorage.getItem('menu') === '1');
}

export function iniciarLayout(user, workspace) {
  aplicarPreferenciasLocais();
  document.getElementById('usuario-email').textContent = user.email;
  document.getElementById('workspace-nome').textContent = workspace.nome;
  document.getElementById('btn-menu').onclick = () => {
    const v = document.body.classList.toggle('menu-recolhido');
    localStorage.setItem('menu', v ? '1' : '0'); salvarPref({ menu_recolhido: v });
  };
  document.getElementById('btn-tema').onclick = () => {
    const novo = document.documentElement.dataset.tema === 'escuro' ? 'claro' : 'escuro';
    document.documentElement.dataset.tema = novo; localStorage.setItem('tema', novo); salvarPref({ tema: novo });
  };
}

// Persiste preferências no banco (não bloqueia a interface se falhar).
async function salvarPref(campos) {
  const { data: { user } } = await supabase.auth.getUser();
  const { error } = await supabase.from('user_preferences').upsert({ user_id: user.id, ...campos });
  if (error) aviso('Não foi possível salvar a preferência.', 'erro');
}

export function aviso(texto, tipo = 'ok') {
  const el = document.createElement('div');
  el.className = `aviso aviso-${tipo}`; el.setAttribute('role', 'status'); el.textContent = texto;
  document.getElementById('avisos').append(el); setTimeout(() => el.remove(), 4500);
}
