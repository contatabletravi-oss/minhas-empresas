// Janela de envio de documento (arquivo no armazenamento privado + registro).
import { enviar, obrigacoesDaEmpresa } from '../services/documentos.js';
import { esc, dataBR } from '../utils/formatacao.js';
import { TIPOS_DOCUMENTO } from '../utils/rotulos.js';

export function abrirUpload({ workspaceId, empresas, prefill = {}, aoSalvar }) {
  const dlg = document.createElement('dialog'); dlg.className = 'modal';
  const travado = !!prefill.company_id;
  dlg.innerHTML = `<form id="f" novalidate><h2>Enviar documento</h2><div class="grade">
    <label class="campo c3">Arquivo * (PDF, imagem, XML, CSV, TXT, Excel, Word ou ZIP; até 20 MB)<input type="file" name="arquivo" required></label>
    <label class="campo">Tipo *<select name="tipo">${Object.entries(TIPOS_DOCUMENTO).map(([k, v]) => `<option value="${k}" ${prefill.tipo === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
    <label class="campo c2">Empresa<select name="company_id" ${travado ? 'disabled' : ''}><option value="">Sem empresa (documento do escritório)</option>
      ${empresas.map(e => `<option value="${e.id}" ${prefill.company_id === e.id ? 'selected' : ''}>${esc(e.razao_social)}</option>`).join('')}</select></label>
    <label class="campo c2">Obrigação vinculada<select name="obligation_id" ${prefill.obligation_id ? 'disabled' : ''}><option value="">Nenhuma</option></select></label>
    <label class="campo">Competência<input type="month" name="competencia" value="${esc(prefill.competencia || '')}"></label></div>
    <p class="erro" id="f-erro" role="alert"></p>
    <div class="acoes"><button type="button" class="btn" id="f-cancelar">Cancelar</button><button class="btn btn-primario" id="f-salvar">Enviar</button></div></form>`;
  document.body.append(dlg); dlg.showModal();
  const fechar = () => { dlg.close(); dlg.remove(); };
  dlg.querySelector('#f-cancelar').onclick = fechar; dlg.addEventListener('cancel', () => setTimeout(() => dlg.remove()));
  const campo = n => dlg.querySelector(`[name=${n}]`);

  async function carregarObrigacoes(companyId) {
    const sel = campo('obligation_id');
    sel.innerHTML = '<option value="">Nenhuma</option>';
    if (!companyId) return;
    try {
      const l = await obrigacoesDaEmpresa(companyId);
      sel.innerHTML += l.map(o => `<option value="${o.id}" ${prefill.obligation_id === o.id ? 'selected' : ''}>${esc(o.tipo_nome || o.titulo || 'Sem tipo')} — ${o.competencia ? dataBR(o.competencia).slice(3) : 's/ comp.'} (venc. ${dataBR(o.data_vencimento)})</option>`).join('');
    } catch (err) { dlg.querySelector('#f-erro').textContent = 'Não foi possível carregar as obrigações: ' + err.message; }
  }
  campo('company_id').onchange = e => carregarObrigacoes(e.target.value);
  carregarObrigacoes(prefill.company_id || '');

  dlg.querySelector('#f').onsubmit = async ev => {
    ev.preventDefault();
    const erro = dlg.querySelector('#f-erro'), btn = dlg.querySelector('#f-salvar');
    erro.textContent = ''; btn.disabled = true; btn.textContent = 'Enviando…';
    try {
      const comp = campo('competencia').value;
      await enviar({
        workspaceId, file: campo('arquivo').files[0], tipo: campo('tipo').value,
        companyId: prefill.company_id || campo('company_id').value || null,
        obligationId: prefill.obligation_id || campo('obligation_id').value || null,
        competencia: comp ? comp + '-01' : null
      });
      fechar(); aoSalvar('Documento enviado.');
    } catch (err) { erro.textContent = err.message; btn.disabled = false; btn.textContent = 'Enviar'; }
  };
}
