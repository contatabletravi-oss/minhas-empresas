// Catálogo de obrigações: o usuário define periodicidade, aplicabilidade, prazos e fontes.
import { iniciarPagina } from './shell.js';
import { listar, criar, atualizar, semear } from '../services/catalogo.js';
import { dataBR, esc } from '../utils/formatacao.js';
import { REGIMES, PERIODICIDADES, DEPARTAMENTOS, UFS } from '../utils/rotulos.js';

// Modelos iniciais de REFERÊNCIA: nome, periodicidade e regimes. Sem prazos nem fonte normativa,
// que devem ser confirmados e preenchidos pelo usuário.
const MODELOS = [
  ['PGDAS-D', 'mensal', ['simples_nacional']], ['DAS', 'mensal', ['simples_nacional']], ['DEFIS', 'anual', ['simples_nacional']],
  ['DCTFWeb', 'mensal', ['lucro_presumido', 'lucro_real']], ['EFD-Reinf', 'mensal', ['lucro_presumido', 'lucro_real']],
  ['EFD-Contribuições', 'mensal', ['lucro_presumido', 'lucro_real']], ['ECD', 'anual', ['lucro_presumido', 'lucro_real']],
  ['ECF', 'anual', ['lucro_presumido', 'lucro_real']], ['EFD ICMS/IPI', 'mensal', ['lucro_real']],
  ['DAS-MEI', 'mensal', ['mei']], ['DASN-SIMEI', 'anual', ['mei']]
].map(([nome, periodicidade, regimes_aplicaveis]) => ({
  nome, periodicidade, regimes_aplicaveis, departamento: 'fiscal',
  descricao: 'Modelo inicial de referência. Confirme a aplicabilidade, o prazo e a fonte normativa antes de usar.'
}));

