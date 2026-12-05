// Calendário unificado: obrigações (vencimento) + tarefas (prazo).
// Visões: mensal, semanal, diária e lista. Filtro por tipo, empresa e situação.
import { iniciarPagina } from './shell.js';
import { periodo } from '../services/painel.js';
import { periodoTarefas } from '../services/tarefas.js';
import { empresasParaSelecao, membros as listarMembros } from '../services/obrigacoes.js';
import { abrirDetalhes } from './obrigacao-detalhes.js';
import { abrirFormularioTarefa } from './tarefa-form.js';
import { hojeISO, dataBR, esc } from '../utils/formatacao.js';
import { addDias, addMeses, inicioSemana, inicioMes, fimMes, tituloMes, dataExtenso, DIAS_CURTOS } from '../utils/datas.js';
import { REGIMES, STATUS_OBRIGACAO, STATUS_TAREFA, PRIORIDADES } from '../utils/rotulos.js';

// Situação visual de obrigação
function situacaoObrigacao(o, hoje) {
  if (['concluida', 'transmitida'].includes(o.status_efetivo)) return 'concluida';
  if (o.status_efetivo === 'dispensada') return 'dispensada';
  if (o.status_efetivo === 'atrasada') return 'atrasada';
  if (o.data_vencimento <= addDias(hoje, 3)) return 'proxima';
  return o.status_efetivo === 'em_andamento' ? 'andamento' : 'pendente';
}

// Situação visual de tarefa
function situacaoTarefa(t, hoje) {
  if (t.status === 'concluida') return 'concluida';
  if (t.status === 'cancelada') return 'dispensada';
  if (t.prazo && t.prazo < hoje) return 'atrasada';
  if (t.prazo && t.prazo <= addDias(hoje, 3)) return 'proxima';
  return t.status === 'em_andamento' ? 'andamento' : 'pendente';
}

const ROTULO = {
  pendente: 'Pendente', andamento: 'Em andamento', proxima: 'Próxima',
  atrasada: 'Atrasada', concluida: 'Concluída', dispensada: 'Dispensada/Cancelada'
};
const SIMBOLO = {
  pendente: '○', andamento: '◐', proxima: '⚠',
  atrasada: '✖', concluida: '✔', dispensada: '–'
};

