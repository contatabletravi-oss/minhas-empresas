// Formulário (modal) de cadastro e edição de obrigações.
import { criar, atualizar } from '../services/obrigacoes.js';
import { esc, hojeISO } from '../utils/formatacao.js';
import { STATUS_EDITAVEIS, DEPARTAMENTOS } from '../utils/rotulos.js';

const opcoes = (mapa, atual) => Object.entries(mapa).map(([k, v]) => `<option value="${k}" ${atual === k ? 'selected' : ''}>${esc(v)}</option>`).join('');

export function abrirFormulario({ workspaceId, obrigacao = null, empresas, tipos, membros, empresaId = '', aoSalvar }) {
  const o = obrigacao || {};
  const statusAtual = o.status === 'atrasada' ? 'pendente' : (o.status || 'pendente');
  const dlg = document.createElement('dialog'); dlg.className = 'modal';
  dlg.innerHTML = `<form id="f" novalidate>
    <h2>${obrigacao ? 'Editar obrigação' : 'Nova obrigação'}</h2>
    <div class="grade">
      <label class="campo c2">Empresa *<select name="company_id" required><option value="">Selecione…</option>
        ${empresas.map(e => `<option value="${e.id}" ${(o.company_id || empresaId) === e.id ? 'selected' : ''}>${esc(e.razao_social)}</option>`).join('')}</select></label>
      <label class="campo">Competência<input name="competencia" type="month" value="${esc((o.competencia || '').slice(0, 7))}"></label>
      <label class="campo c2">Tipo de obrigação<select name="obligation_type_id"><option value="">Sem tipo (informar título)</option>
        ${tipos.map(t => `<option value="${t.id}" data-dep="${esc(t.departamento)}" ${o.obligation_type_id === t.id ? 'selected' : ''}>${esc(t.nome)}</option>`).join('')}</select></label>
      <label class="campo">Departamento<select name="departamento">${opcoes(DEPARTAMENTOS, o.departamento || 'fiscal')}</select></label>
      <label class="campo c3">Título (obrigatório se não houver tipo)<input name="titulo" value="${esc(o.titulo)}"></label>
      <label class="campo">Vencimento *<input name="data_vencimento" type="date" value="${esc(o.data_vencimento)}" required></label>
      <label class="campo">Situação<select name="status">${opcoes(STATUS_EDITAVEIS, statusAtual)}</select></label>
      <label class="campo">Responsável<select name="responsavel_id"><option value="">Sem responsável</option>
        ${membros.map(m => `<option value="${m.user_id}" ${o.responsavel_id === m.user_id ? 'selected' : ''}>${esc(m.email)}</option>`).join('')}</select></label>
      <label class="campo">Data de transmissão<input name="data_transmissao" type="date" value="${esc(o.data_transmissao)}"></label>
      <label class="campo">Número do recibo<input name="numero_recibo" value="${esc(o.numero_recibo)}"></label>
      <label class="campo">Data de conclusão<input name="data_conclusao" type="date" value="${esc(o.data_conclusao)}"></label>
      <label class="campo c3">Observações<textarea name="observacoes" rows="3">${esc(o.observacoes)}</textarea></label>
    </div>
    <p class="nota">Para anexar comprovantes, abra os detalhes da obrigação (botão “Anexar documento”) ou use a página Documentos.</p>
    <p class="erro" id="f-erro" role="alert"></p>
    <div class="acoes"><button type="button" class="btn" id="f-cancelar">Cancelar</button>
      <button class="btn btn-primario" id="f-salvar">Salvar</button></div></form>`;
  document.body.append(dlg); dlg.showModal();
  const fechar = () => { dlg.close(); dlg.remove(); };
  dlg.querySelector('#f-cancelar').onclick = fechar;
  dlg.addEventListener('cancel', () => setTimeout(() => dlg.remove()));

  // Ao escolher o tipo, sugere o departamento do tipo (não altera prazos nem regras).
  dlg.querySelector('[name=obligation_type_id]').onchange = e => {
    const dep = e.target.selectedOptions[0]?.dataset.dep;
    if (dep && DEPARTAMENTOS[dep]) dlg.querySelector('[name=departamento]').value = dep;
  };

  dlg.querySelector('#f').onsubmit = async ev => {
    ev.preventDefault();
    const erro = dlg.querySelector('#f-erro'), btn = dlg.querySelector('#f-salvar');
    const f = Object.fromEntries(new FormData(ev.target));
    const txt = k => f[k]?.trim() || null;
    erro.textContent = '';
    if (!f.company_id) { erro.textContent = 'Selecione a empresa.'; return; }
    if (!f.obligation_type_id && !txt('titulo')) { erro.textContent = 'Escolha um tipo de obrigação ou informe um título.'; return; }
    if (!f.data_vencimento) { erro.textContent = 'Informe a data de vencimento.'; return; }
    const dados = {
      company_id: f.company_id, obligation_type_id: f.obligation_type_id || null, titulo: txt('titulo'),
      departamento: f.departamento, competencia: f.competencia ? f.competencia + '-01' : null,
      data_vencimento: f.data_vencimento, status: f.status, responsavel_id: f.responsavel_id || null,
      data_transmissao: txt('data_transmissao'), numero_recibo: txt('numero_recibo'),
      data_conclusao: txt('data_conclusao'), observacoes: txt('observacoes')
    };
    if (dados.status === 'concluida' && !dados.data_conclusao) dados.data_conclusao = hojeISO();
    btn.disabled = true;
    try {
      if (obrigacao) await atualizar(obrigacao.id, dados); else await criar(workspaceId, dados);
      fechar(); aoSalvar(obrigacao ? 'Obrigação atualizada.' : 'Obrigação cadastrada.');
    } catch (err) { erro.textContent = err.message; btn.disabled = false; }
  };
}
