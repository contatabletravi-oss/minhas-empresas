// Lista de obrigações: filtros, cadastro, edição, conclusão, cancelamento e histórico.
import { iniciarPagina } from './shell.js';
import { listar, obter, concluir, cancelar, historico, empresasParaSelecao, membros as listarMembros } from '../services/obrigacoes.js';
import { listarAtivos } from '../services/catalogo.js';
import { abrirFormulario } from './obrigacao-form.js';
import { dataBR, hojeISO, esc } from '../utils/formatacao.js';
import { STATUS_OBRIGACAO, STATUS_FINAIS, CAMPOS_HIST, DEPARTAMENTOS } from '../utils/rotulos.js';

const ctx = await iniciarPagina('/pages/obrigacoes');
if (ctx) {
  const { main, ws, podeObrigacoes, aviso } = ctx;
  const estado = { empresa: '', tipo: '', competencia: '', de: '', ate: '', status: 'abertas', pagina: 0, tamanho: 25 };
  let empresas = [], tipos = [], membros = [];
  const $ = id => document.getElementById(id);
  const emailDe = id => membros.find(m => m.user_id === id)?.email || '—';

  try { [empresas, tipos, membros] = await Promise.all([empresasParaSelecao(), listarAtivos(), listarMembros(ws.id)]); }
  catch (err) { console.error(err); aviso('Não foi possível carregar empresas, tipos ou membros: ' + err.message, 'erro'); }

  main.innerHTML = `
    <div class="cabecalho"><div><h1>Obrigações</h1><p class="sub" id="resumo"></p></div>
      ${podeObrigacoes ? '<button class="btn btn-primario" id="nova">Nova obrigação</button>' : ''}</div>
    <div class="filtros">
      <label>Empresa<select id="f-empresa"><option value="">Todas</option>${empresas.map(e => `<option value="${e.id}">${esc(e.razao_social)}</option>`).join('')}</select></label>
      <label>Tipo<select id="f-tipo"><option value="">Todos</option>${tipos.map(t => `<option value="${t.id}">${esc(t.nome)}</option>`).join('')}</select></label>
      <label>Competência<input type="month" id="f-comp"></label>
      <label>Vencimento de<input type="date" id="f-de"></label>
      <label>Vencimento até<input type="date" id="f-ate"></label>
      <label>Situação<select id="f-status"><option value="abertas">Em aberto</option><option value="todas">Todas</option>
        ${Object.entries(STATUS_OBRIGACAO).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></label>
    </div>
    <div class="rolagem"><table class="tabela"><thead><tr><th>Empresa</th><th>Obrigação</th><th>Compet.</th><th>Vencimento</th><th>Situação</th><th>Responsável</th><th></th></tr></thead>
      <tbody id="linhas"></tbody></table></div>
    <div class="paginacao"><button class="btn" id="ant">Anterior</button><span id="pag"></span><button class="btn" id="prox">Próxima</button></div>`;

  const classe = s => s === 'atrasada' ? 'critico' : ['concluida', 'transmitida'].includes(s) ? 'ok' : 'neutro';
  let itensAtuais = [];

  async function carregar() {
    $('linhas').innerHTML = '<tr><td colspan="7" class="vazio-td">Carregando…</td></tr>';
    try {
      const { itens, total } = await listar(estado);
      itensAtuais = itens;
      const paginas = Math.max(1, Math.ceil(total / estado.tamanho));
      $('resumo').textContent = `${total} ${total === 1 ? 'obrigação encontrada' : 'obrigações encontradas'}`;
      $('pag').textContent = `Página ${estado.pagina + 1} de ${paginas}`;
      $('ant').disabled = estado.pagina === 0; $('prox').disabled = estado.pagina + 1 >= paginas;
      const hoje = hojeISO();
      $('linhas').innerHTML = itens.length ? itens.map(o => `<tr>
        <td><a href="/pages/empresa?id=${o.company_id}">${esc(o.empresa?.razao_social || '—')}</a></td>
        <td>${esc(o.tipo?.nome || o.titulo || 'Sem tipo')}<br><small>${esc(DEPARTAMENTOS[o.departamento] || o.departamento)}</small></td>
        <td>${o.competencia ? dataBR(o.competencia).slice(3) : '—'}</td>
        <td>${dataBR(o.data_vencimento)}${o.data_vencimento === hoje && !STATUS_FINAIS.includes(o.status_efetivo) ? ' <span class="badge alerta">Hoje</span>' : ''}</td>
        <td><span class="badge ${classe(o.status_efetivo)}">${STATUS_OBRIGACAO[o.status_efetivo] || o.status_efetivo}</span></td>
        <td>${o.responsavel_id ? esc(emailDe(o.responsavel_id)) : '<small>Sem responsável</small>'}</td>
        <td><div class="acoes-linha"><button class="btn btn-mini" data-acao="detalhes" data-id="${o.id}">Detalhes</button>
          ${podeObrigacoes ? `${STATUS_FINAIS.includes(o.status_efetivo) ? '' : `<button class="btn btn-mini" data-acao="concluir" data-id="${o.id}">Concluir</button>`}
          <button class="btn btn-mini" data-acao="editar" data-id="${o.id}">Editar</button>
          <button class="btn btn-mini" data-acao="cancelar" data-id="${o.id}">Cancelar</button>` : ''}</div></td></tr>`).join('')
        : '<tr><td colspan="7" class="vazio-td">Nenhuma obrigação encontrada. Ajuste os filtros ou use “Nova obrigação”.</td></tr>';
    } catch (err) { console.error(err); $('linhas').innerHTML = `<tr><td colspan="7" class="erro">Não foi possível carregar: ${esc(err.message)}</td></tr>`; }
  }

  const filtro = (id, chave, evento = 'onchange') => { $(id)[evento] = e => { estado[chave] = e.target.value; estado.pagina = 0; carregar(); }; };
  filtro('f-empresa', 'empresa'); filtro('f-tipo', 'tipo'); filtro('f-comp', 'competencia');
  filtro('f-de', 'de'); filtro('f-ate', 'ate'); filtro('f-status', 'status');
  $('ant').onclick = () => { estado.pagina--; carregar(); };
  $('prox').onclick = () => { estado.pagina++; carregar(); };

  const form = obrigacao => abrirFormulario({ workspaceId: ws.id, obrigacao, empresas, tipos, membros,
    empresaId: estado.empresa, aoSalvar: msg => { aviso(msg); carregar(); } });
  if (podeObrigacoes) $('nova').onclick = () => form(null);

  // Formata o valor de um campo do histórico.
  const valorHist = (campo, v) => {
    if (v === null || v === undefined || v === '') return '—';
    if (campo === 'status') return STATUS_OBRIGACAO[v] || v;
    if (campo === 'responsavel_id') return emailDe(v);
    if (campo === 'company_id') return empresas.find(e => e.id === v)?.razao_social || '—';
    if (campo === 'obligation_type_id') return tipos.find(t => t.id === v)?.nome || '—';
    if (campo === 'cancelada') return v ? 'Sim' : 'Não';
    if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return dataBR(v);
    return String(v);
  };
  const descreverMudancas = h => {
    if (h.operacao === 'INSERT') return 'Obrigação criada';
    const mudou = Object.keys(CAMPOS_HIST).filter(c => JSON.stringify(h.dados_anteriores?.[c]) !== JSON.stringify(h.dados_novos?.[c]));
    return mudou.length ? mudou.map(c => `${CAMPOS_HIST[c]}: ${esc(valorHist(c, h.dados_anteriores?.[c]))} → ${esc(valorHist(c, h.dados_novos?.[c]))}`).join('; ') : 'Atualização sem mudança relevante';
  };

  async function detalhes(id) {
    const o = await obter(id); if (!o) return;
    const hist = await historico(id);
    const emp = empresas.find(e => e.id === o.company_id)?.razao_social, tipo = tipos.find(t => t.id === o.obligation_type_id)?.nome;
    const d = (r, v) => `<div><dt>${r}</dt><dd>${v ? esc(v) : '—'}</dd></div>`;
    const dlg = document.createElement('dialog'); dlg.className = 'modal';
    dlg.innerHTML = `<h2>${esc(tipo || o.titulo || 'Obrigação')}</h2><dl class="dados">
      ${d('Empresa', emp)}${d('Departamento', DEPARTAMENTOS[o.departamento])}${d('Competência', o.competencia ? dataBR(o.competencia).slice(3) : '')}
      ${d('Vencimento', dataBR(o.data_vencimento))}${d('Situação', STATUS_OBRIGACAO[itensAtuais.find(i => i.id === id)?.status_efetivo || o.status])}
      ${d('Responsável', o.responsavel_id ? emailDe(o.responsavel_id) : '')}${d('Transmissão', o.data_transmissao ? dataBR(o.data_transmissao) : '')}
      ${d('Recibo', o.numero_recibo)}${d('Conclusão', o.data_conclusao ? dataBR(o.data_conclusao) : '')}${d('Observações', o.observacoes)}</dl>
      <h2 style="margin-top:1rem">Histórico</h2>
      ${hist.length ? `<ul class="diff">${hist.map(h => `<li>${new Date(h.created_at).toLocaleString('pt-BR')} — ${descreverMudancas(h)}${h.user_id ? ' (' + esc(emailDe(h.user_id)) + ')' : ''}</li>`).join('')}</ul>` : '<p class="vazio">Sem registros.</p>'}
      <div class="acoes" style="margin-top:1rem"><button class="btn" id="fechar">Fechar</button></div>`;
    document.body.append(dlg); dlg.showModal();
    const fechar = () => { dlg.close(); dlg.remove(); };
    dlg.querySelector('#fechar').onclick = fechar; dlg.addEventListener('cancel', () => setTimeout(() => dlg.remove()));
  }

  $('linhas').onclick = async ev => {
    const b = ev.target.closest('[data-acao]'); if (!b) return;
    const { acao, id } = b.dataset; b.disabled = true;
    try {
      if (acao === 'detalhes') await detalhes(id);
      else if (acao === 'editar') form(await obter(id));
      else if (acao === 'concluir') { if (confirm('Marcar esta obrigação como concluída hoje?')) { await concluir(id); aviso('Obrigação concluída.'); carregar(); } }
      else if (acao === 'cancelar') { if (confirm('Cancelar esta obrigação? O registro e o histórico são mantidos, mas ela deixa de aparecer nas listas.')) { await cancelar(id); aviso('Obrigação cancelada.'); carregar(); } }
    } catch (err) { console.error(err); aviso(err.message, 'erro'); }
    b.disabled = false;
  };
  carregar();
}
