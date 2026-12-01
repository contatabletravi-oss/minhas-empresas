// Formulário (modal) de regras de recorrência. Todos os prazos e critérios são informados pelo usuário.
import { criarRegra, atualizarRegra } from '../services/automacao.js';
import { calcularVencimento, resumoVencimento } from '../utils/vencimento.js';
import { dataBR, esc, hojeISO } from '../utils/formatacao.js';
import { REGIMES, UFS } from '../utils/rotulos.js';

const REQUISITOS = {
  possui_funcionarios: 'Possui funcionários', possui_inscricao_estadual: 'Possui inscrição estadual',
  contribuinte_icms: 'Contribuinte do ICMS', operacoes_interestaduais: 'Operações interestaduais', possui_retencoes: 'Retenções tributárias'
};

export function abrirFormularioRegra({ workspaceId, regra = null, tipos, aoSalvar }) {
  const x = regra || {}, el = x.regras_elegibilidade || {}, v = x.regra_vencimento || { tipo: 'dia_do_mes', dia: '', mes_offset: 1 };
  const disponiveis = tipos.filter(t => t.ativo || t.id === x.obligation_type_id);
  const dlg = document.createElement('dialog'); dlg.className = 'modal';
  dlg.innerHTML = `<form id="f" novalidate><h2>${regra ? 'Editar regra' : 'Nova regra de recorrência'}</h2>
    <fieldset><legend>Identificação</legend><div class="grade">
      <label class="campo c2">Tipo de obrigação *<select name="obligation_type_id" ${regra ? 'disabled' : ''}><option value="">Selecione…</option>
        ${disponiveis.map(t => `<option value="${t.id}" ${x.obligation_type_id === t.id ? 'selected' : ''}>${esc(t.nome)}</option>`).join('')}</select></label>
      <label class="campo">Modo<select name="modo"><option value="sugerir" ${x.modo !== 'automatico' ? 'selected' : ''}>Sugerir (você aceita ou rejeita)</option>
        <option value="automatico" ${x.modo === 'automatico' ? 'selected' : ''}>Criar automaticamente</option></select></label>
      <label class="campo c3">Nome da regra (opcional)<input name="nome" value="${esc(x.nome)}"></label></div></fieldset>
    <fieldset><legend>Vencimento</legend><div class="grade">
      <label class="campo c2">Como o prazo é definido<select name="vtipo"><option value="dia_do_mes" ${v.tipo === 'dia_do_mes' ? 'selected' : ''}>Dia fixo do mês, em relação à competência</option>
        <option value="dia_mes_ano" ${v.tipo === 'dia_mes_ano' ? 'selected' : ''}>Dia e mês fixos do ano</option></select></label>
      <label class="campo">Dia *<input name="dia" type="number" min="1" max="31" value="${esc(v.dia)}"></label>
      <label class="campo g-mes ${v.tipo === 'dia_do_mes' ? '' : 'oculto'}">Meses após a competência<input name="mes_offset" type="number" min="0" max="24" value="${esc(v.mes_offset ?? 0)}"></label>
      <label class="campo g-ano ${v.tipo === 'dia_mes_ano' ? '' : 'oculto'}">Mês do ano (1 a 12)<input name="mes" type="number" min="1" max="12" value="${esc(v.mes)}"></label>
      <label class="campo g-ano ${v.tipo === 'dia_mes_ano' ? '' : 'oculto'}">Anos após a competência<input name="ano_offset" type="number" min="0" max="5" value="${esc(v.ano_offset ?? 0)}"></label>
      <label class="campo">Se cair no fim de semana<select name="fim_de_semana"><option value="">Manter a data</option>
        <option value="antecipar" ${v.fim_de_semana === 'antecipar' ? 'selected' : ''}>Antecipar</option>
        <option value="postergar" ${v.fim_de_semana === 'postergar' ? 'selected' : ''}>Postergar</option></select></label>
      <label class="campo">Competência de exemplo<input name="exemplo" type="month" value="${hojeISO().slice(0, 7)}"></label></div>
      <div class="previa" id="previa"></div><p class="nota">Feriados não são considerados. Confira o prazo na legislação.</p></fieldset>
    <fieldset><legend>Quem recebe a obrigação</legend>
      <div class="campo">Regimes (vazio = usa os regimes do tipo)<div class="marcas">${Object.entries(REGIMES).map(([k, n]) =>
        `<label><input type="checkbox" name="reg" value="${k}" ${(el.regimes || []).includes(k) ? 'checked' : ''}>${n}</label>`).join('')}</div></div>
      <div class="campo"><div class="marcas"><label><input type="checkbox" name="todas" ${el.todas_empresas ? 'checked' : ''}>Aplicar a todas as empresas, de qualquer regime</label></div></div>
      <div class="grade"><label class="campo c2">Estados (UFs separadas por vírgula; vazio = todos)<input name="estados" value="${esc((el.estados || []).join(', '))}"></label>
        <label class="campo">Prefixos de CNAE principal<input name="cnae" value="${esc((el.cnae_prefixos || []).join(', '))}" placeholder="ex.: 47, 4711"></label>
        ${Object.entries(REQUISITOS).map(([k, n]) => `<label class="campo">${n}<select name="req_${k}"><option value="">Indiferente</option>
          <option value="true" ${el.requisitos?.[k] === true ? 'selected' : ''}>Exigir Sim</option><option value="false" ${el.requisitos?.[k] === false ? 'selected' : ''}>Exigir Não</option></select></label>`).join('')}
      </div></fieldset>
    <fieldset><legend>Vigência e fonte</legend><div class="grade">
      <label class="campo">Início da vigência<input name="vigencia_inicio" type="date" value="${esc(x.vigencia_inicio)}"></label>
      <label class="campo">Fim da vigência<input name="vigencia_fim" type="date" value="${esc(x.vigencia_fim)}"></label>
      <label class="campo c3">Fonte normativa<input name="fonte_normativa" value="${esc(x.fonte_normativa)}"></label></div></fieldset>
    <p class="erro" id="f-erro" role="alert"></p>
    <div class="acoes"><button type="button" class="btn" id="f-cancelar">Cancelar</button><button class="btn btn-primario" id="f-salvar">Salvar</button></div></form>`;
  document.body.append(dlg); dlg.showModal();
  const fechar = () => { dlg.close(); dlg.remove(); };
  dlg.querySelector('#f-cancelar').onclick = fechar; dlg.addEventListener('cancel', () => setTimeout(() => dlg.remove()));
  const campo = n => dlg.querySelector(`[name=${n}]`);

  const lerVencimento = () => {
    const tipo = campo('vtipo').value;
    const r = { tipo, dia: Number(campo('dia').value) };
    if (tipo === 'dia_do_mes') r.mes_offset = Number(campo('mes_offset').value || 0);
    else { r.mes = Number(campo('mes').value); r.ano_offset = Number(campo('ano_offset').value || 0); }
    if (campo('fim_de_semana').value) r.fim_de_semana = campo('fim_de_semana').value;
    return r;
  };
  const atualizarPrevia = () => {
    dlg.querySelectorAll('.g-mes').forEach(e => e.classList.toggle('oculto', campo('vtipo').value !== 'dia_do_mes'));
    dlg.querySelectorAll('.g-ano').forEach(e => e.classList.toggle('oculto', campo('vtipo').value !== 'dia_mes_ano'));
    const p = dlg.querySelector('#previa'), ex = campo('exemplo').value;
    try {
      const r = lerVencimento();
      p.textContent = ex ? `${resumoVencimento(r)}. Exemplo: competência ${dataBR(ex + '-01').slice(3)} → vencimento ${dataBR(calcularVencimento(r, ex + '-01'))}.` : resumoVencimento(r);
    } catch { p.textContent = 'Preencha o dia do vencimento para ver o exemplo.'; }
  };
  ['vtipo', 'dia', 'mes_offset', 'mes', 'ano_offset', 'fim_de_semana', 'exemplo'].forEach(n => { campo(n).oninput = atualizarPrevia; campo(n).onchange = atualizarPrevia; });
  atualizarPrevia();

  dlg.querySelector('#f').onsubmit = async ev => {
    ev.preventDefault();
    const erro = dlg.querySelector('#f-erro'), btn = dlg.querySelector('#f-salvar'), fd = new FormData(ev.target);
    const lista = n => (fd.get(n) || '').split(',').map(s => s.trim()).filter(Boolean);
    erro.textContent = '';
    const tipoId = regra ? regra.obligation_type_id : fd.get('obligation_type_id');
    if (!tipoId) { erro.textContent = 'Selecione o tipo de obrigação.'; return; }
    const tipo = tipos.find(t => t.id === tipoId);
    let venc;
    try { venc = lerVencimento(); calcularVencimento(venc, '2026-01-01'); } catch (e) { erro.textContent = e.message + '. Confira o dia, o mês e os deslocamentos.'; return; }
    const ufs = lista('estados').map(s => s.toUpperCase()), ruim = ufs.find(u => !UFS.includes(u));
    if (ruim) { erro.textContent = `UF inválida: ${ruim}.`; return; }
    const regimes = fd.getAll('reg'), todas = fd.get('todas') === 'on';
    if (!regimes.length && !(tipo?.regimes_aplicaveis || []).length && !todas) {
      erro.textContent = 'Defina quem recebe: escolha ao menos um regime ou marque “Aplicar a todas as empresas”.'; return;
    }
    const requisitos = {};
    Object.keys(REQUISITOS).forEach(k => { const val = fd.get('req_' + k); if (val) requisitos[k] = val === 'true'; });
    const eleg = {};
    if (regimes.length) eleg.regimes = regimes;
    if (todas) eleg.todas_empresas = true;
    if (ufs.length) eleg.estados = ufs;
    if (lista('cnae').length) eleg.cnae_prefixos = lista('cnae');
    if (Object.keys(requisitos).length) eleg.requisitos = requisitos;
    const dados = {
      nome: fd.get('nome')?.trim() || null, modo: fd.get('modo'), regra_vencimento: venc, regras_elegibilidade: eleg,
      vigencia_inicio: fd.get('vigencia_inicio') || null, vigencia_fim: fd.get('vigencia_fim') || null,
      fonte_normativa: fd.get('fonte_normativa')?.trim() || null
    };
    if (dados.vigencia_inicio && dados.vigencia_fim && dados.vigencia_fim < dados.vigencia_inicio) { erro.textContent = 'O fim da vigência não pode ser anterior ao início.'; return; }
    btn.disabled = true;
    try {
      if (regra) await atualizarRegra(regra.id, dados); else await criarRegra(workspaceId, { ...dados, obligation_type_id: tipoId });
      fechar(); aoSalvar(regra ? 'Regra atualizada.' : 'Regra cadastrada.');
    } catch (err) { erro.textContent = err.message; btn.disabled = false; }
  };
}
