// Tarefas: lista + quadro Kanban com drag-and-drop, filtros, criação e edição.
import { iniciarPagina } from './shell.js';
import { listar, listarKanban, atualizar, atualizarStatus, obter, atribuirEmLote } from '../services/tarefas.js';
import { empresasParaSelecao, membros as listarMembros } from '../services/obrigacoes.js';
import { abrirFormularioTarefa } from './tarefa-form.js';
import { dataBR, hojeISO, esc } from '../utils/formatacao.js';
import { PRIORIDADES, STATUS_TAREFA } from '../utils/rotulos.js';

const COLUNAS = [
  { status: 'pendente', rotulo: 'Pendente' },
  { status: 'em_andamento', rotulo: 'Em andamento' },
  { status: 'concluida', rotulo: 'Concluída' },
  { status: 'cancelada', rotulo: 'Cancelada' }
];

const ctx = await iniciarPagina('/pages/tarefas');
if (ctx) {
  // Injeta CSS do Kanban se ainda não estiver
  if (!document.querySelector('link[href*="tarefas.css"]')) {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = '/css/tarefas.css';
    document.head.append(link);
  }

  const { main, ws, user, podeObrigacoes: gestor, aviso } = ctx;
  const $ = id => document.getElementById(id);
  const estado = {
    responsavel: '', empresa: '', prioridade: '', status: 'abertas',
    de: '', ate: '', pagina: 0, tamanho: 25, vista: localStorage.getItem('tarefas-vista') || 'kanban'
  };
  let empresas = [], membros = [], itens = [], dragId = null;
  try {
    [empresas, membros] = await Promise.all([empresasParaSelecao(), listarMembros(ws.id)]);
  } catch (err) {
    console.error(err);
    aviso('Não foi possível carregar empresas e equipe: ' + err.message, 'erro');
  }
  const email = id => id ? (membros.find(m => m.user_id === id)?.email || '—') : 'Sem responsável';
  const hoje = hojeISO();

  main.innerHTML = `
    <div class="cabecalho">
      <div>
        <h1>Tarefas</h1>
        <p class="sub" id="resumo"></p>
      </div>
      <div class="acoes" style="align-items:center;gap:.6rem">
        <div class="view-toggle" role="group" aria-label="Modo de visualização">
          <button type="button" id="v-kanban" aria-pressed="${estado.vista === 'kanban'}">Kanban</button>
          <button type="button" id="v-lista" aria-pressed="${estado.vista === 'lista'}">Lista</button>
        </div>
        ${gestor ? `<a class="btn" href="/pages/importar#tarefas">Importar</a>
        <button class="btn btn-primario" id="nova">Nova tarefa</button>` : ''}
      </div>
    </div>

    <div class="filtros" id="filtros">
      ${gestor ? `
        <label>Responsável
          <select id="f-resp">
            <option value="">Todos</option>
            <option value="minhas">Minhas tarefas</option>
            <option value="nenhum">Sem responsável</option>
            ${membros.map(m => `<option value="${m.user_id}">${esc(m.email)}</option>`).join('')}
          </select>
        </label>
        <label>Empresa
          <select id="f-emp">
            <option value="">Todas</option>
            ${empresas.map(e => `<option value="${e.id}">${esc(e.razao_social)}</option>`).join('')}
          </select>
        </label>` : ''}
      <label>Prioridade
        <select id="f-prio">
          <option value="">Todas</option>
          ${Object.entries(PRIORIDADES).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}
        </select>
      </label>
      <label id="lbl-status">Situação
        <select id="f-status">
          <option value="abertas">Em aberto</option>
          <option value="todas">Todas</option>
          ${Object.entries(STATUS_TAREFA).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}
        </select>
      </label>
      <label>Prazo de<input type="date" id="f-de"></label>
      <label>Prazo até<input type="date" id="f-ate"></label>
    </div>

    ${gestor ? `<div class="barra" id="lote-bar" hidden style="margin-bottom:1rem">
      <span id="lote-n">0 selecionadas</span>
      <select id="lote-resp"><option value="">Atribuir a…</option>
        ${membros.map(m => `<option value="${m.user_id}">${esc(m.email)}</option>`).join('')}
        <option value="__nenhum">Remover responsável</option>
      </select>
      <button class="btn btn-sm" id="lote-ok">Aplicar</button>
    </div>` : ''}

    <div id="conteudo-vista"></div>
  `;

  // --- Helpers de render ---
  function cardHtml(t) {
    const atrasada = t.prazo && t.prazo < hoje && !['concluida', 'cancelada'].includes(t.status);
    return `
      <article class="k-card" draggable="true" data-id="${t.id}" data-status="${t.status}">
        <div class="k-card-titulo">${esc(t.titulo)}</div>
        <div class="k-card-meta">
          <span class="prio ${t.prioridade}">${PRIORIDADES[t.prioridade] || t.prioridade}</span>
          ${t.prazo ? `<span class="${atrasada ? 'atrasada' : ''}">${atrasada ? '⚠ ' : ''}${dataBR(t.prazo)}</span>` : '<span>Sem prazo</span>'}
          <span title="${esc(email(t.responsavel_id))}">${esc((email(t.responsavel_id) || '').split('@')[0])}</span>
        </div>
        ${t.empresa_nome ? `<div class="k-card-empresa" title="${esc(t.empresa_nome)}">${esc(t.empresa_nome)}</div>` : ''}
        <div class="k-card-actions">
          <button type="button" class="btn btn-sm" data-editar="${t.id}">Editar</button>
          ${t.prazo ? `<a class="btn btn-sm" href="/pages/calendario?data=${t.prazo}&vista=dia&tipo=tarefas" title="Ver no calendário">Calendário</a>` : ''}
        </div>
      </article>`;
  }

  function renderKanban(lista) {
    const porStatus = Object.fromEntries(COLUNAS.map(c => [c.status, []]));
    lista.forEach(t => {
      if (porStatus[t.status]) porStatus[t.status].push(t);
    });
    const total = lista.length;
    $('resumo').textContent = `${total} tarefa${total !== 1 ? 's' : ''} no quadro`;

    const html = COLUNAS.map(col => {
      const cards = porStatus[col.status];
      return `
        <div class="kanban-col" data-status="${col.status}">
          <div class="kanban-col-header">
            <h3>${col.rotulo}</h3>
            <span class="count">${cards.length}</span>
          </div>
          <div class="kanban-cards" data-drop="${col.status}">
            ${cards.length
              ? cards.map(cardHtml).join('')
              : '<div class="kanban-vazio">Arraste tarefas aqui</div>'}
          </div>
        </div>`;
    }).join('');

    $('conteudo-vista').innerHTML = `<div class="kanban">${html}</div>`;
    bindDragAndDrop();
    bindCardActions();
  }

  function renderLista(lista, total) {
    const paginas = Math.max(1, Math.ceil(total / estado.tamanho));
    $('resumo').textContent = `${total} tarefa${total !== 1 ? 's' : ''} encontrada${total !== 1 ? 's' : ''}`;
    $('conteudo-vista').innerHTML = `
      <div class="rolagem">
        <table class="tabela">
          <thead>
            <tr>
              ${gestor ? '<th style="width:36px"></th>' : ''}
              <th>Título</th><th>Prioridade</th><th>Prazo</th>
              <th>Responsável</th><th>Empresa</th><th>Situação</th><th></th>
            </tr>
          </thead>
          <tbody id="linhas">
            ${lista.length ? lista.map(t => {
              const atrasada = t.prazo && t.prazo < hoje && !['concluida', 'cancelada'].includes(t.status);
              return `<tr data-id="${t.id}">
                ${gestor ? `<td><input type="checkbox" class="chk" value="${t.id}"></td>` : ''}
                <td><strong>${esc(t.titulo)}</strong>${t.descricao ? `<br><small>${esc(t.descricao.slice(0, 80))}${t.descricao.length > 80 ? '…' : ''}</small>` : ''}</td>
                <td><span class="badge ${t.prioridade === 'urgente' ? 'critico' : t.prioridade === 'alta' ? 'alerta' : 'neutro'}">${PRIORIDADES[t.prioridade]}</span></td>
                <td class="${atrasada ? 'erro' : ''}">${t.prazo ? dataBR(t.prazo) : '—'}</td>
                <td>${esc(email(t.responsavel_id))}</td>
                <td>${esc(t.empresa_nome || '—')}</td>
                <td><span class="badge ${t.status === 'concluida' ? 'ok' : t.status === 'cancelada' ? 'neutro' : t.status === 'em_andamento' ? 'info' : 'neutro'}">${STATUS_TAREFA[t.status]}</span></td>
                <td class="acoes-td">
                  <button class="btn btn-sm" data-editar="${t.id}">Editar</button>
                  ${t.status === 'pendente' ? `<button class="btn btn-sm" data-iniciar="${t.id}">Iniciar</button>` : ''}
                  ${['pendente', 'em_andamento'].includes(t.status) ? `<button class="btn btn-sm btn-primario" data-concluir="${t.id}">Concluir</button>` : ''}
                </td>
              </tr>`;
            }).join('') : `<tr><td colspan="${gestor ? 8 : 7}" class="vazio-td">Nenhuma tarefa encontrada.</td></tr>`}
          </tbody>
        </table>
      </div>
      <div class="paginacao">
        <button class="btn" id="ant" ${estado.pagina === 0 ? 'disabled' : ''}>Anterior</button>
        <span id="pag">Página ${estado.pagina + 1} de ${paginas}</span>
        <button class="btn" id="prox" ${estado.pagina + 1 >= paginas ? 'disabled' : ''}>Próxima</button>
      </div>`;

    const ant = $('ant'), prox = $('prox');
    if (ant) ant.onclick = () => { estado.pagina--; carregar(); };
    if (prox) prox.onclick = () => { estado.pagina++; carregar(); };

    bindCardActions();
    if (gestor) bindLote();
  }

  // --- Drag and drop ---
  function bindDragAndDrop() {
    const board = $('conteudo-vista').querySelector('.kanban');
    if (!board) return;

    board.querySelectorAll('.k-card').forEach(card => {
      card.addEventListener('dragstart', e => {
        dragId = card.dataset.id;
        card.classList.add('dragging');
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', dragId);
      });
      card.addEventListener('dragend', () => {
        card.classList.remove('dragging');
        board.querySelectorAll('.kanban-col').forEach(c => c.classList.remove('drag-over'));
        dragId = null;
      });
    });

    board.querySelectorAll('.kanban-col').forEach(col => {
      const dropZone = col.querySelector('.kanban-cards');
      col.addEventListener('dragover', e => {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        col.classList.add('drag-over');
      });
      col.addEventListener('dragleave', e => {
        if (!col.contains(e.relatedTarget)) col.classList.remove('drag-over');
      });
      col.addEventListener('drop', async e => {
        e.preventDefault();
        col.classList.remove('drag-over');
        const id = e.dataTransfer.getData('text/plain') || dragId;
        const novoStatus = col.dataset.status;
        if (!id || !novoStatus) return;

        const card = board.querySelector(`.k-card[data-id="${id}"]`);
        if (!card || card.dataset.status === novoStatus) return;

        const statusAnterior = card.dataset.status;
        card.classList.add('atualizando');
        // Move visualmente
        const vazio = dropZone.querySelector('.kanban-vazio');
        if (vazio) vazio.remove();
        dropZone.append(card);
        card.dataset.status = novoStatus;
        atualizarContadores();

        try {
          await atualizarStatus(id, novoStatus);
          // Atualiza cache local
          const t = itens.find(x => x.id === id);
          if (t) {
            t.status = novoStatus;
            t.data_conclusao = novoStatus === 'concluida' ? hoje : null;
          }
          aviso(`Tarefa movida para “${STATUS_TAREFA[novoStatus]}”.`);
        } catch (err) {
          // Reverte
          const colOrig = board.querySelector(`.kanban-col[data-status="${statusAnterior}"] .kanban-cards`);
          if (colOrig) colOrig.append(card);
          card.dataset.status = statusAnterior;
          atualizarContadores();
          aviso(err.message, 'erro');
        } finally {
          card.classList.remove('atualizando');
        }
      });
    });
  }

  function atualizarContadores() {
    document.querySelectorAll('.kanban-col').forEach(col => {
      const n = col.querySelectorAll('.k-card').length;
      const count = col.querySelector('.count');
      if (count) count.textContent = n;
      const zone = col.querySelector('.kanban-cards');
      if (n === 0 && zone && !zone.querySelector('.kanban-vazio')) {
        zone.innerHTML = '<div class="kanban-vazio">Arraste tarefas aqui</div>';
      }
    });
  }

  function bindCardActions() {
    const root = $('conteudo-vista');
    root.onclick = async e => {
      const btnEditar = e.target.closest('[data-editar]');
      if (btnEditar) {
        const t = itens.find(x => x.id === btnEditar.dataset.editar) || await obter(btnEditar.dataset.editar);
        if (t) abrirFormularioTarefa({
          workspaceId: ws.id, tarefa: t, empresas, membros,
          aoSalvar: msg => { aviso(msg); carregar(); }
        });
        return;
      }
      const btnIniciar = e.target.closest('[data-iniciar]');
      if (btnIniciar) {
        try {
          await atualizarStatus(btnIniciar.dataset.iniciar, 'em_andamento');
          aviso('Tarefa iniciada.');
          carregar();
        } catch (err) { aviso(err.message, 'erro'); }
        return;
      }
      const btnConcluir = e.target.closest('[data-concluir]');
      if (btnConcluir) {
        try {
          await atualizarStatus(btnConcluir.dataset.concluir, 'concluida');
          aviso('Tarefa concluída.');
          carregar();
        } catch (err) { aviso(err.message, 'erro'); }
      }
    };
  }

  function bindLote() {
    const bar = $('lote-bar');
    const atualizarBar = () => {
      const checks = [...document.querySelectorAll('.chk:checked')];
      if (bar) {
        bar.hidden = checks.length === 0;
        const n = $('lote-n');
        if (n) n.textContent = `${checks.length} selecionada${checks.length !== 1 ? 's' : ''}`;
      }
    };
    document.querySelectorAll('.chk').forEach(c => c.onchange = atualizarBar);
    const ok = $('lote-ok');
    if (ok) ok.onclick = async () => {
      const ids = [...document.querySelectorAll('.chk:checked')].map(c => c.value);
      const sel = $('lote-resp').value;
      if (!ids.length || !sel) return;
      try {
        const n = await atribuirEmLote(ids, sel === '__nenhum' ? null : sel);
        aviso(`${n} tarefa${n !== 1 ? 's' : ''} atualizada${n !== 1 ? 's' : ''}.`);
        carregar();
      } catch (err) { aviso(err.message, 'erro'); }
    };
  }

  // --- Carregar dados ---
  async function carregar() {
    const container = $('conteudo-vista');
    container.innerHTML = `<div class="carregando"><span class="spinner"></span> Carregando…</div>`;

    // No Kanban, força status "todas" para mostrar as 4 colunas
    const statusFiltro = estado.vista === 'kanban' ? 'todas' : estado.status;
    // Esconde filtro de situação no Kanban (as colunas já são o status)
    const lbl = $('lbl-status');
    if (lbl) lbl.style.display = estado.vista === 'kanban' ? 'none' : '';

    try {
      if (estado.vista === 'kanban') {
        itens = await listarKanban({
          responsavel: estado.responsavel,
          empresa: estado.empresa,
          prioridade: estado.prioridade,
          status: statusFiltro,
          de: estado.de,
          ate: estado.ate,
          limite: 250
        }, user.id);
        renderKanban(itens);
      } else {
        const { itens: lista, total } = await listar({
          responsavel: estado.responsavel,
          empresa: estado.empresa,
          prioridade: estado.prioridade,
          status: estado.status,
          de: estado.de,
          ate: estado.ate,
          pagina: estado.pagina,
          tamanho: estado.tamanho
        }, user.id);
        itens = lista;
        renderLista(lista, total);
      }
    } catch (err) {
      console.error(err);
      container.innerHTML = `<p class="erro">Não foi possível carregar: ${esc(err.message)}</p>`;
    }
  }

  // --- Eventos de UI ---
  function setVista(v) {
    estado.vista = v;
    localStorage.setItem('tarefas-vista', v);
    $('v-kanban').setAttribute('aria-pressed', String(v === 'kanban'));
    $('v-lista').setAttribute('aria-pressed', String(v === 'lista'));
    estado.pagina = 0;
    carregar();
  }
  $('v-kanban').onclick = () => setVista('kanban');
  $('v-lista').onclick = () => setVista('lista');

  if (gestor) {
    $('f-resp').onchange = e => { estado.responsavel = e.target.value; estado.pagina = 0; carregar(); };
    $('f-emp').onchange = e => { estado.empresa = e.target.value; estado.pagina = 0; carregar(); };
    $('nova').onclick = () => abrirFormularioTarefa({
      workspaceId: ws.id, empresas, membros,
      aoSalvar: msg => { aviso(msg); carregar(); }
    });
  }
  $('f-prio').onchange = e => { estado.prioridade = e.target.value; estado.pagina = 0; carregar(); };
  $('f-status').onchange = e => { estado.status = e.target.value; estado.pagina = 0; carregar(); };
  $('f-de').onchange = e => { estado.de = e.target.value; estado.pagina = 0; carregar(); };
  $('f-ate').onchange = e => { estado.ate = e.target.value; estado.pagina = 0; carregar(); };

  carregar();
}
