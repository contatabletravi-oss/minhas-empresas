// Formulário (modal) de tarefas — layout alinhado ao design system v2.
import { criar, atualizar } from '../services/tarefas.js';
import { obrigacoesDaEmpresa } from '../services/documentos.js';
import { esc, hojeISO } from '../utils/formatacao.js';
import { PRIORIDADES, STATUS_TAREFA } from '../utils/rotulos.js';

export function abrirFormularioTarefa({ workspaceId, tarefa = null, empresas, membros, aoSalvar }) {
  const t = tarefa || {};
  const dlg = document.createElement('dialog');
  dlg.className = 'modal';
  const opc = (mapa, atual) =>
    Object.entries(mapa).map(([k, v]) =>
      `<option value="${k}" ${atual === k ? 'selected' : ''}>${v}</option>`
    ).join('');

  dlg.innerHTML = `
    <form id="f" novalidate>
      <div class="modal-header">
        <h2>${tarefa ? 'Editar tarefa' : 'Nova tarefa'}</h2>
        <button type="button" class="btn btn-icon" id="f-fechar" aria-label="Fechar">✕</button>
      </div>
      <div class="modal-body">
        <div class="grade">
          <label class="campo c3">Título *
            <input name="titulo" value="${esc(t.titulo)}" required maxlength="200" placeholder="Ex.: Revisar SPED da empresa X">
          </label>
          <label class="campo c3">Descrição
            <textarea name="descricao" rows="3" placeholder="Detalhes opcionais…">${esc(t.descricao)}</textarea>
          </label>
          <label class="campo c2">Empresa
            <select name="company_id">
              <option value="">Sem empresa</option>
              ${empresas.map(e =>
                `<option value="${e.id}" ${t.company_id === e.id ? 'selected' : ''}>${esc(e.razao_social)}</option>`
              ).join('')}
            </select>
          </label>
          <label class="campo">Prazo
            <input type="date" name="prazo" value="${esc(t.prazo)}">
          </label>
          <label class="campo c2">Obrigação vinculada
            <select name="obligation_id"><option value="">Nenhuma</option></select>
          </label>
          <label class="campo">Prioridade
            <select name="prioridade">${opc(PRIORIDADES, t.prioridade || 'media')}</select>
          </label>
          <label class="campo c2">Responsável
            <select name="responsavel_id">
              <option value="">Sem responsável</option>
              ${membros.map(m =>
                `<option value="${m.user_id}" ${t.responsavel_id === m.user_id ? 'selected' : ''}>${esc(m.email)}</option>`
              ).join('')}
            </select>
          </label>
          <label class="campo">Situação
            <select name="status">${opc(STATUS_TAREFA, t.status || 'pendente')}</select>
          </label>
        </div>
        <p class="erro" id="f-erro" role="alert"></p>
      </div>
      <div class="modal-footer">
        <button type="button" class="btn" id="f-cancelar">Cancelar</button>
        <button class="btn btn-primario" id="f-salvar">Salvar</button>
      </div>
    </form>`;

  document.body.append(dlg);
  dlg.showModal();

  const fechar = () => { dlg.close(); dlg.remove(); };
  dlg.querySelector('#f-cancelar').onclick = fechar;
  dlg.querySelector('#f-fechar').onclick = fechar;
  dlg.addEventListener('cancel', () => setTimeout(() => dlg.remove()));

  const campo = n => dlg.querySelector(`[name=${n}]`);

  async function carregarObrigacoes(companyId) {
    const sel = campo('obligation_id');
    sel.innerHTML = '<option value="">Nenhuma</option>';
    if (!companyId) return;
    try {
      const lista = await obrigacoesDaEmpresa(companyId);
      sel.innerHTML = '<option value="">Nenhuma</option>' +
        lista.map(o =>
          `<option value="${o.id}" ${t.obligation_id === o.id ? 'selected' : ''}>${esc(o.titulo || o.tipo_nome || o.id.slice(0, 8))}</option>`
        ).join('');
    } catch (_) { /* silencioso */ }
  }

  campo('company_id').onchange = e => carregarObrigacoes(e.target.value);
  if (t.company_id) carregarObrigacoes(t.company_id);

  dlg.querySelector('#f').onsubmit = async e => {
    e.preventDefault();
    const erro = dlg.querySelector('#f-erro');
    const btn = dlg.querySelector('#f-salvar');
    erro.textContent = '';
    const v = n => (campo(n)?.value || '').trim();
    if (!v('titulo')) {
      erro.textContent = 'Informe o título da tarefa.';
      return;
    }
    const dados = {
      titulo: v('titulo'),
      descricao: v('descricao') || null,
      company_id: v('company_id') || null,
      obligation_id: v('obligation_id') || null,
      responsavel_id: v('responsavel_id') || null,
      prioridade: v('prioridade'),
      prazo: v('prazo') || null,
      status: v('status'),
      data_conclusao: v('status') === 'concluida' ? (t.data_conclusao || hojeISO()) : null
    };
    btn.disabled = true;
    try {
      if (tarefa) await atualizar(tarefa.id, dados);
      else await criar(workspaceId, dados);
      fechar();
      aoSalvar(tarefa ? 'Tarefa atualizada.' : 'Tarefa criada.');
    } catch (err) {
      erro.textContent = err.message;
      btn.disabled = false;
    }
  };
}
