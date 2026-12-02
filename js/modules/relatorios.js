// Relatórios com filtros e exportação para Excel e PDF.
import { iniciarPagina } from './shell.js';
import * as svc from '../services/relatorios.js';
import { empresasParaSelecao, membros as listarMembros } from '../services/obrigacoes.js';
import { fmtCelula, exportarExcel, exportarPDF } from '../utils/exportar.js';
import { dataBR, moeda, esc } from '../utils/formatacao.js';
import { inicioMes, fimMes } from '../utils/datas.js';
import { hojeISO } from '../utils/formatacao.js';
import { REGIMES, STATUS_OBRIGACAO, STATUS_GUIA } from '../utils/rotulos.js';

const ctx = await iniciarPagina('/pages/relatorios');
if (ctx) {
  const { main, ws, aviso } = ctx;
  const $ = id => document.getElementById(id);
  let empresas = [], membros = [], atual = null, resultado = null;
  try { [empresas, membros] = await Promise.all([empresasParaSelecao(), listarMembros(ws.id)]); } catch (err) { console.error(err); aviso('Não foi possível carregar empresas e membros: ' + err.message, 'erro'); }
  const email = id => id ? (membros.find(m => m.user_id === id)?.email || '—') : 'Sem responsável';
  const T = 'texto', D = 'data', M = 'moeda', N = 'num';

  // Colunas compartilhadas
  const colOb = [
    { rotulo: 'Empresa', tipo: T, v: l => l.razao_social }, { rotulo: 'Regime', tipo: T, v: l => REGIMES[l.regime_tributario] || '' },
    { rotulo: 'Obrigação', tipo: T, v: l => l.tipo_nome || l.titulo || 'Sem tipo' },
    { rotulo: 'Competência', tipo: T, v: l => l.competencia ? dataBR(l.competencia).slice(3) : '' },
    { rotulo: 'Vencimento', tipo: D, v: l => l.data_vencimento }, { rotulo: 'Conclusão', tipo: D, v: l => l.data_conclusao },
    { rotulo: 'Situação', tipo: T, v: l => STATUS_OBRIGACAO[l.status_efetivo] }, { rotulo: 'Responsável', tipo: T, v: l => email(l.responsavel_id) }
  ];
  const colGuia = [
    { rotulo: 'Empresa', tipo: T, v: l => l.razao_social }, { rotulo: 'Imposto', tipo: T, v: l => l.tipo_imposto },
    { rotulo: 'Competência', tipo: T, v: l => dataBR(l.competencia).slice(3) }, { rotulo: 'Valor', tipo: M, v: l => l.valor },
    { rotulo: 'Vencimento', tipo: D, v: l => l.data_vencimento }, { rotulo: 'Pagamento', tipo: D, v: l => l.data_pagamento },
    { rotulo: 'Situação', tipo: T, v: l => STATUS_GUIA[l.status_efetivo] }, { rotulo: 'Nº da guia', tipo: T, v: l => l.numero_guia }
  ];
  const somaValor = { rotulo: 'valor', somar: l => Number(l.valor || 0) };

  const RELATORIOS = {
    concluidas: { nome: 'Obrigações concluídas por período', periodo: 'mes', rotuloPeriodo: 'Data de conclusão', filtros: ['empresa', 'regime'], colunas: colOb, buscar: f => svc.concluidas(f) },
    pendentes: { nome: 'Obrigações pendentes', periodo: 'vazio', rotuloPeriodo: 'Vencimento', filtros: ['empresa', 'regime'], colunas: colOb, buscar: f => svc.pendentes(f) },
    atrasadas: { nome: 'Obrigações atrasadas', periodo: 'vazio', rotuloPeriodo: 'Vencimento', filtros: ['empresa', 'regime'], colunas: colOb, buscar: f => svc.atrasadas(f) },
    situacao: { nome: 'Situação fiscal por empresa', periodo: 'mes', rotuloPeriodo: 'Vencimento das obrigações', filtros: ['empresa', 'regime'],
      nota: 'As colunas de guias mostram o total em aberto hoje, independentemente do período.',
      colunas: [{ rotulo: 'Empresa', tipo: T, v: l => l.razao_social }, { rotulo: 'Regime', tipo: T, v: l => REGIMES[l.regime] || '' },
        { rotulo: 'Obrigações em aberto', tipo: N, v: l => l.abertas }, { rotulo: 'Atrasadas', tipo: N, v: l => l.atrasadas }, { rotulo: 'Concluídas', tipo: N, v: l => l.concluidas },
        { rotulo: 'Guias em aberto', tipo: N, v: l => l.guias_abertas }, { rotulo: 'Guias vencidas', tipo: N, v: l => l.guias_vencidas }],
      buscar: async f => { const r = await svc.situacaoEmpresas(ws.id, f); return { ...r, linhas: r.linhas.filter(l => (!f.empresa || l.company_id === f.empresa) && (!f.regime || l.regime === f.regime)) }; } },
    regime: { nome: 'Obrigações por regime tributário', periodo: 'mes', rotuloPeriodo: 'Vencimento', filtros: [],
      colunas: [{ rotulo: 'Regime', tipo: T, v: l => REGIMES[l.regime] || 'Não informado' }, { rotulo: 'Empresas', tipo: N, v: l => l.empresas }, { rotulo: 'Obrigações', tipo: N, v: l => l.total },
        { rotulo: 'Concluídas', tipo: N, v: l => l.concluidas }, { rotulo: 'Em aberto', tipo: N, v: l => l.abertas }, { rotulo: 'Atrasadas', tipo: N, v: l => l.atrasadas }],
      buscar: f => svc.porRegime(ws.id, f) },
    produtividade: { nome: 'Produtividade dos usuários', periodo: 'mes', rotuloPeriodo: 'Vencimento', filtros: [],
      colunas: [{ rotulo: 'Responsável', tipo: T, v: l => email(l.responsavel_id) }, { rotulo: 'Obrigações', tipo: N, v: l => l.total },
        { rotulo: 'Concluídas', tipo: N, v: l => l.concluidas }, { rotulo: 'Em aberto', tipo: N, v: l => l.abertas }, { rotulo: 'Atrasadas', tipo: N, v: l => l.atrasadas }],
      buscar: f => svc.produtividade(ws.id, f) },
    guiasEmitidas: { nome: 'Guias emitidas', periodo: 'vazio', rotuloPeriodo: 'Vencimento', filtros: ['empresa'], colunas: colGuia, soma: somaValor, buscar: f => svc.guiasEmitidas(f) },
    guiasPagas: { nome: 'Guias pagas', periodo: 'mes', rotuloPeriodo: 'Data de pagamento', filtros: ['empresa'], colunas: colGuia, soma: somaValor, buscar: f => svc.guiasPagas(f) },
    guiasAbertas: { nome: 'Guias em aberto', periodo: 'vazio', rotuloPeriodo: 'Vencimento', filtros: ['empresa'], colunas: colGuia, soma: somaValor, buscar: f => svc.guiasAbertas(f) }
  };

  main.innerHTML = `<div class="cabecalho"><div><h1>Relatórios</h1><p class="sub">Consulte, filtre e exporte para Excel ou PDF.</p></div></div>
    <div class="filtros">
      <label>Relatório<select id="r-tipo">${Object.entries(RELATORIOS).map(([k, r]) => `<option value="${k}">${r.nome}</option>`).join('')}</select></label>
      <label id="l-de"><span id="rot-de">Período de</span><input type="date" id="r-de"></label><label id="l-ate">Até<input type="date" id="r-ate"></label>
      <label id="l-empresa">Empresa<select id="r-empresa"><option value="">Todas</option>${empresas.map(e => `<option value="${e.id}">${esc(e.razao_social)}</option>`).join('')}</select></label>
      <label id="l-regime">Regime<select id="r-regime"><option value="">Todos</option>${Object.entries(REGIMES).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></label></div>
    <div class="acoes" style="justify-content:flex-start;margin-bottom:.75rem"><button class="btn btn-primario" id="gerar">Gerar relatório</button>
      <button class="btn" id="xlsx" disabled>Exportar Excel</button><button class="btn" id="pdf" disabled>Exportar PDF</button></div>
    <p class="nota" id="nota"></p><div id="saida"></div>`;

  function aplicarTipo() {
    atual = RELATORIOS[$('r-tipo').value];
    $('rot-de').textContent = atual.rotuloPeriodo + ' de'; $('nota').textContent = atual.nota || '';
    const hoje = hojeISO();
    $('r-de').value = atual.periodo === 'mes' ? inicioMes(hoje) : ''; $('r-ate').value = atual.periodo === 'mes' ? fimMes(hoje) : '';
    $('l-empresa').hidden = !atual.filtros.includes('empresa'); $('l-regime').hidden = !atual.filtros.includes('regime');
    if ($('l-empresa').hidden) $('r-empresa').value = ''; if ($('l-regime').hidden) $('r-regime').value = '';
    resultado = null; $('saida').innerHTML = ''; $('xlsx').disabled = $('pdf').disabled = true;
  }
  $('r-tipo').onchange = aplicarTipo; aplicarTipo();

  const filtros = () => ({ de: $('r-de').value, ate: $('r-ate').value, empresa: $('r-empresa').value, regime: $('r-regime').value });
  const resumoFiltros = f => [
    `Período (${atual.rotuloPeriodo.toLowerCase()}): ${f.de || f.ate ? `${f.de ? dataBR(f.de) : 'início'} a ${f.ate ? dataBR(f.ate) : 'sem limite'}` : 'sem limite'}`,
    f.empresa ? `Empresa: ${empresas.find(e => e.id === f.empresa)?.razao_social}` : '', f.regime ? `Regime: ${REGIMES[f.regime]}` : '',
    `Ambiente: ${ws.nome} · Gerado em ${new Date().toLocaleString('pt-BR')}`].filter(Boolean);
  const matriz = () => resultado.linhas.map(l => atual.colunas.map(c => c.v(l)));
  const rodape = () => atual.soma ? `Total: ${moeda(resultado.linhas.reduce((s, l) => s + atual.soma.somar(l), 0))} em ${resultado.linhas.length} guia(s)` : `${resultado.linhas.length} registro(s)`;

  $('gerar').onclick = async e => {
    const f = filtros();
    if (f.de && f.ate && f.ate < f.de) return aviso('A data final é anterior à inicial.', 'erro');
    e.target.disabled = true; $('saida').innerHTML = '<p class="vazio">Gerando…</p>';
    try {
      const r = await atual.buscar(f); resultado = { ...r, filtros: f };
      const linhas = matriz();
      $('saida').innerHTML = (linhas.length ? `<div class="rolagem"><table class="tabela"><thead><tr>${atual.colunas.map(c => `<th>${esc(c.rotulo)}</th>`).join('')}</tr></thead><tbody>
        ${linhas.map(l => `<tr>${l.map((v, i) => `<td ${['moeda', 'num'].includes(atual.colunas[i].tipo) ? 'style="text-align:right"' : ''}>${esc(fmtCelula(v, atual.colunas[i].tipo))}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`
        : '<p class="vazio">Nenhum registro para os filtros escolhidos.</p>') + `<p class="nota"><strong>${esc(rodape())}</strong></p>`
        + (r.cortado ? '<p class="nota">Limite de 10.000 registros atingido; refine os filtros.</p>' : '');
      $('xlsx').disabled = $('pdf').disabled = !linhas.length;
    } catch (err) { console.error(err); $('saida').innerHTML = `<p class="erro">Não foi possível gerar: ${esc(err.message)}</p>`; }
    e.target.disabled = false;
  };
  const nomeArq = () => atual.nome.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-') + '-' + hojeISO();
  $('xlsx').onclick = async e => {
    e.target.disabled = true;
    const tipo = await exportarExcel(nomeArq(), atual.nome, resumoFiltros(resultado.filtros), atual.colunas, matriz(), rodape());
    if (tipo === 'csv') aviso('Não foi possível gerar o .xlsx; baixei um CSV, que o Excel também abre.', 'erro');
    e.target.disabled = false;
  };
  $('pdf').onclick = () => exportarPDF(atual.nome, resumoFiltros(resultado.filtros), atual.colunas, matriz(), rodape());
}
