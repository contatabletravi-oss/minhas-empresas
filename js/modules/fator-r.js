// Acompanhamento do Fator R das empresas (Simples Nacional). Resultado INDICATIVO.
import { iniciarPagina } from './shell.js';
import * as svc from '../services/fatorr.js';
import { empresasParaSelecao } from '../services/obrigacoes.js';
import { janela, avaliar, alertas, historico } from '../utils/fatorr.js';
import { lerMoeda } from '../utils/moeda.js';
import { addMeses, tituloMes } from '../utils/datas.js';
import { hojeISO, moeda, dataBR, esc } from '../utils/formatacao.js';
import { REGIMES } from '../utils/rotulos.js';

const ctx = await iniciarPagina('/pages/fator-r');
if (ctx) {
  const { main, ws, podeEditar, podeObrigacoes, aviso } = ctx;
  const $ = id => document.getElementById(id);
  const pct = f => (f * 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + '%';
  const mesAno = iso => dataBR(iso).slice(3);
  let cfg = { limite: 28, fonte: '', padrao: true }, linhas = [], empresas = [];
  const estado = { competencia: hojeISO().slice(0, 7), visao: 'acompanhadas', busca: '' };
  try { [cfg, empresas] = await Promise.all([svc.configuracao(ws.id), empresasParaSelecao()]); } catch (err) { console.error(err); aviso('Não foi possível carregar os parâmetros: ' + err.message, 'erro'); }

  main.innerHTML = `<div class="cabecalho"><div><h1>Fator R</h1><p class="sub">Folha de salários ÷ receita bruta de 12 meses. Resultado indicativo, para planejamento.</p></div>
      <div class="acoes">${podeObrigacoes ? '<a class="btn" href="/pages/importar#fatorr">Importar planilha</a><button class="btn btn-primario" id="lancar">Lançar mês</button>' : ''}</div></div>
    <section class="cartao"><h2>Parâmetros</h2><div class="geracao">
      <label>Limite (%)<input type="number" id="limite" min="0.01" max="100" step="0.01" style="width:7rem" ${podeEditar ? '' : 'disabled'}></label>
      <label>Fonte normativa<input id="fonte" style="width:22rem" ${podeEditar ? '' : 'disabled'}></label>
      ${podeEditar ? '<button class="btn" id="salvar-cfg">Salvar parâmetros</button>' : ''}</div>
      <p class="nota" id="nota-cfg"></p></section>
    <div class="filtros">
      <label>Período de apuração<input type="month" id="comp"></label>
      <label>Mostrar<select id="visao"><option value="acompanhadas">Empresas acompanhadas</option><option value="simples">Todas do Simples Nacional + acompanhadas</option></select></label>
      <label>Pesquisar<input type="search" id="busca" placeholder="Nome da empresa"></label></div>
    <p class="nota" id="janela"></p><div id="resumo" style="margin-bottom:.75rem"></div>
    <div class="rolagem"><table class="tabela"><thead><tr><th>Empresa</th><th>Meses</th><th>Folha (12 meses)</th><th>Receita (12 meses)</th><th>Fator R</th><th>Situação</th><th>Diferença p/ o limite</th><th></th></tr></thead><tbody id="linhas"></tbody></table></div>
    <p class="nota">Indicativo: a aplicação do Fator R depende da atividade da empresa e de regras específicas (como início de atividade). Folha = salários e 13º, pró-labore, autônomos pessoa física, FGTS e INSS patronal recolhidos; distribuição de lucros e aluguéis não entram. Confirme na legislação vigente.</p>`;
  $('comp').value = estado.competencia; $('visao').value = estado.visao; $('limite').value = cfg.limite; $('fonte').value = cfg.fonte;
  const notaCfg = () => { $('nota-cfg').textContent = cfg.padrao ? 'Usando o limite padrão de 28%. Confirme na legislação e salve para registrar.' : 'Parâmetros salvos neste ambiente.'; };
  notaCfg();

  async function carregar() {
    const comp = estado.competencia + '-01', j = janela(comp);
    $('janela').textContent = `Janela de 12 meses: ${mesAno(j.inicio)} a ${mesAno(j.fim)} — regra ${j.regra.descricao}.`;
    $('linhas').innerHTML = '<tr><td colspan="8" class="vazio-td">Carregando…</td></tr>';
    try { linhas = await svc.calcular(ws.id, j.inicio, j.fim); desenhar(); }
    catch (err) { console.error(err); $('linhas').innerHTML = `<tr><td colspan="8" class="erro">Não foi possível carregar: ${esc(err.message)}. Confirme que a migration 0008 foi executada.</td></tr>`; }
  }

  const ROTULO = { acima: ['≥ limite · indicativo Anexo III', 'ok'], abaixo: ['< limite · indicativo Anexo V', 'alerta'], sem_dados: ['Sem lançamentos', 'neutro'], receita_zero: ['Receita zero: regra específica', 'neutro'], sem_receita: ['Sem receita no período', 'neutro'] };
  function desenhar() {
    const comp = estado.competencia + '-01', termo = estado.busca.trim().toLowerCase();
    const l = linhas.filter(x => (estado.visao === 'simples' || x.acompanhar) && (!termo || x.razao_social.toLowerCase().includes(termo)));
    const av = l.map(x => ({ x, r: avaliar({ folha: x.folha, receita: x.receita, meses: x.meses_informados }, cfg.limite), al: alertas({ meses: x.meses_informados, data_inicio_atividades: x.data_inicio_atividades }, comp) }));
    const cont = s => av.filter(a => a.r.situacao === s).length;
    $('resumo').innerHTML = `<span class="badge ok">${cont('acima')} no limite ou acima</span> <span class="badge alerta">${cont('abaixo')} abaixo do limite</span> <span class="badge neutro">${av.length - cont('acima') - cont('abaixo')} sem dados suficientes</span>`;
    $('linhas').innerHTML = av.length ? av.map(({ x, r, al }) => {
      const [rot, cls] = ROTULO[r.situacao];
      const dif = r.saldo === null ? '—' : r.situacao === 'abaixo' ? `Faltam ${moeda(-r.saldo)} de folha` : `Margem de ${moeda(r.saldo)}`;
      return `<tr><td><a href="/pages/empresa?id=${x.company_id}">${esc(x.razao_social)}</a>${x.acompanhar ? '' : ' <small>(não acompanhada)</small>'}<br><small>${esc(REGIMES[x.regime] || 'Regime não informado')}</small>
        ${al.map(a => `<br><small style="color:var(--alerta)">⚠ ${esc(a)}</small>`).join('')}</td>
        <td>${x.meses_informados}/12</td><td>${moeda(x.folha)}</td><td>${moeda(x.receita)}</td><td><strong>${r.fator === null ? '—' : pct(r.fator)}</strong></td>
        <td><span class="badge ${cls}">${rot}</span></td><td>${dif}</td>
        <td><div class="acoes-linha">${podeObrigacoes ? `<button class="btn btn-mini" data-acao="lancar" data-id="${x.company_id}">Lançar mês</button>` : ''}
          <button class="btn btn-mini" data-acao="hist" data-id="${x.company_id}">Histórico</button>
          ${podeEditar ? `<button class="btn btn-mini" data-acao="acomp" data-id="${x.company_id}">${x.acompanhar ? 'Parar de acompanhar' : 'Acompanhar'}</button>` : ''}</div></td></tr>`; }).join('')
      : `<tr><td colspan="8" class="vazio-td">${estado.visao === 'acompanhadas' ? 'Nenhuma empresa acompanhada. Use “Acompanhar” (ou mude a visão para ver as do Simples Nacional).' : 'Nenhuma empresa encontrada.'}</td></tr>`;
  }

  // ---------- lançamento mensal ----------
  function abrirLancamento({ companyId = '', competencia = '' } = {}) {
    const dlg = document.createElement('dialog'); dlg.className = 'modal';
    dlg.innerHTML = `<form id="f" novalidate><h2>Lançar mês do Fator R</h2><div class="grade">
      <label class="campo c2">Empresa *<select name="company_id" ${companyId ? 'disabled' : ''}><option value="">Selecione…</option>${empresas.map(e => `<option value="${e.id}" ${e.id === companyId ? 'selected' : ''}>${esc(e.razao_social)}</option>`).join('')}</select></label>
      <label class="campo">Competência *<input type="month" name="competencia" value="${esc(competencia)}"></label>
      <label class="campo">Receita bruta do mês *<input name="receita_bruta" inputmode="decimal" placeholder="0,00"></label>
      <label class="campo">Salários e 13º<input name="salarios" inputmode="decimal" placeholder="0,00"></label>
      <label class="campo">Pró-labore<input name="pro_labore" inputmode="decimal" placeholder="0,00"></label>
      <label class="campo">Autônomos (pessoa física)<input name="autonomos" inputmode="decimal" placeholder="0,00"></label>
      <label class="campo c2">Encargos (FGTS e INSS patronal recolhidos)<input name="encargos" inputmode="decimal" placeholder="0,00"></label>
      <label class="campo c3">Observações<input name="observacoes"></label></div>
      <p class="nota" id="aviso-existe"></p><p class="erro" id="f-erro" role="alert"></p>
      <div class="acoes"><button type="button" class="btn" id="f-cancelar">Cancelar</button><button class="btn btn-primario" id="f-salvar">Salvar</button></div></form>`;
    document.body.append(dlg); dlg.showModal();
    const fechar = () => { dlg.close(); dlg.remove(); }, campo = n => dlg.querySelector(`[name=${n}]`);
    dlg.querySelector('#f-cancelar').onclick = fechar; dlg.addEventListener('cancel', () => setTimeout(() => dlg.remove()));
    const fmt = v => v === null || v === undefined || Number(v) === 0 ? '' : Number(v).toFixed(2).replace('.', ',');
    const idEmpresa = () => companyId || campo('company_id').value;
    async function preencher() {
      const emp = idEmpresa(), comp = campo('competencia').value; dlg.querySelector('#aviso-existe').textContent = '';
      if (!emp || !comp) return;
      try {
        const m = await svc.movimento(emp, comp + '-01');
        ['receita_bruta', 'salarios', 'pro_labore', 'autonomos', 'encargos'].forEach(k => { campo(k).value = m ? fmt(m[k]) : ''; }); campo('observacoes').value = m?.observacoes || '';
        if (m) dlg.querySelector('#aviso-existe').textContent = 'Este mês já tem lançamento: salvar atualiza os valores.';
      } catch (err) { console.error(err); }
    }
    campo('company_id').onchange = preencher; campo('competencia').onchange = preencher; preencher();
    dlg.querySelector('#f').onsubmit = async ev => {
      ev.preventDefault();
      const erro = dlg.querySelector('#f-erro'), btn = dlg.querySelector('#f-salvar'), v = n => campo(n).value.trim(); erro.textContent = '';
      if (!idEmpresa()) { erro.textContent = 'Selecione a empresa.'; return; }
      if (!v('competencia')) { erro.textContent = 'Informe a competência.'; return; }
      const num = (n, nome, obrig) => { const r = lerMoeda(v(n)); if (r === null && obrig) throw new Error(`${nome} é obrigatória (use 0 se não houve).`); return r ?? 0; };
      let dados;
      try { dados = { company_id: idEmpresa(), competencia: v('competencia') + '-01', receita_bruta: num('receita_bruta', 'A receita bruta', true), salarios: num('salarios'), pro_labore: num('pro_labore'), autonomos: num('autonomos'), encargos: num('encargos'), observacoes: v('observacoes') || null }; }
      catch (e2) { erro.textContent = e2.message; return; }
      btn.disabled = true;
      try { await svc.salvarMovimento(ws.id, dados); fechar(); aviso('Lançamento salvo.'); carregar(); }
      catch (err) { erro.textContent = err.message; btn.disabled = false; }
    };
  }

  // ---------- histórico ----------
  async function abrirHistorico(companyId) {
    const emp = linhas.find(x => x.company_id === companyId);
    const dlg = document.createElement('dialog'); dlg.className = 'modal'; dlg.style.width = 'min(980px,96vw)';
    dlg.innerHTML = '<p class="vazio">Carregando…</p>'; document.body.append(dlg); dlg.showModal(); dlg.addEventListener('cancel', () => setTimeout(() => dlg.remove()));
    try {
      const mov = await svc.movimentos(companyId, 60);
      const h = historico(mov, mov.map(m => m.competencia), cfg.limite);
      dlg.innerHTML = `<h2>Histórico — ${esc(emp?.razao_social || '')}</h2>
        <p class="nota">A coluna “Fator R” é o valor que seria apurado naquele mês (janela de 12 meses daquela competência).</p>
        ${mov.length ? `<div class="rolagem"><table class="tabela"><thead><tr><th>Mês</th><th>Receita</th><th>Salários</th><th>Pró-labore</th><th>Autôn.</th><th>Encargos</th><th>Folha</th><th>Fator R na apuração</th><th></th></tr></thead><tbody>
          ${mov.map((m, i) => { const f = Number(m.salarios) + Number(m.pro_labore) + Number(m.autonomos) + Number(m.encargos);
            return `<tr><td>${mesAno(m.competencia)}</td><td>${moeda(m.receita_bruta)}</td><td>${moeda(m.salarios)}</td><td>${moeda(m.pro_labore)}</td><td>${moeda(m.autonomos)}</td><td>${moeda(m.encargos)}</td><td>${moeda(f)}</td>
              <td>${h[i].fator === null ? '—' : pct(h[i].fator)} <small>(${h[i].meses}/12 meses)</small></td>
              <td><div class="acoes-linha">${podeObrigacoes ? `<button class="btn btn-mini" data-edit="${m.competencia}">Editar</button>` : ''}${podeEditar ? `<button class="btn btn-mini" data-del="${m.id}">Excluir</button>` : ''}</div></td></tr>`; }).join('')}</tbody></table></div>` : '<p class="vazio">Nenhum lançamento para esta empresa.</p>'}
        <div class="acoes" style="margin-top:1rem"><button class="btn" id="fechar">Fechar</button></div>`;
      const fechar = () => { dlg.close(); dlg.remove(); };
      dlg.querySelector('#fechar').onclick = fechar;
      dlg.onclick = async ev => {
        const e = ev.target.closest('[data-edit]'), d = ev.target.closest('[data-del]');
        if (e) { fechar(); abrirLancamento({ companyId, competencia: e.dataset.edit.slice(0, 7) }); }
        else if (d && confirm('Excluir este lançamento?')) { try { await svc.excluirMovimento(d.dataset.del); aviso('Lançamento excluído.'); fechar(); carregar(); abrirHistorico(companyId); } catch (err) { aviso(err.message, 'erro'); } }
      };
    } catch (err) { dlg.innerHTML = `<p class="erro">Não foi possível carregar: ${esc(err.message)}</p><div class="acoes"><button class="btn" id="fechar">Fechar</button></div>`; dlg.querySelector('#fechar').onclick = () => { dlg.close(); dlg.remove(); }; }
  }

  // ---------- eventos ----------
  $('comp').onchange = e => { if (e.target.value) { estado.competencia = e.target.value; carregar(); } };
  $('visao').onchange = e => { estado.visao = e.target.value; desenhar(); };
  $('busca').oninput = e => { estado.busca = e.target.value; desenhar(); };
  if (podeObrigacoes) $('lancar').onclick = () => abrirLancamento({ competencia: addMeses(estado.competencia + '-01', -1).slice(0, 7) });
  if (podeEditar) $('salvar-cfg').onclick = async () => {
    const lim = Number($('limite').value);
    if (!(lim > 0 && lim <= 100)) return aviso('Informe um limite entre 0,01 e 100.', 'erro');
    try { await svc.salvarConfiguracao(ws.id, lim, $('fonte').value.trim()); cfg = { limite: lim, fonte: $('fonte').value.trim(), padrao: false }; notaCfg(); aviso('Parâmetros salvos.'); desenhar(); }
    catch (err) { aviso(err.message, 'erro'); }
  };
  $('linhas').onclick = async ev => {
    const b = ev.target.closest('[data-acao]'); if (!b) return; const id = b.dataset.id;
    if (b.dataset.acao === 'lancar') return abrirLancamento({ companyId: id, competencia: addMeses(estado.competencia + '-01', -1).slice(0, 7) });
    if (b.dataset.acao === 'hist') return abrirHistorico(id);
    const x = linhas.find(l => l.company_id === id); b.disabled = true;
    try { await svc.definirAcompanhar(id, !x.acompanhar); aviso(x.acompanhar ? 'Empresa removida do acompanhamento.' : 'Empresa em acompanhamento.'); carregar(); }
    catch (err) { aviso(err.message, 'erro'); b.disabled = false; }
  };
  carregar();
}
