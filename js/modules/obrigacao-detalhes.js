// Janela de detalhes de uma obrigação (somente leitura) com histórico.
import { historico } from '../services/obrigacoes.js';
import { porObrigacao, baixar } from '../services/documentos.js';
import { abrirUpload } from './documento-upload.js';
import { dataBR, esc } from '../utils/formatacao.js';
import { STATUS_OBRIGACAO, CAMPOS_HIST, DEPARTAMENTOS, TIPOS_DOCUMENTO } from '../utils/rotulos.js';

// opts: { workspaceId, empresas, podeAnexar } habilita o envio de documentos nesta obrigação.
export async function abrirDetalhes(o, membros = [], opts = {}) {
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
    <h2 style="margin-top:1rem">Documentos anexados</h2><div id="docs"><p class="vazio">Carregando…</p></div>
    ${opts.podeAnexar ? '<div class="acoes" style="justify-content:flex-start;margin-top:.5rem"><button class="btn btn-mini" id="anexar">Anexar documento</button></div>' : ''}
    <h2 style="margin-top:1rem">Histórico</h2><div id="hist"><p class="vazio">Carregando…</p></div>
    <div class="acoes" style="margin-top:1rem"><a class="btn" href="/pages/obrigacoes">Abrir em Obrigações</a><button class="btn" id="fechar">Fechar</button></div>`;
  document.body.append(dlg); dlg.showModal();
  const fechar = () => { dlg.close(); dlg.remove(); };
  dlg.querySelector('#fechar').onclick = fechar; dlg.addEventListener('cancel', () => setTimeout(() => dlg.remove()));
  async function carregarDocs() {
    const el = dlg.querySelector('#docs');
    try {
      const docs = await porObrigacao(o.id);
      el.innerHTML = docs.length ? `<ul class="diff">${docs.map(d => `<li>${esc(d.nome)} <small>(${esc(TIPOS_DOCUMENTO[d.tipo] || d.tipo)})</small> <button class="btn btn-mini" data-doc="${d.id}">Baixar</button></li>`).join('')}</ul>` : '<p class="vazio">Nenhum documento anexado.</p>';
      el.querySelectorAll('[data-doc]').forEach(b => { b.onclick = async () => { b.disabled = true; try { await baixar(docs.find(d => d.id === b.dataset.doc)); } catch (err) { el.insertAdjacentHTML('beforeend', `<p class="erro">${esc(err.message)}</p>`); } b.disabled = false; }; });
    } catch (err) { el.innerHTML = `<p class="erro">Não foi possível carregar os documentos: ${esc(err.message)}</p>`; }
  }
  carregarDocs();
  const anexar = dlg.querySelector('#anexar');
  if (anexar) anexar.onclick = () => abrirUpload({ workspaceId: opts.workspaceId, empresas: opts.empresas || [],
    prefill: { company_id: o.company_id, obligation_id: o.id, competencia: o.competencia ? o.competencia.slice(0, 7) : '' }, aoSalvar: carregarDocs });
  try {
    const hist = await historico(o.id);
    dlg.querySelector('#hist').innerHTML = hist.length
      ? `<ul class="diff">${hist.map(h => `<li>${new Date(h.created_at).toLocaleString('pt-BR')} — ${mudancas(h)}${h.user_id ? ' (' + esc(emailDe(h.user_id)) + ')' : ''}</li>`).join('')}</ul>`
      : '<p class="vazio">Sem registros.</p>';
  } catch (err) { dlg.querySelector('#hist').innerHTML = `<p class="erro">Não foi possível carregar o histórico: ${esc(err.message)}</p>`; }
}
