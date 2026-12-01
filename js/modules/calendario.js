// Calendário fiscal: visões mensal, semanal, diária e em lista.
import { iniciarPagina } from './shell.js';
import { periodo } from '../services/painel.js';
import { empresasParaSelecao, membros as listarMembros } from '../services/obrigacoes.js';
import { abrirDetalhes } from './obrigacao-detalhes.js';
import { hojeISO, dataBR, esc } from '../utils/formatacao.js';
import { addDias, addMeses, inicioSemana, inicioMes, fimMes, tituloMes, dataExtenso, DIAS_CURTOS } from '../utils/datas.js';
import { REGIMES, STATUS_OBRIGACAO } from '../utils/rotulos.js';

// Situação visual: texto + símbolo + cor (a cor nunca é o único indicador).
export function situacaoVisual(o, hoje) {
  if (['concluida', 'transmitida'].includes(o.status_efetivo)) return 'concluida';
  if (o.status_efetivo === 'dispensada') return 'dispensada';
  if (o.status_efetivo === 'atrasada') return 'atrasada';
  if (o.data_vencimento <= addDias(hoje, 3)) return 'proxima';
  return o.status_efetivo === 'em_andamento' ? 'andamento' : 'pendente';
}
const ROTULO = { pendente: 'Pendente', andamento: 'Em andamento', proxima: 'Próxima do vencimento', atrasada: 'Atrasada', concluida: 'Concluída', dispensada: 'Dispensada' };
const SIMBOLO = { pendente: '○', andamento: '◐', proxima: '⚠', atrasada: '✖', concluida: '✔', dispensada: '–' };

