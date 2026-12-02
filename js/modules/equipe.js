// Equipe: membros, perfis, convites e descrição das permissões.
import { iniciarPagina } from './shell.js';
import * as svc from '../services/equipe.js';
import { dataBR, esc } from '../utils/formatacao.js';
import { PERFIS, PERFIS_DESCRICAO } from '../utils/rotulos.js';

const ctx = await iniciarPagina('/pages/equipe');
if (ctx) {
  const { main, ws, user, aviso } = ctx, admin = ws.perfil === 'administrador';
  const $ = id => document.getElementById(id);
  let membros = [];
  const opcoesPerfil = atual => Object.entries(PERFIS).map(([k, v]) => `<option value="${k}" ${atual === k ? 'selected' : ''}>${v}</option>`).join('');

  main.innerHTML = `<div class="cabecalho"><div><h1>Equipe</h1><p class="sub">Quem tem acesso a este ambiente e o que cada perfil pode fazer.</p></div></div>
    <section class="cartao"><h2>Membros</h2><div class="rolagem"><table class="tabela"><thead><tr><th>E-mail</th><th>Perfil</th><th>Situação</th><th>Desde</th></tr></thead><tbody id="membros"></tbody></table></div></section>
    ${admin ? `<section class="cartao"><h2>Convidar</h2>
      <div class="geracao"><label>E-mail<input type="email" id="c-email" style="width:18rem" placeholder="pessoa@exemplo.com"></label>
        <label>Perfil<select id="c-perfil">${opcoesPerfil('auxiliar')}</select></label><button class="btn btn-primario" id="c-enviar">Criar convite</button></div>
      <p class="erro" id="c-erro" role="alert"></p>
      <p class="nota">O sistema não envia e-mails. Avise a pessoa para criar uma conta <strong>com este mesmo e-mail</strong> e aceitar o convite ao entrar.
        <button class="link" id="copiar" style="color:var(--marca);width:auto">Copiar link de acesso</button></p>
      <div id="convites"></div></section>` : ''}
    <section class="cartao"><h2>Perfis e permissões</h2><div class="rolagem"><table class="tabela"><tbody>
      ${Object.entries(PERFIS).map(([k, v]) => `<tr><td><strong>${v}</strong></td><td>${PERFIS_DESCRICAO[k]}</td></tr>`).join('')}</tbody></table></div>
      <p class="nota">As permissões são aplicadas pelo banco de dados, não apenas pela tela.</p></section>`;

  async function carregarMembros() {
    $('membros').innerHTML = '<tr><td colspan="4" class="vazio-td">Carregando…</td></tr>';
    try {
      membros = await svc.equipe(ws.id);
      $('membros').innerHTML = membros.map(m => `<tr><td>${esc(m.email)}${m.user_id === user.id ? ' <small>(você)</small>' : ''}</td>
        <td>${admin ? `<select data-perfil="${m.membro_id}" aria-label="Perfil de ${esc(m.email)}">${opcoesPerfil(m.perfil)}</select>` : esc(PERFIS[m.perfil])}</td>
        <td>${admin ? `<button class="btn btn-mini" data-ativo="${m.membro_id}">${m.ativo ? 'Desativar' : 'Reativar'}</button> ` : ''}<span class="badge ${m.ativo ? 'ok' : 'neutro'}">${m.ativo ? 'Ativo' : 'Inativo'}</span></td>
        <td>${dataBR(m.created_at.slice(0, 10))}</td></tr>`).join('');
    } catch (err) { console.error(err); $('membros').innerHTML = `<tr><td colspan="4" class="erro">Não foi possível carregar: ${esc(err.message)}</td></tr>`; }
  }
  async function carregarConvites() {
    if (!admin) return;
    try {
      const l = await svc.convites(ws.id);
      $('convites').innerHTML = l.length ? `<table class="tabela"><thead><tr><th>Convites pendentes</th><th>Perfil</th><th></th></tr></thead><tbody>
        ${l.map(c => `<tr><td>${esc(c.email)}</td><td>${PERFIS[c.perfil]}</td><td class="acoes-td"><button class="btn btn-mini" data-cancelar="${c.id}">Cancelar</button></td></tr>`).join('')}</tbody></table>` : '<p class="nota">Nenhum convite pendente.</p>';
    } catch (err) { $('convites').innerHTML = `<p class="erro">${esc(err.message)}</p>`; }
  }

  $('membros').onchange = async ev => {
    const s = ev.target.closest('[data-perfil]'); if (!s) return;
    const m = membros.find(x => x.membro_id === s.dataset.perfil);
    if (m.user_id === user.id && !confirm('Você está alterando o seu próprio perfil. Continuar?')) { s.value = m.perfil; return; }
    try { await svc.alterarMembro(m.membro_id, { perfil: s.value }); aviso('Perfil atualizado.'); }
    catch (err) { aviso(err.message, 'erro'); s.value = m.perfil; }
    carregarMembros();
  };
  $('membros').onclick = async ev => {
    const b = ev.target.closest('[data-ativo]'); if (!b) return;
    const m = membros.find(x => x.membro_id === b.dataset.ativo);
    if (!confirm(m.ativo ? `Desativar ${m.email}? A pessoa perde o acesso a este ambiente.` : `Reativar ${m.email}?`)) return;
    b.disabled = true;
    try { await svc.alterarMembro(m.membro_id, { ativo: !m.ativo }); aviso(m.ativo ? 'Membro desativado.' : 'Membro reativado.'); }
    catch (err) { aviso(err.message, 'erro'); }
    carregarMembros();
  };
  if (admin) {
    $('c-enviar').onclick = async e => {
      $('c-erro').textContent = ''; e.target.disabled = true;
      try { await svc.convidar(ws.id, $('c-email').value, $('c-perfil').value); $('c-email').value = ''; aviso('Convite criado.'); carregarConvites(); }
      catch (err) { $('c-erro').textContent = err.message; }
      e.target.disabled = false;
    };
    $('copiar').onclick = async () => { try { await navigator.clipboard.writeText(location.origin + '/login'); aviso('Link copiado.'); } catch { aviso(location.origin + '/login'); } };
    $('convites').onclick = async ev => {
      const b = ev.target.closest('[data-cancelar]'); if (!b || !confirm('Cancelar este convite?')) return;
      try { await svc.cancelarConvite(b.dataset.cancelar); aviso('Convite cancelado.'); carregarConvites(); } catch (err) { aviso(err.message, 'erro'); }
    };
  }
  carregarMembros(); carregarConvites();
}