const ctx = await iniciarPagina('/pages/catalogo');
if (ctx) {
  const { main, ws, podeEditar, aviso } = ctx;
  const estado = { busca: '', situacao: 'ativos' };
  const $ = id => document.getElementById(id);
  let itens = [];

  main.innerHTML = `
    <div class="cabecalho"><div><h1>Catálogo de obrigações</h1><p class="sub" id="resumo"></p></div>
      ${podeEditar ? '<div class="acoes"><button class="btn" id="modelos">Carregar modelos iniciais</button><button class="btn btn-primario" id="novo">Novo tipo</button></div>' : ''}</div>
    <div class="barra"><input type="search" id="busca" placeholder="Pesquisar por nome" aria-label="Pesquisar">
      <select id="situacao" aria-label="Situação"><option value="ativos">Ativos</option><option value="inativos">Inativos</option><option value="todos">Todos</option></select></div>
    <div class="rolagem"><table class="tabela"><thead><tr><th>Nome</th><th>Periodicidade</th><th>Regimes</th><th>Vigência</th><th>Situação</th><th></th></tr></thead>
      <tbody id="linhas"></tbody></table></div>
    <p class="nota">Os prazos e a aplicabilidade são definidos por você, conforme a legislação. O sistema não presume regras fiscais.</p>`;

  async function carregar() {
    $('linhas').innerHTML = '<tr><td colspan="6" class="vazio-td">Carregando…</td></tr>';
    try {
      itens = await listar(estado);
      $('resumo').textContent = `${itens.length} ${itens.length === 1 ? 'tipo' : 'tipos'}`;
      $('linhas').innerHTML = itens.length ? itens.map(t => `<tr>
        <td><strong>${esc(t.nome)}</strong>${t.prazo_vencimento ? `<br><small>Prazo: ${esc(t.prazo_vencimento)}</small>` : ''}</td>
        <td>${esc(PERIODICIDADES[t.periodicidade])}</td>
        <td>${t.regimes_aplicaveis.length ? t.regimes_aplicaveis.map(r => esc(REGIMES[r] || r)).join(', ') : '<small>Todos / não definido</small>'}</td>
        <td>${t.vigencia_inicio ? dataBR(t.vigencia_inicio) : '—'}${t.vigencia_fim ? ' a ' + dataBR(t.vigencia_fim) : ''}</td>
        <td><span class="badge ${t.ativo ? 'ok' : 'neutro'}">${t.ativo ? 'Ativo' : 'Inativo'}</span></td>
        <td>${podeEditar ? `<div class="acoes-linha"><button class="btn btn-mini" data-acao="editar" data-id="${t.id}">Editar</button>
          <button class="btn btn-mini" data-acao="alternar" data-id="${t.id}">${t.ativo ? 'Inativar' : 'Reativar'}</button></div>` : ''}</td></tr>`).join('')
        : '<tr><td colspan="6" class="vazio-td">Nenhum tipo cadastrado. Use “Novo tipo” ou “Carregar modelos iniciais”.</td></tr>';
    } catch (err) { console.error(err); $('linhas').innerHTML = `<tr><td colspan="6" class="erro">Não foi possível carregar: ${esc(err.message)}</td></tr>`; }
  }

  function formulario(t = null) {
    const x = t || {};
    const dlg = document.createElement('dialog'); dlg.className = 'modal';
    dlg.innerHTML = `<form id="f" novalidate><h2>${t ? 'Editar tipo de obrigação' : 'Novo tipo de obrigação'}</h2>
      <div class="grade">
        <label class="campo c2">Nome *<input name="nome" value="${esc(x.nome)}" required></label>
        <label class="campo">Departamento<select name="departamento">${Object.entries(DEPARTAMENTOS).map(([k, v]) => `<option value="${k}" ${(x.departamento || 'fiscal') === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
        <label class="campo c3">Descrição<textarea name="descricao" rows="2">${esc(x.descricao)}</textarea></label>
        <label class="campo">Periodicidade *<select name="periodicidade">${Object.entries(PERIODICIDADES).map(([k, v]) => `<option value="${k}" ${(x.periodicidade || 'mensal') === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
        <label class="campo c2">Prazo de vencimento (descreva)<input name="prazo_vencimento" value="${esc(x.prazo_vencimento)}"></label>
        <div class="campo c3">Regimes aplicáveis<div class="marcas">${Object.entries(REGIMES).map(([k, v]) => `<label><input type="checkbox" name="reg" value="${k}" ${(x.regimes_aplicaveis || []).includes(k) ? 'checked' : ''}>${v}</label>`).join('')}</div></div>
        <label class="campo c2">Estados aplicáveis (UFs separadas por vírgula; vazio = todos)<input name="estados" value="${esc((x.estados_aplicaveis || []).join(', '))}"></label>
        <label class="campo">Atividades aplicáveis (separe por vírgula)<input name="atividades" value="${esc((x.atividades_aplicaveis || []).join(', '))}"></label>
        <label class="campo c3">Fonte normativa<input name="fonte_normativa" value="${esc(x.fonte_normativa)}"></label>
        <label class="campo">Início da vigência<input name="vigencia_inicio" type="date" value="${esc(x.vigencia_inicio)}"></label>
        <label class="campo">Fim da vigência<input name="vigencia_fim" type="date" value="${esc(x.vigencia_fim)}"></label>
      </div><p class="erro" id="f-erro" role="alert"></p>
      <div class="acoes"><button type="button" class="btn" id="f-cancelar">Cancelar</button><button class="btn btn-primario" id="f-salvar">Salvar</button></div></form>`;
    document.body.append(dlg); dlg.showModal();
    const fechar = () => { dlg.close(); dlg.remove(); };
    dlg.querySelector('#f-cancelar').onclick = fechar; dlg.addEventListener('cancel', () => setTimeout(() => dlg.remove()));
    dlg.querySelector('#f').onsubmit = async ev => {
      ev.preventDefault();
      const erro = dlg.querySelector('#f-erro'), btn = dlg.querySelector('#f-salvar'), fd = new FormData(ev.target);
      const f = Object.fromEntries(fd), txt = k => f[k]?.trim() || null;
      const lista = k => (f[k] || '').split(',').map(s => s.trim()).filter(Boolean);
      const ufs = lista('estados').map(s => s.toUpperCase());
      erro.textContent = '';
      if (!txt('nome')) { erro.textContent = 'Informe o nome da obrigação.'; return; }
      const invalida = ufs.find(u => !UFS.includes(u));
      if (invalida) { erro.textContent = `UF inválida: ${invalida}.`; return; }
      if (f.vigencia_inicio && f.vigencia_fim && f.vigencia_fim < f.vigencia_inicio) { erro.textContent = 'O fim da vigência não pode ser anterior ao início.'; return; }
      const dados = {
        nome: txt('nome'), descricao: txt('descricao'), departamento: f.departamento, periodicidade: f.periodicidade,
        prazo_vencimento: txt('prazo_vencimento'), regimes_aplicaveis: fd.getAll('reg'), estados_aplicaveis: ufs,
        atividades_aplicaveis: lista('atividades'), fonte_normativa: txt('fonte_normativa'),
        vigencia_inicio: txt('vigencia_inicio'), vigencia_fim: txt('vigencia_fim')
      };
      btn.disabled = true;
      try {
        if (t) await atualizar(t.id, dados); else await criar(ws.id, dados);
        fechar(); aviso(t ? 'Tipo atualizado.' : 'Tipo cadastrado.'); carregar();
      } catch (err) { erro.textContent = err.message; btn.disabled = false; }
    };
  }

  let timer;
  $('busca').oninput = e => { clearTimeout(timer); timer = setTimeout(() => { estado.busca = e.target.value; carregar(); }, 300); };
  $('situacao').onchange = e => { estado.situacao = e.target.value; carregar(); };
  if (podeEditar) {
    $('novo').onclick = () => formulario();
    $('modelos').onclick = async () => {
      if (!confirm('Carregar modelos iniciais (PGDAS-D, DAS, DEFIS, DCTFWeb, EFD-Reinf, ECD, ECF, DAS-MEI e outros)? Nomes que já existem são mantidos. Prazos e fontes ficam em branco para você preencher.')) return;
      try { await semear(ws.id, MODELOS); aviso('Modelos iniciais carregados.'); carregar(); }
      catch (err) { aviso(err.message, 'erro'); }
    };
  }
  $('linhas').onclick = async ev => {
    const b = ev.target.closest('[data-acao]'); if (!b) return;
    const t = itens.find(i => i.id === b.dataset.id); if (!t) return;
    if (b.dataset.acao === 'editar') return formulario(t);
    if (!confirm(t.ativo ? 'Inativar este tipo? Obrigações já cadastradas são mantidas.' : 'Reativar este tipo?')) return;
    b.disabled = true;
    try { await atualizar(t.id, { ativo: !t.ativo }); aviso(t.ativo ? 'Tipo inativado.' : 'Tipo reativado.'); carregar(); }
    catch (err) { aviso(err.message, 'erro'); b.disabled = false; }
  };
  carregar();
}
