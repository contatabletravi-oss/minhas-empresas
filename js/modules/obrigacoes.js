// Lista de obrigações: filtros avançados, chips de status, seleção e ações em lote.
import { iniciarPagina } from './shell.js';
import {
  listar, obter, concluir, cancelar, contagensRapidas,
  concluirLote, cancelarLote, statusLote, atribuirLote,
  empresasParaSelecao, membros as listarMembros
} from '../services/obrigacoes.js';
import { listarAtivos } from '../services/catalogo.js';
import { abrirFormulario } from './obrigacao-form.js';
import { abrirDetalhes } from './obrigacao-detalhes.js';
import { dataBR, hojeISO, esc } from '../utils/formatacao.js';
import {
  STATUS_OBRIGACAO, STATUS_FINAIS, STATUS_EDITAVEIS,
  DEPARTAMENTOS
} from '../utils/rotulos.js';

const CHIPS = [
  { key: 'abertas', rotulo: 'Em aberto' },
  { key: 'atrasada', rotulo: 'Atrasadas', critico: true },
  { key: 'pendente', rotulo: 'Pendentes' },
  { key: 'em_andamento', rotulo: 'Em andamento' },
  { key: 'aguardando_documentacao', rotulo: 'Aguard. doc.' },
  { key: 'aguardando_cliente', rotulo: 'Aguard. cliente' },
  { key: 'todas', rotulo: 'Todas' }
];

