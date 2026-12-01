// Formulário (modal) de guias de impostos, com anexo opcional da guia e do comprovante.
import { criar, atualizar } from '../services/guias.js';
import { enviar, obrigacoesDaEmpresa, baixar } from '../services/documentos.js';
import { lerMoeda } from '../utils/moeda.js';
import { esc, dataBR, hojeISO } from '../utils/formatacao.js';
import { STATUS_GUIA_EDITAVEIS } from '../utils/rotulos.js';

const fmtValor = v => v === null || v === undefined ? '' : Number(v).toFixed(2).replace('.', ',');

export function abrirFormularioGuia({ workspaceId, guia = null, empresas, tiposUsados = [], aoSalvar, aviso }) {
  const g = guia || {};
  const statusAtual = g.status || 'a_apurar';
  const dlg = document.createElement('dialog'); dlg.className = 'modal';
  dlg.innerHTML = `<form id="f" novalidate><h2>${guia ? 'Editar guia' : 'Nova guia'}</h2><div class="grade">
    <label class="campo c2">Empresa *<select name="company_id"><option value="">Selecione…</option>${empresas.map(e => `<option value="${e.id}" ${g.company_id === e.id ? 'selected' : ''}>${esc(e.razao_social)}</option>`).join('')}</select></label>
    <label class="campo">Competência *<input type="month" name="competencia" value="${esc((g.competencia || '').slice(0, 7))}"></label>
    <label class="campo c2">Tipo de imposto *<input name="tipo_imposto" list="tipos-imposto" value="${esc(g.tipo_imposto)}" placeholder="ex.: DAS, ISS, ICMS"><datalist id="tipos-imposto">${tiposUsados.map(t => `<option value="${esc(t)}">`).join('')}</datalist></label>
    <label class="campo">Valor (R$)<input name="valor" inputmode="decimal" value="${esc(fmtValor(g.valor))}" placeholder="0,00"></label>
    <label class="campo">Data de apuração<input type="date" name="data_apuracao" value="${esc(g.data_apuracao)}"></label>
    <label class="campo">Vencimento<input type="date" name="data_vencimento" value="${esc(g.data_vencimento)}"></label>
    <label class="campo">Data de pagamento<input type="date" name="data_pagamento" value="${esc(g.data_pagamento)}"></label>
    <label class="campo">Situação<select name="status">${Object.entries(STATUS_GUIA_EDITAVEIS).map(([k, v]) => `<option value="${k}" ${statusAtual === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
    <label class="campo">Número da guia<input name="numero_guia" value="${esc(g.numero_guia)}"></label>
    <label class="campo c2">Obrigação vinculada<select name="obligation_id"><option value="">Nenhuma</option></select></label>
    <label class="campo c3">Documento da guia ${g.documento_guia_id ? '(já anexado; envie outro para substituir)' : ''}<input type="file" name="arq_guia"></label>
    <label class="campo c3">Comprovante de pagamento ${g.comprovante_id ? '(já anexado; envie outro para substituir)' : ''}<input type="file" name="arq_comp"></label></div>
    <p class="nota">O sistema não calcula impostos: informe os valores apurados por você.</p>
    <p class="erro" id="f-erro" role="alert"></p>
    <div class="acoes"><button type="button" class="btn" id="f-cancelar">Cancelar</button><button class="btn btn-primario" id="f-salvar">Salvar</button></div></form>`;
  document.body.append(dlg); dlg.showModal();
  const fechar = () => { dlg.close(); dlg.remove(); };
  dlg.querySelector('#f-cancelar').onclick = fechar; dlg.addEventListener('cancel', () => setTimeout(() => dlg.remove()));
  const campo = n => dlg.querySelector(`[name=${n}]`);

  async function carregarObrigacoes(companyId) {
    const sel = campo('obligation_id'); sel.innerHTML = '<option value="">Nenhuma</option>'; if (!companyId) return;
    try {
      const l = await obrigacoesDaEmpresa(companyId);
      sel.innerHTML += l.map(o => `<option value="${o.id}" ${g.obligation_id === o.id ? 'selected' : ''}>${esc(o.tipo_nome || o.titulo || 'Sem tipo')} — ${o.competencia ? dataBR(o.competencia).slice(3) : 's/ comp.'}</option>`).join('');
    } catch (err) { dlg.querySelector('#f-erro').textContent = 'Não foi possível carregar as obrigações: ' + err.message; }
  }
  campo('company_id').onchange = e => carregarObrigacoes(e.target.value);
  carregarObrigacoes(g.company_id || '');

  dlg.querySelector('#f').onsubmit = async ev => {
    ev.preventDefault();
    const erro = dlg.querySelector('#f-erro'), btn = dlg.querySelector('#f-salvar'), v = n => campo(n).value.trim();
    erro.textContent = '';
    if (!v('company_id')) { erro.textContent = 'Selecione a empresa.'; return; }
    if (!v('competencia')) { erro.textContent = 'Informe a competência.'; return; }
    if (!v('tipo_imposto')) { erro.textContent = 'Informe o tipo de imposto.'; return; }
    let valor; try { valor = lerMoeda(v('valor')); } catch (e) { erro.textContent = e.message; return; }
    const dados = {
      company_id: v('company_id'), obligation_id: v('obligation_id') || null, tipo_imposto: v('tipo_imposto'), competencia: v('competencia') + '-01',
      valor, data_apuracao: v('data_apuracao') || null, data_vencimento: v('data_vencimento') || null, data_pagamento: v('data_pagamento') || null,
      status: v('status'), numero_guia: v('numero_guia') || null
    };
    if (dados.status === 'pago' && !dados.data_pagamento) dados.data_pagamento = hojeISO();
    btn.disabled = true; btn.textContent = 'Salvando…';
    try {
      const id = guia ? guia.id : await criar(workspaceId, dados);
      if (guia) await atualizar(guia.id, dados);
      // Anexos: a guia já está salva; se o envio falhar, basta reenviar editando a guia.
      const anexos = {};
      const base = { workspaceId, companyId: dados.company_id, obligationId: dados.obligation_id, competencia: dados.competencia };
      try {
        const fg = campo('arq_guia').files[0], fc = campo('arq_comp').files[0];
        if (fg) anexos.documento_guia_id = (await enviar({ ...base, file: fg, tipo: 'guia' })).id;
        if (fc) anexos.comprovante_id = (await enviar({ ...base, file: fc, tipo: 'comprovante_pagamento' })).id;
        if (Object.keys(anexos).length) await atualizar(id, anexos);
      } catch (errAnexo) {
        if (Object.keys(anexos).length) await atualizar(id, anexos).catch(() => {});
        fechar(); aoSalvar(); aviso(`Guia salva, mas um anexo falhou: ${errAnexo.message} Edite a guia para reenviar.`, 'erro'); return;
      }
      fechar(); aoSalvar(); aviso(guia ? 'Guia atualizada.' : 'Guia cadastrada.');
    } catch (err) { erro.textContent = err.message; btn.disabled = false; btn.textContent = 'Salvar'; }
  };
}
