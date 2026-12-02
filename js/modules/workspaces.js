// Seletor de ambiente (quando o usuário participa de mais de um) e aviso de convites pendentes.
import { meusWorkspaces, trocarWorkspace, meusConvites, aceitarConvite, recusarConvite } from '../services/equipe.js';
import { esc } from '../utils/formatacao.js';
import { PERFIS } from '../utils/rotulos.js';

export async function iniciarSeletor(ws) {
  try {
    const lista = await meusWorkspaces();
    const el = document.getElementById('workspace-nome');
    if (lista.length > 1 && el) {
      const sel = document.createElement('select'); sel.setAttribute('aria-label', 'Ambiente de trabalho'); sel.className = 'btn';
      sel.innerHTML = lista.map(w => `<option value="${w.id}" ${w.id === ws.id ? 'selected' : ''}>${esc(w.nome)}</option>`).join('');
      sel.onchange = async () => { try { await trocarWorkspace(sel.value); location.href = '/'; } catch (err) { alert(err.message); sel.value = ws.id; } };
      el.replaceChildren(sel);
    }
  } catch (err) { console.error(err); }
  try {
    const convites = await meusConvites();
    if (!convites.length) return;
    const box = document.createElement('div');
    box.style.cssText = 'position:fixed;left:1rem;bottom:1rem;z-index:45;max-width:22rem;background:var(--superficie);color:var(--tinta);border:1px solid var(--marca);border-radius:8px;padding:.75rem 1rem;box-shadow:0 4px 16px rgba(0,0,0,.2)';
    box.setAttribute('role', 'status');
    box.innerHTML = `<strong>Convite${convites.length > 1 ? 's' : ''} pendente${convites.length > 1 ? 's' : ''}</strong>` + convites.map(c =>
      `<p style="margin:.5rem 0 .25rem">${esc(c.workspace_nome)} — ${esc(PERFIS[c.perfil] || c.perfil)}</p>
       <button class="btn btn-primario btn-mini" data-a="${c.id}">Aceitar</button> <button class="btn btn-mini" data-r="${c.id}">Recusar</button>`).join('');
    box.onclick = async e => {
      const a = e.target.closest('[data-a]'), r = e.target.closest('[data-r]'); if (!a && !r) return;
      e.target.disabled = true;
      try { if (a) { await aceitarConvite(a.dataset.a); location.href = '/'; } else { await recusarConvite(r.dataset.r); box.remove(); } }
      catch (err) { alert(err.message); e.target.disabled = false; }
    };
    document.body.append(box);
  } catch (err) { console.error(err); }
}
