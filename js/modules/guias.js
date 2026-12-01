// Impostos e guias: acompanhamento por empresa, competência e situação de pagamento.
import { iniciarPagina } from './shell.js';
import { listar, atualizar, obter, tiposUsados as buscarTipos } from '../services/guias.js';
import { baixar } from '../services/documentos.js';
import { empresasParaSelecao } from '../services/obrigacoes.js';
import { abrirFormularioGuia } from './guia-form.js';
import { dataBR, moeda, hojeISO, esc } from '../utils/formatacao.js';
import { STATUS_GUIA } from '../utils/rotulos.js';

const ctx = await iniciarPagina('/pages/guias');
if (ctx) {
  const { main, ws, podeObrigacoes, aviso } = ctx;
  const $ = id => document.getElementById(id);
  const estado = { empresa: '', tipo: '', competencia: '', de: '', ate: '', status: 'abertas', pagina: 0, tamanho: 25 };
  let empresas = [], tipos = [], itens = [];
  try { [empresas, tipos] = await Promise.all([empresasParaSelecao(), buscarTipos()]); }
  catch (err) { console.error(err); aviso('Não foi possível carregar empresas e tipos: ' + err.message, 'erro'); }

  main.innerHTML = `<div class="cabecalho"><div><h1>Impostos e guias</h1><p class="sub" id="resumo"></p></div>
      ${podeObrigacoes ? '<button class="btn btn-primario" id="nova">Nova guia</button>' : ''}</div>
    <div class="filtros">
      <label>Empresa<select id="f-empresa"><option value="">Todas</option>${empresas.map(e => `<option value="${e.id}">${esc(e.razao_social)}</option>`).join('')}</select></label>
      <label>Imposto<input type="search" id="f-tipo" placeholder="ex.: DAS"></label>
      <label>Competência<input type="month" id="f-comp"></label>
      <label>Vencimento de<input type="date" id="f-de"></label><label>Vencimento até<input type="date" id="f-ate"></label>
      <label>Situação<select id="f-status"><option value="abertas">A pagar (em aberto)</option><option value="todas">Todas</option>${Object.entries(STATUS_GUIA).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></label></div>
    <div class="rolagem"><table class="tabela"><thead><tr><th>Empresa</th><th>Imposto</th><th>Compet.</th><th>Valor</th><th>Vencimento</th><th>Situação</th><th>Arquivos</th><th></th></tr></thead>
      <tbody id="linhas"></tbody></table></div>
    <div class="paginacao"><button class="btn" id="ant">Anterior</button><span id="pag"></span><button class="btn" id="prox">Próxima</button></div>`;

  const classe = s => s === 'vencido' ? 'critico' : s === 'pago' ? 'ok' : s === 'aguardando_pagamento' || s === 'guia_emitida' ? 'alerta' : 'neutro';
  async function carregar() {
    $('linhas').innerHTML = '<tr><td colspan="8" class="vazio-td">Carregando…</td></tr>';
    try {
      const r = await listar(estado); itens = r.itens;
      const paginas = Math.max(1, Math.ceil(r.total / estado.tamanho));
      $('resumo').textContent = `${r.total} ${r.total === 1 ? 'guia' : 'guias'}`;
      $('pag').textContent = `Página ${estado.pagina + 1} de ${paginas}`; $('ant').disabled = estado.pagina === 0; $('prox').disabled = estado.pagina + 1 >= paginas;
      $('linhas').innerHTML = itens.length ? itens.map(g => `<tr>
        <td><a href="/pages/empresa?id=${g.company_id}">${esc(g.razao_social)}</a></td><td>${esc(g.tipo_imposto)}${g.numero_guia ? `<br><small>Guia ${esc(g.numero_guia)}</small>` : ''}</td>
        <td>${dataBR(g.competencia).slice(3)}</td><td>${g.valor === null ? '—' : moeda(g.valor)}</td><td>${g.data_vencimento ? dataBR(g.data_vencimento) : '—'}</td>
        <td><span class="badge ${classe(g.status_efetivo)}">${STATUS_GUIA[g.status_efetivo]}</span>${g.data_pagamento ? `<br><small>Pago em ${dataBR(g.data_pagamento)}</small>` : ''}</td>
        <td><div class="acoes-linha">${g.doc_guia ? `<button class="btn btn-mini" data-acao="baixar" data-doc="${g.doc_guia.id}" data-id="${g.id}">Guia</button>` : ''}
          ${g.doc_comprovante ? `<button class="btn btn-mini" data-acao="baixar" data-doc="${g.doc_comprovante.id}" data-id="${g.id}">Comprovante</button>` : ''}${!g.doc_guia && !g.doc_comprovante ? '—' : ''}</div></td>
        <td>${podeObrigacoes ? `<div class="acoes-linha"><button class="btn btn-mini" data-acao="editar" data-id="${g.id}">Editar</button>
          ${['pago', 'cancelado'].includes(g.status) ? '' : `<button class="btn btn-mini" data-acao="pagar" data-id="${g.id}">Marcar como paga</button><button class="btn btn-mini" data-acao="cancelar" data-id="${g.id}">Cancelar</button>`}</div>` : ''}</td></tr>`).join('')
        : '<tr><td colspan="8" class="vazio-td">Nenhuma guia encontrada. Ajuste os filtros ou use “Nova guia”.</td></tr>';
    } catch (err) { console.error(err); $('linhas').innerHTML = `<tr><td colspan="8" class="erro">Não foi possível carregar: ${esc(err.message)}</td></tr>`; }
  }
  let t; $('f-tipo').oninput = e => { clearTimeout(t); t = setTimeout(() => { estado.tipo = e.target.value; estado.pagina = 0; carregar(); }, 300); };
  [['f-empresa', 'empresa'], ['f-comp', 'competencia'], ['f-de', 'de'], ['f-ate', 'ate'], ['f-status', 'status']].forEach(([id, k]) => { $(id).onchange = e => { estado[k] = e.target.value; estado.pagina = 0; carregar(); }; });
  $('ant').onclick = () => { estado.pagina--; carregar(); }; $('prox').onclick = () => { estado.pagina++; carregar(); };
  const form = guia => abrirFormularioGuia({ workspaceId: ws.id, guia, empresas, tiposUsados: tipos, aviso, aoSalvar: () => carregar() });
  if (podeObrigacoes) $('nova').onclick = () => form(null);

  $('linhas').onclick = async ev => {
    const b = ev.target.closest('[data-acao]'); if (!b) return;
    const g = itens.find(x => x.id === b.dataset.id); if (!g) return; b.disabled = true;
    try {
      if (b.dataset.acao === 'baixar') await baixar(g.doc_guia?.id === b.dataset.doc ? g.doc_guia : g.doc_comprovante);
      else if (b.dataset.acao === 'editar') form(await obter(g.id));
      else if (b.dataset.acao === 'pagar') { if (confirm('Marcar esta guia como paga hoje?')) { await atualizar(g.id, { status: 'pago', data_pagamento: hojeISO() }); aviso('Guia marcada como paga.'); carregar(); } }
      else if (b.dataset.acao === 'cancelar') { if (confirm('Cancelar esta guia? O registro é mantido.')) { await atualizar(g.id, { status: 'cancelado' }); aviso('Guia cancelada.'); carregar(); } }
    } catch (err) { console.error(err); aviso(err.message, 'erro'); }
    b.disabled = false;
  };
  carregar();
}
