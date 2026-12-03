// Tarefas: lista, filtros, criação, edição, conclusão e distribuição entre a equipe.
import { iniciarPagina } from './shell.js';
import { listar, atualizar, obter, atribuirEmLote } from '../services/tarefas.js';
import { empresasParaSelecao, membros as listarMembros } from '../services/obrigacoes.js';
import { abrirFormularioTarefa } from './tarefa-form.js';
import { dataBR, hojeISO, esc } from '../utils/formatacao.js';
import { PRIORIDADES, STATUS_TAREFA } from '../utils/rotulos.js';

const ctx = await iniciarPagina('/pages/tarefas');
if (ctx) {
  const { main, ws, user, podeObrigacoes: gestor, aviso } = ctx;
  const $ = id => document.getElementById(id);
  const estado = { responsavel: '', empresa: '', prioridade: '', status: 'abertas', de: '', ate: '', pagina: 0, tamanho: 25 };
  let empresas = [], membros = [], itens = [];
  try { [empresas, membros] = await Promise.all([empresasParaSelecao(), listarMembros(ws.id)]); } catch (err) { console.error(err); aviso('Não foi possível carregar empresas e equipe: ' + err.message, 'erro'); }
  const email = id => id ? (membros.find(m => m.user_id === id)?.email || '—') : 'Sem responsável';

  main.innerHTML = `<div class="cabecalho"><div><h1>Tarefas</h1><p class="sub" id="resumo"></p></div>${gestor ? '<div class="acoes"><a class="btn" href="/pages/importar#tarefas">Importar planilha</a><button class="btn btn-primario" id="nova">Nova tarefa</button></div>' : ''}</div>
    <div class="filtros">
      ${gestor ? `<label>Responsável<select id="f-resp"><option value="">Todos</option><option value="minhas">Minhas tarefas</option><option value="nenhum">Sem responsável</option>${membros.map(m => `<option value="${m.user_id}">${esc(m.email)}</option>`).join('')}</select></label>
      <label>Empresa<select id="f-emp"><option value="">Todas</option>${empresas.map(e => `<option value="${e.id}">${esc(e.razao_social)}</option>`).join('')}</select></label>` : ''}
      <label>Prioridade<select id="f-prio"><option value="">Todas</option>${Object.entries(PRIORIDADES).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></label>
      <label>Situação<select id="f-status"><option value="abertas">Em aberto</option><option value="todas">Todas</option>${Object.entries(STATUS_TAREFA).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></label>
      <label>Prazo de<input type="date" id="f-de"></label><label>Prazo até<input type="date" id="f-ate"></label></div>
    ${gestor ? `<div class="geracao" style="margin-bottom:.75rem"><label>Distribuir selecionadas para<select id="lote-resp"><option value="">Sem responsável</option>${membros.map(m => `<option value="${m.user_id}">${esc(m.email)}</option>`).join('')}</select></label><button class="btn" id="lote">Atribuir</button></div>` : ''}
    <div class="rolagem"><table class="tabela"><thead><tr>${gestor ? '<th><input type="checkbox" id="todas" aria-label="Selecionar todas"></th>' : ''}<th>Tarefa</th><th>Empresa</th><th>Responsável</th><th>Prioridade</th><th>Prazo</th><th>Situação</th><th></th></tr></thead><tbody id="linhas"></tbody></table></div>
    <div class="paginacao"><button class="btn" id="ant">Anterior</button><span id="pag"></span><button class="btn" id="prox">Próxima</button></div>`;

  const cols = gestor ? 8 : 7, hoje = hojeISO();
  async function carregar() {
    $('linhas').innerHTML = `<tr><td colspan="${cols}" class="vazio-td">Carregando…</td></tr>`;
    try {
      const r = await listar(estado, user.id); itens = r.itens;
      const paginas = Math.max(1, Math.ceil(r.total / estado.tamanho));
      $('resumo').textContent = `${r.total} ${r.total === 1 ? 'tarefa' : 'tarefas'}`;
      $('pag').textContent = `Página ${estado.pagina + 1} de ${paginas}`; $('ant').disabled = estado.pagina === 0; $('prox').disabled = estado.pagina + 1 >= paginas;
      $('linhas').innerHTML = itens.length ? itens.map(t => {
        const aberta = !['concluida', 'cancelada'].includes(t.status), atrasada = aberta && t.prazo && t.prazo < hoje;
        return `<tr>${gestor ? `<td><input type="checkbox" class="sel" value="${t.id}" aria-label="Selecionar"></td>` : ''}
          <td><strong>${esc(t.titulo)}</strong>${t.descricao ? `<br><small>${esc(t.descricao)}</small>` : ''}</td>
          <td>${t.company_id ? `<a href="/pages/empresa?id=${t.company_id}">${esc(t.empresa_nome || '—')}</a>` : '—'}</td><td>${esc(email(t.responsavel_id))}</td>
          <td><span class="badge ${t.prioridade === 'urgente' ? 'critico' : t.prioridade === 'alta' ? 'alerta' : 'neutro'}">${PRIORIDADES[t.prioridade]}</span></td>
          <td>${t.prazo ? dataBR(t.prazo) : '—'}${atrasada ? ' <span class="badge critico">Atrasada</span>' : ''}</td>
          <td><span class="badge ${t.status === 'concluida' ? 'ok' : 'neutro'}">${STATUS_TAREFA[t.status]}</span></td>
          <td><div class="acoes-linha">${aberta ? `${t.status === 'pendente' ? `<button class="btn btn-mini" data-acao="andamento" data-id="${t.id}">Iniciar</button>` : ''}<button class="btn btn-mini" data-acao="concluir" data-id="${t.id}">Concluir</button>` : ''}
            ${gestor ? `<button class="btn btn-mini" data-acao="editar" data-id="${t.id}">Editar</button>` : ''}</div></td></tr>`; }).join('')
        : `<tr><td colspan="${cols}" class="vazio-td">Nenhuma tarefa encontrada.</td></tr>`;
    } catch (err) { console.error(err); $('linhas').innerHTML = `<tr><td colspan="${cols}" class="erro">Não foi possível carregar: ${esc(err.message)}</td></tr>`; }
  }
  const filtro = (id, k) => { if ($(id)) $(id).onchange = e => { estado[k] = e.target.value; estado.pagina = 0; carregar(); }; };
  filtro('f-resp', 'responsavel'); filtro('f-emp', 'empresa'); filtro('f-prio', 'prioridade'); filtro('f-status', 'status'); filtro('f-de', 'de'); filtro('f-ate', 'ate');
  $('ant').onclick = () => { estado.pagina--; carregar(); }; $('prox').onclick = () => { estado.pagina++; carregar(); };
  const form = tarefa => abrirFormularioTarefa({ workspaceId: ws.id, tarefa, empresas, membros, aoSalvar: m => { aviso(m); carregar(); } });
  if (gestor) {
    $('nova').onclick = () => form(null);
    $('todas').onchange = e => document.querySelectorAll('.sel').forEach(c => { c.checked = e.target.checked; });
    $('lote').onclick = async () => {
      const ids = [...document.querySelectorAll('.sel:checked')].map(c => c.value);
      if (!ids.length) return aviso('Selecione ao menos uma tarefa.', 'erro');
      const quem = $('lote-resp').value ? email($('lote-resp').value) : 'nenhum responsável';
      if (!confirm(`Atribuir ${ids.length} tarefa(s) a ${quem}?`)) return;
      try { const n = await atribuirEmLote(ids, $('lote-resp').value); aviso(`${n} tarefa(s) atribuída(s).`); carregar(); } catch (err) { aviso(err.message, 'erro'); }
    };
  }
  $('linhas').onclick = async ev => {
    const b = ev.target.closest('[data-acao]'); if (!b) return; b.disabled = true;
    try {
      const { acao, id } = b.dataset;
      if (acao === 'editar') form(await obter(id));
      else if (acao === 'andamento') { await atualizar(id, { status: 'em_andamento' }); carregar(); }
      else if (acao === 'concluir' && confirm('Marcar esta tarefa como concluída?')) { await atualizar(id, { status: 'concluida', data_conclusao: hojeISO() }); aviso('Tarefa concluída.'); carregar(); }
    } catch (err) { console.error(err); aviso(err.message, 'erro'); }
    b.disabled = false;
  };
  carregar();
}
