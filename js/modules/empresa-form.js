// Formulário (modal) de cadastro e edição de empresas.
import { criar, atualizar } from '../services/empresas.js';
import { cnpjValido, soDigitos } from '../utils/validacao.js';
import { cnpj as fmtCnpj, esc } from '../utils/formatacao.js';
import { REGIMES, UFS } from '../utils/rotulos.js';

const triOpcoes = v => ['', 'true', 'false'].map((o, i) =>
  `<option value="${o}" ${String(v ?? '') === o ? 'selected' : ''}>${['Não informado', 'Sim', 'Não'][i]}</option>`).join('');
const tri = v => v === '' ? null : v === 'true';

export function abrirFormulario({ workspaceId, empresa = null, aoSalvar }) {
  const e = empresa || {}, end = e.endereco || {};
  const dlg = document.createElement('dialog'); dlg.className = 'modal';
  dlg.innerHTML = `<form id="f" novalidate>
    <h2>${empresa ? 'Editar empresa' : 'Nova empresa'}</h2>
    <fieldset><legend>Dados cadastrais</legend><div class="grade">
      <label class="campo c2">Razão social *<input name="razao_social" value="${esc(e.razao_social)}" required></label>
      <label class="campo">Nome fantasia<input name="nome_fantasia" value="${esc(e.nome_fantasia)}"></label>
      <label class="campo">CNPJ *<input name="cnpj" inputmode="numeric" value="${esc(fmtCnpj(e.cnpj))}" placeholder="00.000.000/0000-00" required></label>
      <label class="campo">Inscrição estadual<input name="inscricao_estadual" value="${esc(e.inscricao_estadual)}"></label>
      <label class="campo">Inscrição municipal<input name="inscricao_municipal" value="${esc(e.inscricao_municipal)}"></label>
      <label class="campo c2">Logradouro<input name="logradouro" value="${esc(end.logradouro)}"></label>
      <label class="campo">Número<input name="numero" value="${esc(end.numero)}"></label>
      <label class="campo">Complemento<input name="complemento" value="${esc(end.complemento)}"></label>
      <label class="campo">Bairro<input name="bairro" value="${esc(end.bairro)}"></label>
      <label class="campo">Município<input name="municipio" value="${esc(e.municipio)}"></label>
      <label class="campo">Estado<select name="estado"><option value="">—</option>${UFS.map(u => `<option ${e.estado === u ? 'selected' : ''}>${u}</option>`).join('')}</select></label>
      <label class="campo">CEP<input name="cep" inputmode="numeric" value="${esc(e.cep)}" placeholder="00000-000"></label>
      <label class="campo">Telefone<input name="telefone" type="tel" value="${esc(e.telefone)}"></label>
      <label class="campo">E-mail<input name="email" type="email" value="${esc(e.email)}"></label>
    </div></fieldset>
    <fieldset><legend>Dados tributários</legend><div class="grade">
      <label class="campo">Regime tributário<select name="regime_tributario"><option value="">Não informado</option>${Object.entries(REGIMES).map(([k, v]) => `<option value="${k}" ${e.regime_tributario === k ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
      <label class="campo">CNAE principal<input name="cnae_principal" value="${esc(e.cnae_principal)}"></label>
      <label class="campo">CNAEs secundários (separe por vírgula)<input name="cnaes_secundarios" value="${esc((e.cnaes_secundarios || []).join(', '))}"></label>
      <label class="campo c2">Atividade econômica<input name="atividade_economica" value="${esc(e.atividade_economica)}"></label>
      <label class="campo">Início das atividades<input name="data_inicio_atividades" type="date" value="${esc(e.data_inicio_atividades)}"></label>
      <label class="campo">Situação cadastral<input name="situacao_cadastral" value="${esc(e.situacao_cadastral)}"></label>
      <label class="campo c3">Particularidades tributárias<textarea name="particularidades_tributarias" rows="2">${esc(e.particularidades_tributarias)}</textarea></label>
    </div></fieldset>
    <fieldset><legend>Informações operacionais</legend><div class="grade">
      <label class="campo">Possui funcionários?<select name="possui_funcionarios">${triOpcoes(e.possui_funcionarios)}</select></label>
      <label class="campo">Possui inscrição estadual?<select name="possui_inscricao_estadual">${triOpcoes(e.possui_inscricao_estadual)}</select></label>
      <label class="campo">Contribuinte do ICMS?<select name="contribuinte_icms">${triOpcoes(e.contribuinte_icms)}</select></label>
      <label class="campo">Operações interestaduais?<select name="operacoes_interestaduais">${triOpcoes(e.operacoes_interestaduais)}</select></label>
      <label class="campo">Retenções tributárias?<select name="possui_retencoes">${triOpcoes(e.possui_retencoes)}</select></label>
      <label class="campo">Acompanhar Fator R?<select name="fator_r"><option value="false">Não</option><option value="true" ${e.fator_r ? 'selected' : ''}>Sim</option></select></label>
      <label class="campo c3">Observações internas<textarea name="observacoes" rows="2">${esc(e.observacoes)}</textarea></label>
    </div></fieldset>
    <p class="erro" id="f-erro" role="alert"></p>
    <div class="acoes"><button type="button" class="btn" id="f-cancelar">Cancelar</button>
      <button class="btn btn-primario" id="f-salvar">Salvar</button></div></form>`;
  document.body.append(dlg); dlg.showModal();
  const fechar = () => { dlg.close(); dlg.remove(); };
  dlg.querySelector('#f-cancelar').onclick = fechar;
  dlg.addEventListener('cancel', () => setTimeout(() => dlg.remove()));

  dlg.querySelector('#f').onsubmit = async ev => {
    ev.preventDefault();
    const erro = dlg.querySelector('#f-erro'), btn = dlg.querySelector('#f-salvar');
    const f = Object.fromEntries(new FormData(ev.target));
    const txt = k => f[k]?.trim() || null;
    erro.textContent = '';
    if (!txt('razao_social')) { erro.textContent = 'Informe a razão social.'; return; }
    if (!cnpjValido(f.cnpj)) { erro.textContent = 'CNPJ inválido. Confira os 14 dígitos.'; return; }
    const cep = soDigitos(f.cep);
    if (cep && cep.length !== 8) { erro.textContent = 'CEP deve ter 8 dígitos.'; return; }
    const dados = {
      razao_social: txt('razao_social'), nome_fantasia: txt('nome_fantasia'), cnpj: soDigitos(f.cnpj),
      inscricao_estadual: txt('inscricao_estadual'), inscricao_municipal: txt('inscricao_municipal'),
      endereco: Object.fromEntries(['logradouro', 'numero', 'complemento', 'bairro'].filter(k => txt(k)).map(k => [k, txt(k)])),
      municipio: txt('municipio'), estado: txt('estado'), cep: cep || null, telefone: txt('telefone'), email: txt('email'),
      regime_tributario: txt('regime_tributario'), cnae_principal: txt('cnae_principal'),
      cnaes_secundarios: (f.cnaes_secundarios || '').split(',').map(s => s.trim()).filter(Boolean),
      atividade_economica: txt('atividade_economica'), data_inicio_atividades: txt('data_inicio_atividades'),
      situacao_cadastral: txt('situacao_cadastral'), particularidades_tributarias: txt('particularidades_tributarias'),
      possui_funcionarios: tri(f.possui_funcionarios), possui_inscricao_estadual: tri(f.possui_inscricao_estadual),
      contribuinte_icms: tri(f.contribuinte_icms), operacoes_interestaduais: tri(f.operacoes_interestaduais),
      possui_retencoes: tri(f.possui_retencoes), fator_r: f.fator_r === 'true', observacoes: txt('observacoes')
    };
    btn.disabled = true;
    try {
      if (empresa) await atualizar(empresa.id, dados); else await criar(workspaceId, dados);
      fechar(); aoSalvar(empresa ? 'Empresa atualizada.' : 'Empresa cadastrada.');
    } catch (err) { erro.textContent = err.message; btn.disabled = false; }
  };
}