const ctx = await iniciarPagina('/pages/obrigacoes');
if (ctx) {
  const { main, ws, user, podeObrigacoes, aviso } = ctx;
  const $ = id => document.getElementById(id);
  const estado = {
    empresa: '', tipo: '', competencia: '', de: '', ate: '',
    status: 'abertas', departamento: '', responsavel: '', busca: '',
    pagina: 0, tamanho: 25
  };
  let empresas = [], tipos = [], membros = [], itensAtuais = [], contagens = {};
  const selecionados = new Set();
  const emailDe = id => membros.find(m => m.user_id === id)?.email || '—';

  try {
    [empresas, tipos, membros] = await Promise.all([
      empresasParaSelecao(), listarAtivos(), listarMembros(ws.id)
    ]);
  } catch (err) {
    console.error(err);
    aviso('Não foi possível carregar empresas, tipos ou membros: ' + err.message, 'erro');
  }

  main.innerHTML = `
    <div class="cabecalho">
      <div>
        <h1>Obrigações</h1>
        <p class="sub" id="resumo"></p>
      </div>
      <div class="acoes">
        <button type="button" class="btn btn-filtros" id="btn-avancado" aria-expanded="false">
          Filtros <span class="seta">▾</span>
        </button>
        ${podeObrigacoes ? `
          <a class="btn" href="/pages/importar#obrigacoes">Importar</a>
          <button class="btn btn-primario" id="nova">Nova obrigação</button>
        ` : ''}
      </div>
    </div>

    <div class="status-chips" id="chips" role="group" aria-label="Filtro rápido por situação">
      ${CHIPS.map(c => `
        <button type="button" class="status-chip${c.critico ? ' critico' : ''}"
          data-status="${c.key}" aria-pressed="${estado.status === c.key}">
          ${c.rotulo}<span class="n" data-n="${c.key}">–</span>
        </button>`).join('')}
    </div>

    <div class="filtros-avancados" id="painel-filtros" hidden>
      <div class="grade-filtros">
        <label>Busca
          <input type="search" id="f-busca" placeholder="Título ou observações" value="">
        </label>
        <label>Empresa
          <select id="f-empresa">
            <option value="">Todas</option>
            ${empresas.map(e => `<option value="${e.id}">${esc(e.razao_social)}</option>`).join('')}
          </select>
        </label>
        <label>Tipo
          <select id="f-tipo">
            <option value="">Todos</option>
            ${tipos.map(t => `<option value="${t.id}">${esc(t.nome)}</option>`).join('')}
          </select>
        </label>
        <label>Departamento
          <select id="f-dept">
            <option value="">Todos</option>
            ${Object.entries(DEPARTAMENTOS).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}
          </select>
        </label>
        <label>Responsável
          <select id="f-resp">
            <option value="">Todos</option>
            <option value="minhas">Minhas</option>
            <option value="nenhum">Sem responsável</option>
            ${membros.map(m => `<option value="${m.user_id}">${esc(m.email)}</option>`).join('')}
          </select>
        </label>
        <label>Competência
          <input type="month" id="f-comp">
        </label>
        <label>Vencimento de
          <input type="date" id="f-de">
        </label>
        <label>Vencimento até
          <input type="date" id="f-ate">
        </label>
      </div>
      <div class="acoes-filtro">
        <button type="button" class="btn btn-sm" id="limpar-filtros">Limpar filtros</button>
      </div>
    </div>

    <div class="tags-ativas" id="tags"></div>

    ${podeObrigacoes ? `
    <div class="lote-bar" id="lote-bar" hidden>
      <strong id="lote-n">0 selecionadas</strong>
      <select id="lote-status">
        <option value="">Alterar situação…</option>
        ${Object.entries(STATUS_EDITAVEIS).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}
      </select>
      <button class="btn btn-sm" id="lote-status-ok">Aplicar</button>
      <span class="sep"></span>
      <select id="lote-resp">
        <option value="">Atribuir a…</option>
        ${membros.map(m => `<option value="${m.user_id}">${esc(m.email)}</option>`).join('')}
        <option value="__nenhum">Remover responsável</option>
      </select>
      <button class="btn btn-sm" id="lote-resp-ok">Atribuir</button>
      <span class="sep"></span>
      <button class="btn btn-sm btn-primario" id="lote-concluir">Concluir</button>
      <button class="btn btn-sm btn-danger" id="lote-cancelar">Cancelar</button>
      <button class="btn btn-sm btn-ghost" id="lote-limpar">Limpar seleção</button>
    </div>` : ''}

    <div class="rolagem">
      <table class="tabela">
        <thead>
          <tr>
            ${podeObrigacoes ? '<th class="chk-col"><input type="checkbox" id="chk-all" title="Selecionar página" aria-label="Selecionar todas da página"></th>' : ''}
            <th>Empresa</th>
            <th>Obrigação</th>
            <th>Compet.</th>
            <th>Vencimento</th>
            <th>Responsável</th>
            <th>Situação</th>
            <th></th>
          </tr>
        </thead>
        <tbody id="linhas"></tbody>
      </table>
    </div>
    <div class="paginacao">
      <button class="btn" id="ant">Anterior</button>
      <span id="pag"></span>
      <button class="btn" id="prox">Próxima</button>
    </div>
  `;

  // --- Helpers ---
  function badgeStatus(s) {
    const cls = s === 'atrasada' ? 'critico'
      : s === 'concluida' || s === 'transmitida' ? 'ok'
      : s === 'proxima' || s === 'aguardando_documentacao' || s === 'aguardando_cliente' ? 'alerta'
      : s === 'em_andamento' ? 'info' : 'neutro';
    return `<span class="badge ${cls}">${STATUS_OBRIGACAO[s] || s}</span>`;
  }

  function atualizarChips() {
    document.querySelectorAll('.status-chip').forEach(btn => {
      const key = btn.dataset.status;
      btn.setAttribute('aria-pressed', String(estado.status === key));
      const n = btn.querySelector('[data-n]');
      if (n && contagens[key] !== undefined) n.textContent = contagens[key];
    });
  }

  function tagsAtivas() {
    const tags = [];
    if (estado.busca) tags.push(['busca', `Busca: “${estado.busca}”`]);
    if (estado.empresa) {
      const e = empresas.find(x => x.id === estado.empresa);
      tags.push(['empresa', `Empresa: ${e?.razao_social || '…'}`]);
    }
    if (estado.tipo) {
      const t = tipos.find(x => x.id === estado.tipo);
      tags.push(['tipo', `Tipo: ${t?.nome || '…'}`]);
    }
    if (estado.departamento) tags.push(['departamento', `Depto: ${DEPARTAMENTOS[estado.departamento]}`]);
    if (estado.responsavel === 'minhas') tags.push(['responsavel', 'Responsável: Minhas']);
    else if (estado.responsavel === 'nenhum') tags.push(['responsavel', 'Sem responsável']);
    else if (estado.responsavel) {
      const m = membros.find(x => x.user_id === estado.responsavel);
      tags.push(['responsavel', `Resp: ${m?.email || '…'}`]);
    }
    if (estado.competencia) tags.push(['competencia', `Competência: ${estado.competencia}`]);
    if (estado.de) tags.push(['de', `De: ${dataBR(estado.de)}`]);
    if (estado.ate) tags.push(['ate', `Até: ${dataBR(estado.ate)}`]);

    const el = $('tags');
    if (!tags.length) { el.innerHTML = ''; return; }
    el.innerHTML = tags.map(([k, label]) =>
      `<span class="tag-filtro">${esc(label)} <button type="button" data-limpar="${k}" aria-label="Remover filtro">×</button></span>`
    ).join('');
  }

  function atualizarLoteBar() {
    const bar = $('lote-bar');
    if (!bar) return;
    const n = selecionados.size;
    bar.hidden = n === 0;
    const label = $('lote-n');
    if (label) label.textContent = `${n} selecionada${n !== 1 ? 's' : ''}`;
  }

  function renderLinhas(itens) {
    const colSpan = podeObrigacoes ? 8 : 7;
    if (!itens.length) {
      $('linhas').innerHTML = `<tr><td colspan="${colSpan}" class="vazio-td">Nenhuma obrigação encontrada. Ajuste os filtros ou use “Nova obrigação”.</td></tr>`;
      return;
    }
    const hoje = hojeISO();
    $('linhas').innerHTML = itens.map(o => {
      const nome = o.tipo?.nome || o.titulo || 'Sem tipo';
      const emp = o.empresa?.razao_social || '—';
      const atrasada = o.status_efetivo === 'atrasada' || (o.data_vencimento < hoje && !STATUS_FINAIS.includes(o.status_efetivo));
      const checked = selecionados.has(o.id) ? 'checked' : '';
      return `<tr data-id="${o.id}">
        ${podeObrigacoes ? `<td class="chk-col"><input type="checkbox" class="chk" value="${o.id}" ${checked}></td>` : ''}
        <td><a href="/pages/empresa?id=${o.company_id}"><strong>${esc(emp)}</strong></a></td>
        <td>
          <button type="button" class="link" data-acao="detalhes" data-id="${o.id}">${esc(nome)}</button>
          ${o.departamento && o.departamento !== 'fiscal' ? `<br><small>${DEPARTAMENTOS[o.departamento] || o.departamento}</small>` : ''}
        </td>
        <td class="comp-badge">${o.competencia ? o.competencia.slice(0, 7) : '—'}</td>
        <td class="${atrasada ? 'erro' : ''}">${dataBR(o.data_vencimento)}</td>
        <td><small>${esc(emailDe(o.responsavel_id))}</small></td>
        <td>${badgeStatus(o.status_efetivo)}</td>
        <td class="acoes-td">
          <div class="acoes-linha">
            <button type="button" class="btn-mini" data-acao="detalhes" data-id="${o.id}">Detalhes</button>
            ${podeObrigacoes ? `
              ${STATUS_FINAIS.includes(o.status_efetivo) ? '' : `<button type="button" class="btn-mini" data-acao="concluir" data-id="${o.id}">Concluir</button>`}
              <button type="button" class="btn-mini" data-acao="editar" data-id="${o.id}">Editar</button>
              <button type="button" class="btn-mini" data-acao="cancelar" data-id="${o.id}">Cancelar</button>
            ` : ''}
          </div>
        </td>
      </tr>`;
    }).join('');

    // checkbox handlers
    if (podeObrigacoes) {
      document.querySelectorAll('.chk').forEach(c => {
        c.onchange = () => {
          if (c.checked) selecionados.add(c.value);
          else selecionados.delete(c.value);
          syncChkAll();
          atualizarLoteBar();
        };
      });
      syncChkAll();
    }
  }

  function syncChkAll() {
    const all = $('chk-all');
    if (!all) return;
    const checks = [...document.querySelectorAll('.chk')];
    if (!checks.length) { all.checked = false; all.indeterminate = false; return; }
    const n = checks.filter(c => c.checked).length;
    all.checked = n === checks.length;
    all.indeterminate = n > 0 && n < checks.length;
  }

  async function carregarContagens() {
    try {
      // Contagens com os mesmos filtros avançados, variando só o status
      const base = {
        empresa: estado.empresa, tipo: estado.tipo, competencia: estado.competencia,
        de: estado.de, ate: estado.ate, departamento: estado.departamento,
        responsavel: estado.responsavel, busca: estado.busca
      };
      contagens = await contagensRapidas(base, user.id);
      // "todas" ≈ soma aproximada (não exata por sobreposição, mas útil)
      contagens.todas = Object.entries(contagens)
        .filter(([k]) => k !== 'abertas' && k !== 'todas')
        .reduce((s, [, v]) => s + v, 0) || contagens.abertas || 0;
      atualizarChips();
    } catch (err) {
      console.error('contagens', err);
    }
  }

  async function carregar() {
    $('linhas').innerHTML = `<tr><td colspan="${podeObrigacoes ? 8 : 7}" class="vazio-td">Carregando…</td></tr>`;
    tagsAtivas();
    try {
      const { itens, total } = await listar({ ...estado }, user.id);
      itensAtuais = itens;
      // Remove da seleção IDs que não estão mais na página atual (mantém seleção cross-page)
      const paginas = Math.max(1, Math.ceil(total / estado.tamanho));
      $('resumo').textContent = `${total} obrigação${total !== 1 ? 'ões' : ''} encontrada${total !== 1 ? 's' : ''}`;
      $('pag').textContent = `Página ${estado.pagina + 1} de ${paginas}`;
      $('ant').disabled = estado.pagina === 0;
      $('prox').disabled = estado.pagina + 1 >= paginas;
      renderLinhas(itens);
      atualizarLoteBar();
      carregarContagens(); // async, não bloqueia
    } catch (err) {
      console.error(err);
      $('linhas').innerHTML = `<tr><td colspan="${podeObrigacoes ? 8 : 7}" class="erro">Não foi possível carregar: ${esc(err.message)}</td></tr>`;
    }
  }

  // --- Eventos filtros ---
  $('btn-avancado').onclick = () => {
    const painel = $('painel-filtros');
    const aberto = painel.hidden;
    painel.hidden = !aberto;
    $('btn-avancado').setAttribute('aria-expanded', String(aberto));
  };

  document.querySelectorAll('.status-chip').forEach(btn => {
    btn.onclick = () => {
      estado.status = btn.dataset.status;
      estado.pagina = 0;
      atualizarChips();
      carregar();
    };
  });

  let tBusca;
  $('f-busca').oninput = e => {
    clearTimeout(tBusca);
    tBusca = setTimeout(() => {
      estado.busca = e.target.value.trim();
      estado.pagina = 0;
      carregar();
    }, 350);
  };

  const bindSelect = (id, key) => {
    $(id).onchange = e => {
      estado[key] = e.target.value;
      estado.pagina = 0;
      carregar();
    };
  };
  bindSelect('f-empresa', 'empresa');
  bindSelect('f-tipo', 'tipo');
  bindSelect('f-dept', 'departamento');
  bindSelect('f-resp', 'responsavel');
  bindSelect('f-comp', 'competencia');
  bindSelect('f-de', 'de');
  bindSelect('f-ate', 'ate');

  $('limpar-filtros').onclick = () => {
    estado.empresa = estado.tipo = estado.competencia = estado.de = estado.ate = '';
    estado.departamento = estado.responsavel = estado.busca = '';
    estado.pagina = 0;
    ['f-empresa', 'f-tipo', 'f-dept', 'f-resp', 'f-comp', 'f-de', 'f-ate', 'f-busca']
      .forEach(id => { const el = $(id); if (el) el.value = ''; });
    carregar();
  };

  $('tags').onclick = e => {
    const btn = e.target.closest('[data-limpar]');
    if (!btn) return;
    const k = btn.dataset.limpar;
    estado[k] = '';
    const map = {
      busca: 'f-busca', empresa: 'f-empresa', tipo: 'f-tipo', departamento: 'f-dept',
      responsavel: 'f-resp', competencia: 'f-comp', de: 'f-de', ate: 'f-ate'
    };
    if (map[k] && $(map[k])) $(map[k]).value = '';
    estado.pagina = 0;
    carregar();
  };

  $('ant').onclick = () => { estado.pagina--; carregar(); };
  $('prox').onclick = () => { estado.pagina++; carregar(); };

  // --- Seleção ---
  if (podeObrigacoes) {
    $('chk-all').onchange = e => {
      document.querySelectorAll('.chk').forEach(c => {
        c.checked = e.target.checked;
        if (e.target.checked) selecionados.add(c.value);
        else selecionados.delete(c.value);
      });
      atualizarLoteBar();
    };

    $('lote-limpar').onclick = () => {
      selecionados.clear();
      document.querySelectorAll('.chk').forEach(c => { c.checked = false; });
      syncChkAll();
      atualizarLoteBar();
    };

    $('lote-status-ok').onclick = async () => {
      const status = $('lote-status').value;
      if (!status || !selecionados.size) return;
      if (!confirm(`Alterar situação de ${selecionados.size} obrigação(ões) para “${STATUS_EDITAVEIS[status]}”?`)) return;
      try {
        const n = await statusLote([...selecionados], status);
        aviso(`${n} obrigação(ões) atualizada(s).`);
        selecionados.clear();
        carregar();
      } catch (err) { aviso(err.message, 'erro'); }
    };

    $('lote-resp-ok').onclick = async () => {
      const v = $('lote-resp').value;
      if (!v || !selecionados.size) return;
      try {
        const n = await atribuirLote([...selecionados], v === '__nenhum' ? null : v);
        aviso(`${n} obrigação(ões) atribuída(s).`);
        selecionados.clear();
        carregar();
      } catch (err) { aviso(err.message, 'erro'); }
    };

    $('lote-concluir').onclick = async () => {
      if (!selecionados.size) return;
      if (!confirm(`Marcar ${selecionados.size} obrigação(ões) como concluída(s)?`)) return;
      try {
        const n = await concluirLote([...selecionados]);
        aviso(`${n} obrigação(ões) concluída(s).`);
        selecionados.clear();
        carregar();
      } catch (err) { aviso(err.message, 'erro'); }
    };

    $('lote-cancelar').onclick = async () => {
      if (!selecionados.size) return;
      if (!confirm(`Cancelar ${selecionados.size} obrigação(ões)? O histórico é mantido.`)) return;
      try {
        const n = await cancelarLote([...selecionados]);
        aviso(`${n} obrigação(ões) cancelada(s).`);
        selecionados.clear();
        carregar();
      } catch (err) { aviso(err.message, 'erro'); }
    };
  }

  // --- Ações por linha ---
  const form = obrigacao => abrirFormulario({
    workspaceId: ws.id, obrigacao, empresas, tipos, membros,
    empresaId: estado.empresa,
    aoSalvar: msg => { aviso(msg); carregar(); }
  });
  if (podeObrigacoes) $('nova').onclick = () => form(null);

  $('linhas').onclick = async ev => {
    const b = ev.target.closest('[data-acao]');
    if (!b) return;
    const { acao, id } = b.dataset;
    b.disabled = true;
    try {
      if (acao === 'detalhes') {
        const lin = itensAtuais.find(i => i.id === id);
        const reg = await obter(id);
        await abrirDetalhes({
          ...reg,
          status_efetivo: lin?.status_efetivo || reg.status,
          razao_social: lin?.empresa?.razao_social,
          tipo_nome: lin?.tipo?.nome
        }, membros, { workspaceId: ws.id, empresas, podeAnexar: podeObrigacoes });
      } else if (acao === 'editar') {
        form(await obter(id));
      } else if (acao === 'concluir') {
        if (confirm('Marcar esta obrigação como concluída hoje?')) {
          await concluir(id);
          aviso('Obrigação concluída.');
          carregar();
        }
      } else if (acao === 'cancelar') {
        if (confirm('Cancelar esta obrigação? O registro e o histórico são mantidos.')) {
          await cancelar(id);
          aviso('Obrigação cancelada.');
          carregar();
        }
      }
    } catch (err) {
      console.error(err);
      aviso(err.message, 'erro');
    }
    b.disabled = false;
  };

  carregar();
}