const ctx = await iniciarPagina('/pages/calendario');
if (ctx) {
  // Garante CSS do calendário
  if (!document.querySelector('link[href*="calendario.css"]')) {
    const l = document.createElement('link');
    l.rel = 'stylesheet'; l.href = '/css/calendario.css';
    document.head.append(l);
  }

  const { main, ws, aviso, podeObrigacoes } = ctx;
  const hoje = hojeISO();
  const $ = id => document.getElementById(id);

  // Deep link: ?data=YYYY-MM-DD&vista=dia|semana|mes|lista&tipo=todos|obrigacoes|tarefas
  const params = new URLSearchParams(location.search);
  const estado = {
    vista: params.get('vista') || 'mes',
    ref: params.get('data') || hoje,
    empresa: params.get('empresa') || '',
    regime: '',
    status: 'todas',
    tipo: params.get('tipo') || 'todos' // todos | obrigacoes | tarefas
  };

  let empresas = [], membros = [];
  /** @type {Array<{kind:'obrigacao'|'tarefa', id:string, data:string, titulo:string, empresa:string, company_id?:string, situacao:string, raw:any}>} */
  let eventos = [];
  const porId = new Map(); // key = kind:id

  try {
    [empresas, membros] = await Promise.all([empresasParaSelecao(), listarMembros(ws.id)]);
  } catch (err) {
    console.error(err);
    aviso('Não foi possível carregar empresas e membros: ' + err.message, 'erro');
  }

  main.innerHTML = `
    <div class="cabecalho">
      <div>
        <h1>Calendário</h1>
        <p class="sub">Obrigações fiscais e prazos de tarefas em um só lugar.</p>
      </div>
      <div class="acoes">
        <a class="btn" href="/pages/tarefas">Abrir tarefas</a>
        <a class="btn" href="/pages/obrigacoes">Abrir obrigações</a>
      </div>
    </div>

    <div class="filtros">
      <label>Mostrar
        <select id="c-tipo">
          <option value="todos" ${estado.tipo === 'todos' ? 'selected' : ''}>Tudo</option>
          <option value="obrigacoes" ${estado.tipo === 'obrigacoes' ? 'selected' : ''}>Só obrigações</option>
          <option value="tarefas" ${estado.tipo === 'tarefas' ? 'selected' : ''}>Só tarefas</option>
        </select>
      </label>
      <label>Empresa
        <select id="c-empresa">
          <option value="">Todas</option>
          ${empresas.map(e => `<option value="${e.id}" ${estado.empresa === e.id ? 'selected' : ''}>${esc(e.razao_social)}</option>`).join('')}
        </select>
      </label>
      <label>Regime
        <select id="c-regime">
          <option value="">Todos</option>
          ${Object.entries(REGIMES).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}
        </select>
      </label>
      <label>Situação
        <select id="c-status">
          <option value="todas">Todas</option>
          <option value="abertas">Em aberto</option>
          <option value="atrasada">Atrasadas</option>
          <option value="concluida">Concluídas</option>
        </select>
      </label>
    </div>

    <div class="cal-barra">
      <button class="btn" id="ant" aria-label="Período anterior">‹</button>
      <button class="btn" id="hoje">Hoje</button>
      <button class="btn" id="prox" aria-label="Próximo período">›</button>
      <h2 id="titulo-periodo"></h2>
      <span class="espaco" style="flex:1"></span>
      <div class="alternador" role="group" aria-label="Vista">
        <button type="button" data-vista="mes" aria-pressed="${estado.vista === 'mes'}">Mês</button>
        <button type="button" data-vista="semana" aria-pressed="${estado.vista === 'semana'}">Semana</button>
        <button type="button" data-vista="dia" aria-pressed="${estado.vista === 'dia'}">Dia</button>
        <button type="button" data-vista="lista" aria-pressed="${estado.vista === 'lista'}">Lista</button>
      </div>
    </div>

    <div class="legenda">
      <span class="l-pendente">Pendente</span>
      <span class="l-andamento">Em andamento</span>
      <span class="l-proxima">Próxima</span>
      <span class="l-atrasada">Atrasada</span>
      <span class="l-concluida">Concluída</span>
      <span class="l-obrigacao">Obrigação</span>
      <span class="l-tarefa">Tarefa</span>
    </div>

    <div id="area"></div>
  `;

  function intervalo() {
    const v = estado.vista, r = estado.ref;
    if (v === 'semana') {
      const ini = inicioSemana(r);
      return [ini, addDias(ini, 6)];
    }
    if (v === 'dia') return [r, r];
    if (v === 'lista') {
      // Lista: mês de referência ± um pouco, ou mês inteiro
      return [inicioMes(r), fimMes(r)];
    }
    // mês: grade completa (dias do mês anterior/próximo)
    const ini = inicioSemana(inicioMes(r));
    const fim = addDias(inicioSemana(fimMes(r)), 6);
    return [ini, fim];
  }

  function tituloPeriodo() {
    if (estado.vista === 'dia') return dataExtenso(estado.ref);
    if (estado.vista === 'semana') {
      const [de, ate] = intervalo();
      return `${dataBR(de)} – ${dataBR(ate)}`;
    }
    return tituloMes(estado.ref);
  }

  /** Normaliza obrigação → evento */
  function evObrigacao(o) {
    const sit = situacaoObrigacao(o, hoje);
    return {
      kind: 'obrigacao',
      id: o.id,
      data: o.data_vencimento,
      titulo: o.tipo_nome || o.titulo || 'Obrigação',
      empresa: o.razao_social || '',
      company_id: o.company_id,
      situacao: sit,
      raw: o
    };
  }

  /** Normaliza tarefa → evento */
  function evTarefa(t) {
    const sit = situacaoTarefa(t, hoje);
    return {
      kind: 'tarefa',
      id: t.id,
      data: t.prazo,
      titulo: t.titulo,
      empresa: t.empresa_nome || '',
      company_id: t.company_id,
      situacao: sit,
      prioridade: t.prioridade,
      raw: t
    };
  }

  function filtrarSituacao(lista) {
    if (estado.status === 'todas') return lista;
    if (estado.status === 'abertas') {
      return lista.filter(e => !['concluida', 'dispensada'].includes(e.situacao));
    }
    if (estado.status === 'atrasada') return lista.filter(e => e.situacao === 'atrasada');
    if (estado.status === 'concluida') return lista.filter(e => e.situacao === 'concluida');
    return lista;
  }

  function chipHtml(ev) {
    const key = `${ev.kind}:${ev.id}`;
    porId.set(key, ev);
    const tipoCls = ev.kind === 'tarefa' ? 'chip-tarefa' : 'chip-obrigacao';
    const prefix = ev.kind === 'tarefa' ? '✓ ' : '';
    const prio = ev.prioridade === 'urgente' || ev.prioridade === 'alta'
      ? ` · ${PRIORIDADES[ev.prioridade]}` : '';
    return `<button type="button" class="chip v-${ev.situacao} ${tipoCls}" data-key="${key}"
      title="${esc(ev.titulo)}${ev.empresa ? ' — ' + esc(ev.empresa) : ''}${prio}">
      ${prefix}${esc(ev.titulo)}
    </button>`;
  }

  function eventosDoDia(dia) {
    return eventos.filter(e => e.data === dia);
  }

  function desenharMes() {
    const [de] = intervalo();
    const inicio = inicioMes(estado.ref);
    const fim = fimMes(estado.ref);
    let html = '<div class="cal-mes">';
    DIAS_CURTOS.forEach(d => { html += `<div class="cal-cab">${d}</div>`; });

    let cursor = de;
    for (let i = 0; i < 42; i++) {
      const fora = cursor < inicio || cursor > fim;
      const ehHoje = cursor === hoje;
      const doDia = eventosDoDia(cursor);
      const max = 3;
      html += `<div class="cal-dia${fora ? ' fora' : ''}${ehHoje ? ' hoje' : ''}" data-dia="${cursor}">
        <button type="button" class="cal-num" data-dia="${cursor}">${Number(cursor.slice(8))}</button>
        ${doDia.slice(0, max).map(chipHtml).join('')}
        ${doDia.length > max ? `<button type="button" class="mais" data-dia="${cursor}">+${doDia.length - max} mais</button>` : ''}
      </div>`;
      cursor = addDias(cursor, 1);
      if (i >= 34 && cursor > fim && (i + 1) % 7 === 0) break;
    }
    html += '</div>';
    $('area').innerHTML = html;
  }

  function desenharSemana() {
    const ini = inicioSemana(estado.ref);
    let html = '<div class="cal-semana">';
    for (let i = 0; i < 7; i++) {
      const d = addDias(ini, i);
      const doDia = eventosDoDia(d);
      html += `<div class="col${d === hoje ? ' hoje' : ''}">
        <h3>${DIAS_CURTOS[(new Date(d + 'T12:00:00')).getDay()]} ${dataBR(d)}</h3>
        ${doDia.length ? doDia.map(chipHtml).join('') : '<p class="vazio" style="font-size:.8rem;margin:.5rem 0">—</p>'}
      </div>`;
    }
    html += '</div>';
    $('area').innerHTML = html;
  }

  function desenharDia() {
    const doDia = eventosDoDia(estado.ref);
    if (!doDia.length) {
      $('area').innerHTML = '<p class="vazio">Nenhum evento neste dia.</p>';
      return;
    }
    const obrig = doDia.filter(e => e.kind === 'obrigacao');
    const taref = doDia.filter(e => e.kind === 'tarefa');
    let html = '';
    if (obrig.length) {
      html += `<div class="cartao"><h2>Obrigações (${obrig.length})</h2>
        <div class="rolagem"><table class="tabela"><thead><tr>
          <th>Empresa</th><th>Obrigação</th><th>Situação</th>
        </tr></thead><tbody>
        ${obrig.map(e => {
          porId.set(`obrigacao:${e.id}`, e);
          return `<tr>
            <td>${e.company_id ? `<a href="/pages/empresa?id=${e.company_id}">${esc(e.empresa)}</a>` : '—'}</td>
            <td><button class="link" data-key="obrigacao:${e.id}">${esc(e.titulo)}</button></td>
            <td><span class="badge ${e.situacao === 'atrasada' ? 'critico' : e.situacao === 'concluida' ? 'ok' : e.situacao === 'proxima' ? 'alerta' : 'neutro'}">${SIMBOLO[e.situacao]} ${ROTULO[e.situacao]}</span></td>
          </tr>`;
        }).join('')}
        </tbody></table></div></div>`;
    }
    if (taref.length) {
      html += `<div class="cartao"><h2>Tarefas (${taref.length})</h2>
        <div class="rolagem"><table class="tabela"><thead><tr>
          <th>Título</th><th>Prioridade</th><th>Empresa</th><th>Situação</th>
        </tr></thead><tbody>
        ${taref.map(e => {
          porId.set(`tarefa:${e.id}`, e);
          return `<tr>
            <td><button class="link" data-key="tarefa:${e.id}">${esc(e.titulo)}</button></td>
            <td>${PRIORIDADES[e.prioridade] || '—'}</td>
            <td>${esc(e.empresa || '—')}</td>
            <td><span class="badge ${e.situacao === 'atrasada' ? 'critico' : e.situacao === 'concluida' ? 'ok' : e.situacao === 'proxima' ? 'alerta' : 'neutro'}">${SIMBOLO[e.situacao]} ${ROTULO[e.situacao]}</span></td>
          </tr>`;
        }).join('')}
        </tbody></table></div></div>`;
    }
    $('area').innerHTML = html;
  }

  function desenharLista() {
    const lista = [...eventos].sort((a, b) => a.data.localeCompare(b.data) || a.titulo.localeCompare(b.titulo));
    if (!lista.length) {
      $('area').innerHTML = '<p class="vazio">Nenhum evento neste período.</p>';
      return;
    }
    $('area').innerHTML = `
      <div class="rolagem"><table class="tabela">
        <thead><tr>
          <th>Data</th><th>Tipo</th><th>Título</th><th>Empresa</th><th>Situação</th>
        </tr></thead>
        <tbody>
          ${lista.map(e => {
            porId.set(`${e.kind}:${e.id}`, e);
            return `<tr>
              <td>${dataBR(e.data)}</td>
              <td><span class="badge ${e.kind === 'tarefa' ? 'info' : 'neutro'}">${e.kind === 'tarefa' ? 'Tarefa' : 'Obrigação'}</span></td>
              <td><button class="link" data-key="${e.kind}:${e.id}">${esc(e.titulo)}</button></td>
              <td>${e.company_id ? `<a href="/pages/empresa?id=${e.company_id}">${esc(e.empresa)}</a>` : esc(e.empresa || '—')}</td>
              <td><span class="badge ${e.situacao === 'atrasada' ? 'critico' : e.situacao === 'concluida' ? 'ok' : e.situacao === 'proxima' ? 'alerta' : 'neutro'}">${SIMBOLO[e.situacao]} ${ROTULO[e.situacao]}</span></td>
            </tr>`;
          }).join('')}
        </tbody>
      </table></div>`;
  }

  function desenhar() {
    porId.clear();
    $('titulo-periodo').textContent = tituloPeriodo();
    if (estado.vista === 'mes') desenharMes();
    else if (estado.vista === 'semana') desenharSemana();
    else if (estado.vista === 'dia') desenharDia();
    else desenharLista();
  }

  async function carregar() {
    const [de, ate] = intervalo();
    $('area').innerHTML = '<div class="carregando"><span class="spinner"></span> Carregando…</div>';
    try {
      const promises = [];
      if (estado.tipo !== 'tarefas') {
        promises.push(
          periodo({ empresa: estado.empresa, regime: estado.regime, status: 'todas' }, de, ate)
            .then(r => r.itens.map(evObrigacao))
        );
      } else {
        promises.push(Promise.resolve([]));
      }
      if (estado.tipo !== 'obrigacoes') {
        promises.push(
          periodoTarefas({ empresa: estado.empresa, de, ate })
            .then(lista => lista.map(evTarefa))
        );
      } else {
        promises.push(Promise.resolve([]));
      }

      const [obrigacoes, tarefas] = await Promise.all(promises);
      eventos = filtrarSituacao([...obrigacoes, ...tarefas]);
      desenhar();
    } catch (err) {
      console.error(err);
      $('area').innerHTML = `<p class="erro">Não foi possível carregar: ${esc(err.message)}</p>`;
    }
  }

  function abrirEvento(key) {
    const ev = porId.get(key);
    if (!ev) return;
    if (ev.kind === 'obrigacao') {
      abrirDetalhes(ev.raw, membros, {
        workspaceId: ws.id,
        empresas,
        podeAnexar: podeObrigacoes
      });
    } else {
      abrirFormularioTarefa({
        workspaceId: ws.id,
        tarefa: ev.raw,
        empresas,
        membros,
        aoSalvar: msg => { aviso(msg); carregar(); }
      });
    }
  }

  // Navegação
  const mover = n => {
    const v = estado.vista;
    estado.ref = v === 'semana' ? addDias(estado.ref, 7 * n)
      : v === 'dia' ? addDias(estado.ref, n)
      : addMeses(estado.ref, n);
    carregar();
  };
  $('ant').onclick = () => mover(-1);
  $('prox').onclick = () => mover(1);
  $('hoje').onclick = () => { estado.ref = hoje; carregar(); };

  [['c-empresa', 'empresa'], ['c-regime', 'regime'], ['c-status', 'status'], ['c-tipo', 'tipo']]
    .forEach(([id, k]) => {
      $(id).onchange = e => { estado[k] = e.target.value; carregar(); };
    });

  const mudarVista = v => {
    estado.vista = v;
    document.querySelectorAll('[data-vista]').forEach(b =>
      b.setAttribute('aria-pressed', String(b.dataset.vista === v))
    );
    carregar();
  };
  document.querySelectorAll('[data-vista]').forEach(b => {
    b.onclick = () => mudarVista(b.dataset.vista);
  });

  $('area').onclick = e => {
    const keyEl = e.target.closest('[data-key]');
    if (keyEl) return abrirEvento(keyEl.dataset.key);
    const diaEl = e.target.closest('[data-dia]');
    if (diaEl) {
      estado.ref = diaEl.dataset.dia;
      mudarVista('dia');
    }
  };

  carregar();
}
