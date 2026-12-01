// Dashboard: "O que precisa da sua atenção" e próximos vencimentos, com filtros e duas visualizações.
import { dashboard } from '../services/painel.js';
import { empresasParaSelecao, membros as listarMembros } from '../services/obrigacoes.js';
import { listarAtivos } from '../services/catalogo.js';
import { abrirDetalhes } from './obrigacao-detalhes.js';
import { hojeISO, dataBR, esc } from '../utils/formatacao.js';
import { addDias, dataExtenso } from '../utils/datas.js';
import { REGIMES, STATUS_OBRIGACAO } from '../utils/rotulos.js';

export async function montarPainel(el, { ws, aviso }) {
  const hoje = hojeISO();
  const f = { empresa: '', regime: '', tipo: '', competencia: '', de: '', ate: '', status: 'abertas' };
  let modo = 'empresa', dados = { vencidas: [], proximas: [], cortadas: false };
  let empresas = [], tipos = [], membros = [];
  try { [empresas, tipos, membros] = await Promise.all([empresasParaSelecao(), listarAtivos(), listarMembros(ws.id)]); }
  catch (err) { console.error(err); aviso('Não foi possível carregar os filtros: ' + err.message, 'erro'); }

  el.innerHTML = `
    <div class="filtros painel-filtros">
      <label>Empresa<select id="p-empresa"><option value="">Todas</option>${empresas.map(e => `<option value="${e.id}">${esc(e.razao_social)}</option>`).join('')}</select></label>
      <label>Regime<select id="p-regime"><option value="">Todos</option>${Object.entries(REGIMES).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></label>
      <label>Tipo<select id="p-tipo"><option value="">Todos</option>${tipos.map(t => `<option value="${t.id}">${esc(t.nome)}</option>`).join('')}</select></label>
      <label>Competência<input type="month" id="p-comp"></label>
      <label>Vencimento de<input type="date" id="p-de"></label>
      <label>Vencimento até<input type="date" id="p-ate"></label>
      <label>Situação<select id="p-status"><option value="abertas">Em aberto</option><option value="todas">Todas</option>${Object.entries(STATUS_OBRIGACAO).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></label>
    </div>
    <p class="nota" style="margin:-.5rem 0 1rem">Os filtros valem para as listas abaixo; os indicadores acima contam tudo.</p>
    <h2>O que precisa da sua atenção</h2><div class="atencao" id="atencao"></div>
    <div class="cabecalho"><h2>Próximos vencimentos</h2>
      <div class="alternador" role="group" aria-label="Visualização"><button id="v-empresa" aria-pressed="true">Por empresa</button><button id="v-lista" aria-pressed="false">Lista geral</button></div></div>
    <div id="proximos"></div>`;
  const $ = id => el.querySelector('#' + id);
  const porId = new Map();

  const item = o => { porId.set(o.id, o); return `<li><button class="link" data-id="${o.id}">${esc(o.razao_social)} — ${esc(o.tipo_nome || o.titulo || 'Sem tipo')}<br><small>${dataBR(o.data_vencimento)}${o.status_efetivo === 'atrasada' ? ' · atrasada' : ''}</small></button></li>`; };
  const cartao = (titulo, lista, classe) => `<div class="cartao ${lista.length ? classe : ''}"><h3>${titulo}<span class="badge ${lista.length ? classe || 'neutro' : 'neutro'}">${lista.length}</span></h3>
    ${lista.length ? `<ul class="lista-item">${lista.slice(0, 6).map(item).join('')}</ul>${lista.length > 6 ? `<p class="nota">e mais ${lista.length - 6}. Veja todas em Obrigações.</p>` : ''}` : '<p class="nota">Nada por aqui.</p>'}</div>`;

  function desenhar() {
    porId.clear();
    const abertasProx = dados.proximas, todas = [...dados.vencidas, ...dados.proximas];
    const em3 = addDias(hoje, 3);
    $('atencao').innerHTML =
      cartao('Obrigações vencidas', dados.vencidas, 'critico') +
      cartao('Vencem hoje ou nos próximos 3 dias', abertasProx.filter(o => o.data_vencimento <= em3), 'alerta') +
      cartao('Sem responsável', todas.filter(o => !o.responsavel_id), 'alerta') +
      cartao('Aguardando documentação', todas.filter(o => o.status === 'aguardando_documentacao'), 'alerta');
    if (!abertasProx.length) { $('proximos').innerHTML = '<p class="vazio">Nenhum vencimento no período.</p>'; return; }
    if (modo === 'empresa') {
      const grupos = new Map();
      abertasProx.forEach(o => { if (!grupos.has(o.company_id)) grupos.set(o.company_id, []); grupos.get(o.company_id).push(o); });
      $('proximos').innerHTML = [...grupos.values()].map(l => `<div class="cartao grupo"><h3><a href="/pages/empresa?id=${l[0].company_id}">${esc(l[0].razao_social)}</a></h3>
        <ul class="lista-item">${l.map(o => `<li><button class="link" data-id="${(porId.set(o.id, o), o.id)}">${dataBR(o.data_vencimento)} — ${esc(o.tipo_nome || o.titulo || 'Sem tipo')} <small>· ${STATUS_OBRIGACAO[o.status_efetivo]}</small></button></li>`).join('')}</ul></div>`).join('');
    } else {
      const dias = new Map();
      abertasProx.forEach(o => { if (!dias.has(o.data_vencimento)) dias.set(o.data_vencimento, []); dias.get(o.data_vencimento).push(o); });
      $('proximos').innerHTML = [...dias.entries()].map(([d, l]) => `<div class="grupo"><h3>${dataExtenso(d)}${d === hoje ? ' (hoje)' : ''}</h3>
        <div class="rolagem"><table class="tabela"><tbody>${l.map(o => `<tr><td><a href="/pages/empresa?id=${o.company_id}">${esc(o.razao_social)}</a></td>
          <td><button class="link" data-id="${(porId.set(o.id, o), o.id)}">${esc(o.tipo_nome || o.titulo || 'Sem tipo')}</button></td>
          <td><span class="badge neutro">${STATUS_OBRIGACAO[o.status_efetivo]}</span></td></tr>`).join('')}</tbody></table></div></div>`).join('');
    }
    if (dados.cortadas) $('proximos').insertAdjacentHTML('beforeend', '<p class="nota">Há mais registros do que o limite exibido. Use os filtros para refinar.</p>');
  }

  async function carregar() {
    $('proximos').innerHTML = '<p class="vazio">Carregando…</p>';
    try { dados = await dashboard(f, hoje); desenhar(); }
    catch (err) { console.error(err); $('proximos').innerHTML = `<p class="erro">Não foi possível carregar: ${esc(err.message)}</p>`; }
  }
  [['p-empresa', 'empresa'], ['p-regime', 'regime'], ['p-tipo', 'tipo'], ['p-comp', 'competencia'], ['p-de', 'de'], ['p-ate', 'ate'], ['p-status', 'status']]
    .forEach(([id, k]) => { $(id).onchange = e => { f[k] = e.target.value; carregar(); }; });
  const alternar = m => { modo = m; $('v-empresa').setAttribute('aria-pressed', String(m === 'empresa')); $('v-lista').setAttribute('aria-pressed', String(m === 'lista')); desenhar(); };
  $('v-empresa').onclick = () => alternar('empresa'); $('v-lista').onclick = () => alternar('lista');
  el.onclick = e => { const b = e.target.closest('[data-id]'); if (b && porId.get(b.dataset.id)) abrirDetalhes(porId.get(b.dataset.id), membros, { workspaceId: ws.id, empresas, podeAnexar: ['administrador', 'contador', 'fiscal'].includes(ws.perfil) }); };
  await carregar();
}
