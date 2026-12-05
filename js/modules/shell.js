// Estrutura comum das páginas internas: sessão, ambiente, menu e cabeçalho.
// v2 — menu agrupado, command palette (Ctrl+K), melhor mobile.
import { exigirSessao, obterWorkspace, sair } from './autenticacao.js';
import { iniciarLayout, aplicarPreferenciasLocais, aviso } from './layout.js';
import { iniciarSino } from './sino.js';
import { iniciarSeletor } from './workspaces.js';

const GRUPOS = [
  {
    titulo: null,
    itens: [
      { href: '/', nome: 'Dashboard', ico: '◫' }
    ]
  },
  {
    titulo: 'Operacional',
    itens: [
      { href: '/pages/empresas', nome: 'Empresas', ico: '▣' },
      { href: '/pages/obrigacoes', nome: 'Obrigações', ico: '☑' },
      { href: '/pages/tarefas', nome: 'Tarefas', ico: '✓' },
      { href: '/pages/calendario', nome: 'Calendário', ico: '▦' },
      { href: '/pages/guias', nome: 'Impostos e guias', ico: '₸' },
      { href: '/pages/documentos', nome: 'Documentos', ico: '▢' }
    ]
  },
  {
    titulo: 'Gestão',
    itens: [
      { href: '/pages/catalogo', nome: 'Catálogo', ico: '☰' },
      { href: '/pages/automacao', nome: 'Automação', ico: '⟳' },
      { href: '/pages/fator-r', nome: 'Fator R', ico: '%' },
      { href: '/pages/relatorios', nome: 'Relatórios', ico: '▥' },
      { href: '/pages/importar', nome: 'Importar', ico: '⇪' }
    ]
  },
  {
    titulo: 'Sistema',
    itens: [
      { href: '/pages/notificacoes', nome: 'Notificações', ico: '🔔' },
      { href: '/pages/equipe', nome: 'Equipe', ico: '☺' }
    ]
  }
];

function montarMenu(atual) {
  return GRUPOS.map(g => {
    const grupo = g.titulo ? `<div class="nav-grupo">${g.titulo}</div>` : '';
    const links = g.itens.map(it =>
      `<a href="${it.href}" ${it.href === atual ? 'aria-current="page"' : ''}>
        <span class="ico" aria-hidden="true">${it.ico}</span>
        <span class="txt">${it.nome}</span>
      </a>`
    ).join('');
    return grupo + links;
  }).join('');
}

function todosItensMenu() {
  return GRUPOS.flatMap(g => g.itens);
}

export async function iniciarPagina(atual) {
  aplicarPreferenciasLocais();
  const user = await exigirSessao();
  if (!user) return null;
  let ws;
  try { ws = await obterWorkspace(); } catch (e) { console.error(e); }
  if (!ws) { location.href = '/'; return null; }

  document.body.innerHTML = `
  <div class="app">
    <aside class="lateral">
      <div class="marca">
        <span class="logo-icon" aria-hidden="true">C</span>
        <span class="txt">Central Contábil</span>
      </div>
      <nav class="nav" aria-label="Principal">${montarMenu(atual)}</nav>
    </aside>
    <header class="topo">
      <button class="btn btn-icon" id="btn-menu" aria-label="Menu">☰</button>
      <strong id="workspace-nome"></strong>
      <span class="espaco"></span>
      <button class="btn btn-ghost btn-sm" id="btn-cmd" title="Busca rápida (Ctrl+K)">⌘K</button>
      <small id="usuario-email"></small>
      <a class="btn btn-icon" id="sino" href="/pages/notificacoes" aria-label="Notificações">🔔<span id="sino-n" hidden></span></a>
      <button class="btn btn-icon" id="btn-tema" title="Alternar tema" aria-label="Alternar tema">◐</button>
      <button class="btn btn-sm" id="btn-sair">Sair</button>
    </header>
    <main id="conteudo"></main>
  </div>
  <div id="avisos"></div>`;

  document.getElementById('btn-sair').onclick = sair;
  iniciarLayout(user, ws);
  iniciarSino();
  iniciarSeletor(ws);
  iniciarCommandPalette();
  iniciarMobileMenu();

  return {
    user, ws,
    main: document.getElementById('conteudo'),
    aviso,
    podeEditar: ['administrador', 'contador'].includes(ws.perfil),
    podeObrigacoes: ['administrador', 'contador', 'fiscal'].includes(ws.perfil)
  };
}

