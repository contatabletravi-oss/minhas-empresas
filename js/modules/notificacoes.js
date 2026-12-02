// Central de notificações: lista, leitura, antecedência configurável e verificação manual.
import { iniciarPagina } from './shell.js';
import * as svc from '../services/notificacoes.js';
import { membros as listarMembros, empresasParaSelecao } from '../services/obrigacoes.js';
import { abrirDetalhes } from './obrigacao-detalhes.js';
import { esc } from '../utils/formatacao.js';

const ROTULO = { vencimento: 'Vencimento', atraso: 'Atraso', documentacao: 'Documentação', tarefa: 'Tarefa' };
const ctx = await iniciarPagina('/pages/notificacoes');
if (ctx) {
  const { main, ws, user, aviso } = ctx;
  const $ = id => document.getElementById(id);
  const estado = { somenteNaoLidas: true, pagina: 0, tamanho: 25 };
  let itens = [], membros = [], empresas = [];
  try { [membros, empresas] = await Promise.all([listarMembros(ws.id), empresasParaSelecao()]); } catch (err) { console.error(err); }

  main.innerHTML = `<div class="cabecalho"><div><h1>Notificações</h1><p class="sub" id="resumo"></p></div>
      <div class="acoes"><button class="btn" id="verificar">Verificar agora</button><button class="btn" id="todas">Marcar todas como lidas</button></div></div>
    <div class="barra"><select id="f-lidas" aria-label="Filtro"><option value="nao">Não lidas</option><option value="todas">Todas</option></select></div>
    <div id="lista"></div>
    <div class="paginacao"><button class="btn" id="ant">Anterior</button><span id="pag"></span><button class="btn" id="prox">Próxima</button></div>
    <section class="cartao" style="margin-top:1.5rem"><h2>Antecedência dos avisos de vencimento</h2>
      <p class="nota" style="margin-bottom:.6rem">Dias antes do vencimento em que você quer ser avisado (0 = no dia). Exemplo: 0, 1, 3, 7. Cada aviso é enviado uma única vez.</p>
      <div class="geracao"><label>Dias<input id="dias" style="width:14rem"></label><button class="btn btn-primario" id="salvar-dias">Salvar</button></div>
      <p class="erro" id="dias-erro" role="alert"></p>
      <p class="nota">Por enquanto os avisos aparecem aqui. O sistema já está preparado para outros canais (como e-mail) no futuro.</p></section>`;

  async function carregar() {
    $('lista').innerHTML = '<p class="vazio">Carregando…</p>';
    try {
      const r = await svc.listar(estado); itens = r.itens;
      const paginas = Math.max(1, Math.ceil(r.total / estado.tamanho));
      $('resumo').textContent = `${r.total} ${estado.somenteNaoLidas ? (r.total === 1 ? 'não lida' : 'não lidas') : (r.total === 1 ? 'notificação' : 'notificações')}`;
      $('pag').textContent = `Página ${estado.pagina + 1} de ${paginas}`; $('ant').disabled = estado.pagina === 0; $('prox').disabled = estado.pagina + 1 >= paginas;
      $('lista').innerHTML = itens.length ? itens.map(n => `<div class="cartao notif ${n.lida ? 'lida' : ''}"><div><span class="badge ${n.tipo === 'atraso' ? 'critico' : n.tipo === 'vencimento' ? 'alerta' : 'neutro'}">${esc(ROTULO[n.tipo] || n.tipo)}</span>
          <strong>${esc(n.titulo)}</strong><br><span>${esc(n.mensagem || '')}</span><br><small>${new Date(n.created_at).toLocaleString('pt-BR')}</small></div>
        <div class="acoes-linha">${n.obligation_id ? `<button class="btn btn-mini" data-acao="ver" data-id="${n.id}">Detalhes</button>` : ''}
          ${n.lida ? '' : `<button class="btn btn-mini" data-acao="lida" data-id="${n.id}">Marcar como lida</button>`}</div></div>`).join('')
        : `<p class="vazio">${estado.somenteNaoLidas ? 'Nenhuma notificação não lida. 🎉' : 'Nenhuma notificação.'}</p>`;
    } catch (err) { console.error(err); $('lista').innerHTML = `<p class="erro">Não foi possível carregar: ${esc(err.message)}</p>`; }
  }
  $('f-lidas').onchange = e => { estado.somenteNaoLidas = e.target.value === 'nao'; estado.pagina = 0; carregar(); };
  $('ant').onclick = () => { estado.pagina--; carregar(); }; $('prox').onclick = () => { estado.pagina++; carregar(); };
  $('verificar').onclick = async e => {
    e.target.disabled = true;
    try { const n = await svc.gerarMinhas(); aviso(n ? `${n} nova(s) notificação(ões).` : 'Nenhuma notificação nova.'); sessionStorage.setItem('notif-ultima', String(Date.now())); carregar(); }
    catch (err) { aviso(err.message, 'erro'); }
    e.target.disabled = false;
  };
  $('todas').onclick = async () => { try { await svc.marcarTodas(); aviso('Tudo marcado como lido.'); carregar(); } catch (err) { aviso(err.message, 'erro'); } };
  $('lista').onclick = async ev => {
    const b = ev.target.closest('[data-acao]'); if (!b) return;
    const n = itens.find(x => x.id === b.dataset.id); if (!n) return; b.disabled = true;
    try {
      if (b.dataset.acao === 'lida') { await svc.marcarLida(n.id); carregar(); return; }
      const o = await svc.obrigacaoPorId(n.obligation_id);
      if (!o) aviso('A obrigação não está mais disponível.', 'erro');
      else { await abrirDetalhes(o, membros, { workspaceId: ws.id, empresas, podeAnexar: ['administrador', 'contador', 'fiscal'].includes(ws.perfil) }); if (!n.lida) svc.marcarLida(n.id).then(carregar); }
    } catch (err) { console.error(err); aviso(err.message, 'erro'); }
    b.disabled = false;
  };
  try { $('dias').value = (await svc.diasAntecedencia(user.id)).join(', '); } catch (err) { $('dias').value = '0, 1, 3, 7'; }
  $('salvar-dias').onclick = async () => {
    $('dias-erro').textContent = '';
    try { const d = svc.lerDias($('dias').value); await svc.salvarDias(user.id, d); $('dias').value = d.join(', '); aviso('Antecedência salva.'); }
    catch (err) { $('dias-erro').textContent = err.message; }
  };
  carregar();
}
