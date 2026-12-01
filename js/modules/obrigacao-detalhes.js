// Janela de detalhes de uma obrigação (somente leitura) com histórico.
import { historico } from '../services/obrigacoes.js';
import { dataBR, esc } from '../utils/formatacao.js';
import { STATUS_OBRIGACAO, CAMPOS_HIST, DEPARTAMENTOS } from '../utils/rotulos.js';

export async function abrirDetalhes(o, membros = []) {
  const emailDe = id => membros.find(m => m.user_id === id)?.email || '—';
  const valor = (c, v) => {
    if (v === null || v === undefined || v === '') return '—';
    if (c === 'status') return STATUS_OBRIGACAO[v] || v;
    if (c === 'responsavel_id') return emailDe(v);
    if (c === 'cancelada') return v ? 'Sim' : 'Não';
    if (c === 'company_id' || c === 'obligation_type_id') return '(alterado)';
    if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return dataBR(v);
    return String(v);
  };
  const mudancas = h => {
    if (h.operacao === 'INSERT') return 'Obrigação criada';
    const mudou = Object.keys(CAMPOS_HIST).filter(c => JSON.stringify(h.dados_anteriores?.[c]) !== JSON.stringify(h.dados_novos?.[c]));
    return mudou.length ? mudou.map(c => `${CAMPOS_HIST[c]}: ${esc(valor(c, h.dados_anteriores?.[c]))} → ${esc(valor(c, h.dados_novos?.[c]))}`).join('; ') : 'Atualização sem mudança relevante';
  };
  const dlg = document.createElement('dialog'); dlg.className = 'modal';
  const d = (r, v) => `<div><dt>${r}</dt><dd>${v ? esc(v) : '—'}</dd></div>`;
  dlg.innerHTML = `<h2>${esc(o.tipo_nome || o.titulo || 'Obrigação')}</h2><dl class="dados">
    ${d('Empresa', o.razao_social)}${d('Departamento', DEPARTAMENTOS[o.departamento] || o.departamento)}
    ${d('Competência', o.competencia ? dataBR(o.competencia).slice(3) : '')}${d('Vencimento', dataBR(o.data_vencimento))}
    ${d('Situação', STATUS_OBRIGACAO[o.status_efetivo] || o.status_efetivo)}${d('Responsável', o.responsavel_id ? emailDe(o.responsavel_id) : '')}
    ${d('Transmissão', o.data_transmissao ? dataBR(o.data_transmissao) : '')}${d('Recibo', o.numero_recibo)}
    ${d('Conclusão', o.data_conclusao ? dataBR(o.data_conclusao) : '')}${d('Observações', o.observacoes)}</dl>
    <h2 style="margin-top:1rem">Histórico</h2><div id="hist"><p class="vazio">Carregando…</p></div>
    <div class="acoes" style="margin-top:1rem"><a class="btn" href="/pages/obrigacoes">Abrir em Obrigações</a><button class="btn" id="fechar">Fechar</button></div>`;
  document.body.append(dlg); dlg.showModal();
  const fechar = () => { dlg.close(); dlg.remove(); };
  dlg.querySelector('#fechar').onclick = fechar; dlg.addEventListener('cancel', () => setTimeout(() => dlg.remove()));
  try {
    const hist = await historico(o.id);
    dlg.querySelector('#hist').innerHTML = hist.length
      ? `<ul class="diff">${hist.map(h => `<li>${new Date(h.created_at).toLocaleString('pt-BR')} — ${mudancas(h)}${h.user_id ? ' (' + esc(emailDe(h.user_id)) + ')' : ''}</li>`).join('')}</ul>`
      : '<p class="vazio">Sem registros.</p>';
  } catch (err) { dlg.querySelector('#hist').innerHTML = `<p class="erro">Não foi possível carregar o histórico: ${esc(err.message)}</p>`; }
}
