// Automação: sugestões, regras de recorrência e execuções da geração.
import { iniciarPagina } from './shell.js';
import * as svc from '../services/automacao.js';
import { empresasParaSelecao } from '../services/obrigacoes.js';
import { abrirFormularioRegra } from './regra-form.js';
import { resumoVencimento } from '../utils/vencimento.js';
import { dataBR, esc } from '../utils/formatacao.js';

const ctx = await iniciarPagina('/pages/automacao');
if (ctx) {
  const { main, ws, podeEditar, podeObrigacoes, aviso } = ctx;
  const $ = id => document.getElementById(id);
  let aba = 'sugestoes', empresas = [], tipos = [], regras = [], sugestoes = [], execs = [];
  const fmtComp = iso => dataBR(iso).slice(3);

  main.innerHTML = `<div class="cabecalho"><div><h1>Automação</h1>
      <p class="sub">Regras de recorrência geram sugestões ou obrigações sem duplicar. Os prazos e critérios são definidos por você.</p></div></div>
    <div class="abas" role="tablist">
      <button class="aba" role="tab" data-aba="sugestoes">Sugestões</button>
      <button class="aba" role="tab" data-aba="regras">Regras</button>
      <button class="aba" role="tab" data-aba="execucoes">Execuções</button></div>
    <div id="painel"></div>`;

  try { [empresas, tipos] = await Promise.all([empresasParaSelecao(), svc.tiposParaRegra()]); }
  catch (err) { console.error(err); aviso('Não foi possível carregar empresas e tipos: ' + err.message, 'erro'); }

  const erroTabela = (cols, err) => `<tr><td colspan="${cols}" class="erro">Não foi possível carregar: ${esc(err.message)}</td></tr>`;
  const vazio = (cols, txt) => `<tr><td colspan="${cols}" class="vazio-td">${txt}</td></tr>`;

  // ---------------- Sugestões ----------------
  let filtroSug = 'pendente';
  async function abaSugestoes() {
    $('painel').innerHTML = `<div class="barra"><select id="f-sug" aria-label="Situação"><option value="pendente">Pendentes</option><option value="aceita">Aceitas</option>
        <option value="rejeitada">Rejeitadas</option><option value="todas">Todas</option></select><span style="flex:1"></span>
        ${podeObrigacoes ? '<button class="btn btn-primario" id="aceitar-sel">Aceitar selecionadas</button>' : ''}</div>
      <div class="rolagem"><table class="tabela"><thead><tr><th><input type="checkbox" id="todas" aria-label="Selecionar todas"></th><th>Empresa</th><th>Obrigação</th><th>Compet.</th><th>Vencimento</th><th>Situação</th><th></th></tr></thead>
      <tbody id="linhas"><tr><td colspan="7" class="vazio-td">Carregando…</td></tr></tbody></table></div>`;
    $('f-sug').value = filtroSug;
    $('f-sug').onchange = e => { filtroSug = e.target.value; abaSugestoes(); };
    try {
      sugestoes = await svc.sugestoes(filtroSug);
      $('linhas').innerHTML = sugestoes.length ? sugestoes.map(s => `<tr>
        <td>${s.status === 'pendente' && podeObrigacoes ? `<input type="checkbox" class="sel" value="${s.id}" aria-label="Selecionar">` : ''}</td>
        <td>${esc(s.empresa?.razao_social || '—')}</td><td>${esc(s.tipo?.nome || '—')}</td><td>${fmtComp(s.competencia)}</td><td>${dataBR(s.data_vencimento)}</td>
        <td><span class="badge ${s.status === 'aceita' ? 'ok' : s.status === 'rejeitada' ? 'neutro' : 'alerta'}">${s.status === 'pendente' ? 'Pendente' : s.status === 'aceita' ? 'Aceita' : 'Rejeitada'}</span>${s.motivo_rejeicao ? `<br><small>${esc(s.motivo_rejeicao)}</small>` : ''}</td>
        <td>${s.status === 'pendente' && podeObrigacoes ? `<div class="acoes-linha"><button class="btn btn-mini" data-acao="aceitar" data-id="${s.id}">Aceitar</button>
          <button class="btn btn-mini" data-acao="rejeitar" data-id="${s.id}">Rejeitar</button></div>` : ''}</td></tr>`).join('')
        : vazio(7, filtroSug === 'pendente' ? 'Nenhuma sugestão pendente. Cadastre regras e gere na aba Execuções.' : 'Nenhuma sugestão encontrada.');
    } catch (err) { console.error(err); $('linhas').innerHTML = erroTabela(7, err); }
    $('todas').onchange = e => document.querySelectorAll('.sel').forEach(c => { c.checked = e.target.checked; });
    if (podeObrigacoes) $('aceitar-sel').onclick = async () => {
      const ids = [...document.querySelectorAll('.sel:checked')].map(c => c.value);
      if (!ids.length) return aviso('Selecione ao menos uma sugestão.', 'erro');
      if (!confirm(`Aceitar ${ids.length} sugestão(ões) e criar as obrigações?`)) return;
      let ok = 0, falhas = [];
      for (const id of ids) { try { await svc.aceitar(id); ok++; } catch (e) { falhas.push(e.message); } }
      aviso(`${ok} obrigação(ões) criada(s).${falhas.length ? ' Falhas: ' + falhas.length : ''}`, falhas.length ? 'erro' : 'ok'); abaSugestoes();
    };
    $('linhas').onclick = async ev => {
      const b = ev.target.closest('[data-acao]'); if (!b) return; b.disabled = true;
      try {
        if (b.dataset.acao === 'aceitar') { await svc.aceitar(b.dataset.id); aviso('Obrigação criada.'); }
        else { const m = prompt('Motivo da rejeição (opcional):'); if (m === null) { b.disabled = false; return; } await svc.rejeitar(b.dataset.id, m); aviso('Sugestão rejeitada.'); }
        abaSugestoes();
      } catch (err) { aviso(err.message, 'erro'); b.disabled = false; }
    };
  }

  // ---------------- Regras ----------------
  async function abaRegras() {
    $('painel').innerHTML = `${podeEditar ? '<div class="barra"><span style="flex:1"></span><button class="btn btn-primario" id="nova-regra">Nova regra</button></div>' : ''}
      <div class="rolagem"><table class="tabela"><thead><tr><th>Regra</th><th>Modo</th><th>Vencimento</th><th>Vigência</th><th>Situação</th><th></th></tr></thead>
      <tbody id="linhas"><tr><td colspan="6" class="vazio-td">Carregando…</td></tr></tbody></table></div>
      <p class="nota">Regra suspensa não gera nada. Atividades e feriados não são presumidos: informe prefixos de CNAE e confira os prazos.</p>`;
    if (podeEditar) $('nova-regra').onclick = () => abrirFormularioRegra({ workspaceId: ws.id, tipos, aoSalvar: m => { aviso(m); abaRegras(); } });
    try {
      regras = await svc.regras();
      $('linhas').innerHTML = regras.length ? regras.map(r => `<tr>
        <td><strong>${esc(r.nome || r.tipo?.nome || 'Regra')}</strong><br><small>${esc(r.tipo?.nome || '')}${r.tipo ? ' · ' + esc(r.tipo.periodicidade) : ''}</small></td>
        <td>${r.modo === 'automatico' ? 'Automático' : 'Sugerir'}</td><td>${esc(resumoVencimento(r.regra_vencimento))}</td>
        <td>${r.vigencia_inicio ? dataBR(r.vigencia_inicio) : '—'}${r.vigencia_fim ? ' a ' + dataBR(r.vigencia_fim) : ''}</td>
        <td><span class="badge ${r.ativa ? 'ok' : 'neutro'}">${r.ativa ? 'Ativa' : 'Suspensa'}</span></td>
        <td>${podeEditar ? `<div class="acoes-linha"><button class="btn btn-mini" data-acao="editar" data-id="${r.id}">Editar</button>
          <button class="btn btn-mini" data-acao="excecoes" data-id="${r.id}">Exceções</button>
          <button class="btn btn-mini" data-acao="alternar" data-id="${r.id}">${r.ativa ? 'Suspender' : 'Reativar'}</button></div>` : ''}</td></tr>`).join('')
        : vazio(6, 'Nenhuma regra cadastrada. Use “Nova regra” para definir a recorrência de um tipo do catálogo.');
    } catch (err) { console.error(err); $('linhas').innerHTML = erroTabela(6, err); }
    $('linhas').onclick = async ev => {
      const b = ev.target.closest('[data-acao]'); if (!b) return;
      const r = regras.find(x => x.id === b.dataset.id); if (!r) return;
      if (b.dataset.acao === 'editar') return abrirFormularioRegra({ workspaceId: ws.id, regra: r, tipos, aoSalvar: m => { aviso(m); abaRegras(); } });
      if (b.dataset.acao === 'excecoes') return abrirExcecoes(r);
      if (!confirm(r.ativa ? 'Suspender esta regra? Obrigações já criadas são mantidas.' : 'Reativar esta regra?')) return;
      b.disabled = true;
      try { await svc.atualizarRegra(r.id, { ativa: !r.ativa }); aviso(r.ativa ? 'Regra suspensa.' : 'Regra reativada.'); abaRegras(); }
      catch (err) { aviso(err.message, 'erro'); b.disabled = false; }
    };
  }

  async function abrirExcecoes(regra) {
    const dlg = document.createElement('dialog'); dlg.className = 'modal';
    document.body.append(dlg);
    const fechar = () => { dlg.close(); dlg.remove(); };
    async function desenhar() {
      let lista = [];
      try { lista = await svc.excecoes(regra.id); } catch (err) { aviso(err.message, 'erro'); }
      dlg.innerHTML = `<h2>Exceções — ${esc(regra.nome || regra.tipo?.nome || 'Regra')}</h2>
        <p class="nota">Empresas dispensadas desta regra não recebem sugestões nem obrigações.</p>
        <div class="geracao" style="margin:.75rem 0"><label>Empresa<select id="ex-emp"><option value="">Selecione…</option>${empresas.map(e => `<option value="${e.id}">${esc(e.razao_social)}</option>`).join('')}</select></label>
          <label>Motivo<input id="ex-mot"></label><button class="btn btn-primario" id="ex-add">Dispensar</button></div>
        ${lista.length ? `<table class="tabela"><tbody>${lista.map(x => `<tr><td>${esc(x.empresa?.razao_social || '—')}<br><small>${esc(x.motivo || '')}</small></td>
          <td class="acoes-td"><button class="btn btn-mini" data-rem="${x.id}">Remover</button></td></tr>`).join('')}</tbody></table>` : '<p class="vazio">Nenhuma exceção.</p>'}
        <div class="acoes" style="margin-top:1rem"><button class="btn" id="ex-fechar">Fechar</button></div>`;
      dlg.querySelector('#ex-fechar').onclick = fechar;
      dlg.querySelector('#ex-add').onclick = async () => {
        const emp = dlg.querySelector('#ex-emp').value; if (!emp) return aviso('Selecione a empresa.', 'erro');
        try { await svc.adicionarExcecao(ws.id, regra.id, emp, dlg.querySelector('#ex-mot').value.trim()); aviso('Exceção registrada.'); desenhar(); }
        catch (err) { aviso(err.message, 'erro'); }
      };
      dlg.querySelectorAll('[data-rem]').forEach(b => { b.onclick = async () => {
        if (!confirm('Remover esta exceção?')) return;
        try { await svc.removerExcecao(b.dataset.rem); aviso('Exceção removida.'); desenhar(); } catch (err) { aviso(err.message, 'erro'); } }; });
    }
    dlg.addEventListener('cancel', () => setTimeout(() => dlg.remove()));
    await desenhar(); dlg.showModal();
  }

  // ---------------- Execuções ----------------
  const mesISO = (deslocamento) => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() + deslocamento); return d.toISOString().slice(0, 7); };
  async function executar(de, ate, empresa) {
    try { await svc.gerar(ws.id, de, ate, empresa || null); aviso('Geração concluída. Veja o resultado abaixo.'); abaExecucoes(); }
    catch (err) { console.error(err); aviso(err.message, 'erro'); }
  }
  async function abaExecucoes() {
    $('painel').innerHTML = `${podeEditar ? `<div class="cartao"><h2>Gerar agora</h2><div class="geracao">
        <label>Competência inicial<input type="month" id="g-de" value="${mesISO(-1)}"></label>
        <label>Competência final<input type="month" id="g-ate" value="${mesISO(1)}"></label>
        <label>Empresa (opcional)<select id="g-emp"><option value="">Todas</option>${empresas.map(e => `<option value="${e.id}">${esc(e.razao_social)}</option>`).join('')}</select></label>
        <button class="btn btn-primario" id="g-run">Gerar</button></div>
        <p class="nota">Só regras ativas e empresas elegíveis. Nada é duplicado, então rodar de novo é seguro. A rotina agendada roda todos os dias, se o pg_cron estiver ativo.</p></div>` : ''}
      <div class="rolagem"><table class="tabela"><thead><tr><th>Quando</th><th>Origem</th><th>Período</th><th>Criadas</th><th>Sugeridas</th><th>Ignoradas</th><th>Avisos</th><th></th></tr></thead>
      <tbody id="linhas"><tr><td colspan="8" class="vazio-td">Carregando…</td></tr></tbody></table></div>`;
    if (podeEditar) $('g-run').onclick = async e => {
      const de = $('g-de').value, ate = $('g-ate').value;
      if (!de || !ate) return aviso('Informe as competências inicial e final.', 'erro');
      e.target.disabled = true; await executar(de + '-01', ate + '-01', $('g-emp').value);
    };
    try {
      execs = await svc.execucoes();
      $('linhas').innerHTML = execs.length ? execs.map(x => `<tr><td>${new Date(x.created_at).toLocaleString('pt-BR')}</td>
        <td>${x.origem === 'agendada' ? 'Agendada' : 'Manual'}</td><td>${fmtComp(x.parametros.de)} a ${fmtComp(x.parametros.ate)}</td>
        <td>${x.criadas}</td><td>${x.sugeridas}</td><td>${x.ignoradas}</td>
        <td>${x.erros.length ? `<details><summary>${x.erros.length} aviso(s)</summary><ul>${x.erros.map(e => `<li>${esc(e.tipo)}: ${esc(e.erro)}</li>`).join('')}</ul></details>` : '—'}</td>
        <td>${podeEditar ? `<button class="btn btn-mini" data-id="${x.id}">Reprocessar</button>` : ''}</td></tr>`).join('')
        : vazio(8, 'Nenhuma execução registrada ainda.');
    } catch (err) { console.error(err); $('linhas').innerHTML = erroTabela(8, err); }
    $('linhas').onclick = async ev => {
      const b = ev.target.closest('[data-id]'); if (!b) return;
      const x = execs.find(e => e.id === b.dataset.id); if (!x) return;
      if (!confirm('Reprocessar esta execução com os mesmos parâmetros? Nada será duplicado.')) return;
      b.disabled = true; await executar(x.parametros.de, x.parametros.ate, x.parametros.empresa);
    };
  }

  const telas = { sugestoes: abaSugestoes, regras: abaRegras, execucoes: abaExecucoes };
  const abrir = nome => {
    aba = nome; location.hash = nome;
    document.querySelectorAll('.aba').forEach(b => b.setAttribute('aria-selected', String(b.dataset.aba === nome)));
    telas[nome]();
  };
  document.querySelectorAll('.aba').forEach(b => { b.onclick = () => abrir(b.dataset.aba); });
  abrir(telas[location.hash.slice(1)] ? location.hash.slice(1) : aba);
}
