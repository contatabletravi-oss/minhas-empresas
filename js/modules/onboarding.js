// Primeiro acesso: aceitar um convite recebido ou criar o próprio ambiente.
import { meusConvites, aceitarConvite, recusarConvite } from '../services/equipe.js';
import { criarWorkspace } from './autenticacao.js';
import { esc } from '../utils/formatacao.js';
import { PERFIS } from '../utils/rotulos.js';

export async function mostrarOnboarding() {
  let convites = [];
  try { convites = await meusConvites(); } catch (err) { console.error(err); }   // se a migration 0007 ainda não rodou, segue sem convites
  document.body.innerHTML = `<div class="login"><div class="login-caixa">
    <h1>Bem-vindo</h1>
    ${convites.length ? `<p class="sub">Você foi convidado para:</p>${convites.map(c => `<div style="margin-bottom:.75rem"><strong>${esc(c.workspace_nome)}</strong> — ${esc(PERFIS[c.perfil] || c.perfil)}<br>
      <button class="btn btn-primario" data-a="${c.id}">Aceitar convite</button> <button class="btn" data-r="${c.id}">Recusar</button></div>`).join('')}
      <hr style="border:0;border-top:1px solid var(--linha);margin:1rem 0"><p class="sub">Ou crie o seu próprio ambiente:</p>` : '<p class="sub">Dê um nome ao escritório. Você será o administrador.</p>'}
    <form id="form-ws"><label class="campo">Nome do escritório<input id="ws-nome" required minlength="2"></label>
      <p class="erro" id="ws-erro" role="alert"></p><button class="btn ${convites.length ? '' : 'btn-primario'}" style="width:100%">Criar ambiente</button></form></div></div>`;
  document.querySelectorAll('[data-a],[data-r]').forEach(b => { b.onclick = async () => {
    b.disabled = true;
    try { if (b.dataset.a) { await aceitarConvite(b.dataset.a); location.href = '/'; } else { await recusarConvite(b.dataset.r); location.reload(); } }
    catch (err) { document.getElementById('ws-erro').textContent = err.message; b.disabled = false; }
  }; });
  document.getElementById('form-ws').onsubmit = async e => {
    e.preventDefault();
    try { await criarWorkspace(document.getElementById('ws-nome').value); location.reload(); }
    catch (err) { document.getElementById('ws-erro').textContent = err.message; }
  };
}