function iniciarMobileMenu() {
  const btn = document.getElementById('btn-menu');
  if (!btn) return;

  btn.onclick = () => {
    // Em desktop: recolhe; em mobile: abre drawer
    if (window.matchMedia('(max-width: 860px)').matches) {
      document.body.classList.toggle('menu-aberto');
    } else {
      const v = document.body.classList.toggle('menu-recolhido');
      localStorage.setItem('menu', v ? '1' : '0');
      // persiste via layout se disponível
      try {
        const ev = new CustomEvent('menu-toggle', { detail: { recolhido: v } });
        document.dispatchEvent(ev);
      } catch (_) {}
    }
  };

  // Fecha drawer ao clicar em link (mobile)
  document.querySelectorAll('.nav a').forEach(a => {
    a.addEventListener('click', () => {
      if (window.matchMedia('(max-width: 860px)').matches) {
        document.body.classList.remove('menu-aberto');
      }
    });
  });

  // Fecha ao clicar no overlay
  document.addEventListener('click', (e) => {
    if (document.body.classList.contains('menu-aberto') &&
        !e.target.closest('.lateral') &&
        !e.target.closest('#btn-menu')) {
      document.body.classList.remove('menu-aberto');
    }
  });
}

function iniciarCommandPalette() {
  const itens = todosItensMenu();
  let aberto = false;
  let overlay = null;

  function fechar() {
    if (overlay) {
      overlay.remove();
      overlay = null;
      aberto = false;
    }
  }

  function abrir() {
    if (aberto) return;
    aberto = true;
    overlay = document.createElement('div');
    overlay.className = 'cmd-overlay';
    overlay.innerHTML = `
      <div class="cmd-palette" role="dialog" aria-label="Busca rápida">
        <input type="search" id="cmd-input" placeholder="Ir para... (digite para filtrar)" autocomplete="off" />
        <div class="cmd-lista" id="cmd-lista"></div>
      </div>`;
    document.body.append(overlay);

    const input = overlay.querySelector('#cmd-input');
    const lista = overlay.querySelector('#cmd-lista');
    let selected = 0;
    let filtrados = itens;

    function render() {
      const q = input.value.trim().toLowerCase();
      filtrados = q
        ? itens.filter(it => it.nome.toLowerCase().includes(q))
        : itens;
      selected = 0;
      lista.innerHTML = filtrados.length
        ? filtrados.map((it, i) => `
            <div class="cmd-item" data-href="${it.href}" aria-selected="${i === 0}">
              <span class="ico">${it.ico}</span>
              <span>${it.nome}</span>
            </div>`).join('')
        : `<div class="cmd-item" style="opacity:.6;cursor:default">Nenhum resultado</div>`;
    }

    function ir(href) {
      fechar();
      if (href) location.href = href;
    }

    render();
    input.focus();

    input.oninput = render;
    input.onkeydown = (e) => {
      if (e.key === 'Escape') { fechar(); return; }
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        selected = Math.min(selected + 1, filtrados.length - 1);
        atualizarSelecao();
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        selected = Math.max(selected - 1, 0);
        atualizarSelecao();
      }
      if (e.key === 'Enter' && filtrados[selected]) {
        ir(filtrados[selected].href);
      }
    };

    function atualizarSelecao() {
      lista.querySelectorAll('.cmd-item').forEach((el, i) => {
        el.setAttribute('aria-selected', i === selected ? 'true' : 'false');
      });
    }

    lista.onclick = (e) => {
      const item = e.target.closest('.cmd-item');
      if (item?.dataset.href) ir(item.dataset.href);
    };

    overlay.onclick = (e) => {
      if (e.target === overlay) fechar();
    };
  }

  // Atalho Ctrl+K / Cmd+K
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'k') {
      e.preventDefault();
      if (aberto) fechar();
      else abrir();
    }
    if (e.key === 'Escape' && aberto) fechar();
  });

  const btn = document.getElementById('btn-cmd');
  if (btn) btn.onclick = abrir;
}