const ctx = await iniciarPagina('/pages/calendario');
if (ctx) {
  const { main, ws, aviso } = ctx, hoje = hojeISO();
  const $ = id => document.getElementById(id);
  const estado = { vista: 'mes', ref: hoje, empresa: '', regime: '', status: 'todas' };
  let empresas = [], membros = [], itens = [];
  const porId = new Map();
  try { [empresas, membros] = await Promise.all([empresasParaSelecao(), listarMembros(ws.id)]); }
  catch (err) { console.error(err); aviso('Não foi possível carregar empresas e membros: ' + err.message, 'erro'); }

  main.innerHTML = `<div class="cabecalho"><div><h1>Calendário fiscal</h1><p class="sub">Vencimentos das obrigações das empresas ativas.</p></div></div>
    <div class="filtros">
      <label>Empresa<select id="c-empresa"><option value="">Todas</option>${empresas.map(e => `<option value="${e.id}">${esc(e.razao_social)}</option>`).join('')}</select></label>
      <label>Regime<select id="c-regime"><option value="">Todos</option>${Object.entries(REGIMES).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></label>
      <label>Situação<select id="c-status"><option value="todas">Todas</option><option value="abertas">Em aberto</option>${Object.entries(STATUS_OBRIGACAO).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></label>
    </div>
    <div class="cal-barra"><button class="btn" id="ant" aria-label="Período anterior">‹</button><button class="btn" id="hoje">Hoje</button><button class="btn" id="prox" aria-label="Próximo período">›</button>
      <h2 id="titulo"></h2><span style="flex:1"></span>
      <div class="alternador" role="group" aria-label="Visualização">${[['mes', 'Mês'], ['semana', 'Semana'], ['dia', 'Dia'], ['lista', 'Lista']].map(([k, n]) => `<button data-vista="${k}" aria-pressed="${k === 'mes'}">${n}</button>`).join('')}</div></div>
    <div class="legenda">${Object.keys(ROTULO).filter(k => k !== 'dispensada').map(k => `<span class="l-${k}">${SIMBOLO[k]} ${ROTULO[k]}</span>`).join('')}</div>
    <div id="area"></div>`;

  const intervalo = () => {
    const r = estado.ref;
    if (estado.vista === 'mes') { const i = inicioSemana(inicioMes(r)); return [i, addDias(i, 41)]; }
    if (estado.vista === 'semana') { const i = inicioSemana(r); return [i, addDias(i, 6)]; }
    if (estado.vista === 'dia') return [r, r];
    return [inicioMes(r), fimMes(r)];
  };
  const titulo = () => {
    const [i, f] = intervalo();
    if (estado.vista === 'dia') return dataExtenso(estado.ref);
    if (estado.vista === 'semana') return `${dataBR(i).slice(0, 5)} a ${dataBR(f).slice(0, 5)}`;
    return tituloMes(estado.ref);
  };
  const chip = o => { porId.set(o.id, o); const s = situacaoVisual(o, hoje);
    return `<button class="chip v-${s}" data-id="${o.id}" title="${esc(o.razao_social)} — ${esc(o.tipo_nome || o.titulo || 'Sem tipo')} (${ROTULO[s]})">${SIMBOLO[s]} ${esc(o.razao_social)} · ${esc(o.tipo_nome || o.titulo || 'Sem tipo')}</button>`; };
  const porDia = () => { const m = new Map(); itens.forEach(o => { if (!m.has(o.data_vencimento)) m.set(o.data_vencimento, []); m.get(o.data_vencimento).push(o); }); return m; };

  function desenhar() {
    porId.clear(); $('titulo').textContent = titulo();
    const dias = porDia(), area = $('area'), [i] = intervalo();
    if (estado.vista === 'mes') {
      const mesRef = estado.ref.slice(0, 7);
      area.innerHTML = `<div class="cal-mes">${DIAS_CURTOS.map(d => `<div class="cal-cab">${d}</div>`).join('')}${Array.from({ length: 42 }, (_, n) => {
        const d = addDias(i, n), l = dias.get(d) || [];
        return `<div class="cal-dia ${d.slice(0, 7) !== mesRef ? 'fora' : ''} ${d === hoje ? 'hoje' : ''}"><button class="cal-num" data-dia="${d}" aria-label="Abrir ${dataBR(d)}">${+d.slice(8)}</button>
          ${l.slice(0, 3).map(chip).join('')}${l.length > 3 ? `<button class="mais" data-dia="${d}">+${l.length - 3} mais</button>` : ''}</div>`; }).join('')}</div>`;
    } else if (estado.vista === 'semana') {
      area.innerHTML = `<div class="cal-semana">${Array.from({ length: 7 }, (_, n) => { const d = addDias(i, n), l = dias.get(d) || [];
        return `<div class="col ${d === hoje ? 'hoje' : ''}"><h3>${DIAS_CURTOS[n]} ${dataBR(d).slice(0, 5)}</h3>${l.map(chip).join('') || '<p class="nota">Sem vencimentos</p>'}</div>`; }).join('')}</div>`;
    } else {
      const l = estado.vista === 'dia' ? (dias.get(estado.ref) || []) : itens;
      area.innerHTML = l.length ? `<div class="rolagem"><table class="tabela"><thead><tr><th>Vencimento</th><th>Empresa</th><th>Obrigação</th><th>Situação</th></tr></thead><tbody>
        ${l.map(o => { porId.set(o.id, o); const s = situacaoVisual(o, hoje);
          return `<tr><td>${dataBR(o.data_vencimento)}</td><td><a href="/pages/empresa?id=${o.company_id}">${esc(o.razao_social)}</a></td>
            <td><button class="link" data-id="${o.id}">${esc(o.tipo_nome || o.titulo || 'Sem tipo')}</button></td>
            <td><span class="badge ${s === 'atrasada' ? 'critico' : s === 'concluida' ? 'ok' : s === 'proxima' ? 'alerta' : 'neutro'}">${SIMBOLO[s]} ${ROTULO[s]}</span></td></tr>`; }).join('')}</tbody></table></div>`
        : '<p class="vazio">Nenhum vencimento neste período.</p>';
    }
  }

  async function carregar() {
    const [de, ate] = intervalo();
    $('area').innerHTML = '<p class="vazio">Carregando…</p>';
    try {
      const r = await periodo(estado, de, ate); itens = r.itens; desenhar();
      if (r.cortado) $('area').insertAdjacentHTML('beforeend', '<p class="nota">Há mais de 5.000 registros no período; refine os filtros.</p>');
    } catch (err) { console.error(err); $('area').innerHTML = `<p class="erro">Não foi possível carregar: ${esc(err.message)}</p>`; }
  }
  const mover = n => {
    const v = estado.vista;
    estado.ref = v === 'semana' ? addDias(estado.ref, 7 * n) : v === 'dia' ? addDias(estado.ref, n) : addMeses(estado.ref, n);
    carregar();
  };
  $('ant').onclick = () => mover(-1); $('prox').onclick = () => mover(1);
  $('hoje').onclick = () => { estado.ref = hoje; carregar(); };
  [['c-empresa', 'empresa'], ['c-regime', 'regime'], ['c-status', 'status']].forEach(([id, k]) => { $(id).onchange = e => { estado[k] = e.target.value; carregar(); }; });
  const mudarVista = v => { estado.vista = v; document.querySelectorAll('[data-vista]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.vista === v))); carregar(); };
  document.querySelectorAll('[data-vista]').forEach(b => { b.onclick = () => mudarVista(b.dataset.vista); });
  $('area').onclick = e => {
    const c = e.target.closest('[data-id]'); if (c && porId.get(c.dataset.id)) return abrirDetalhes(porId.get(c.dataset.id), membros, { workspaceId: ws.id, empresas, podeAnexar: ['administrador', 'contador', 'fiscal'].includes(ws.perfil) });
    const d = e.target.closest('[data-dia]'); if (d) { estado.ref = d.dataset.dia; mudarVista('dia'); }
  };
  carregar();
}
