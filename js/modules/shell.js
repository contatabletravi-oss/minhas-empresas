// Estrutura comum das páginas internas: sessão, ambiente, menu e cabeçalho.
import { exigirSessao, obterWorkspace, sair } from './autenticacao.js';
import { iniciarLayout, aplicarPreferenciasLocais, aviso } from './layout.js';
import { iniciarSino } from './sino.js';
import { iniciarSeletor } from './workspaces.js';

const MENU = [
  ['/', 'Dashboard', '▤'], ['/pages/empresas', 'Empresas', '▣'],
  ['/pages/obrigacoes', 'Obrigações', '☑'], ['/pages/catalogo', 'Catálogo', '☰'], ['/pages/automacao', 'Automação', '⟳'],
  ['/pages/calendario', 'Calendário', '▥'], ['/pages/tarefas', 'Tarefas', '✓'],
  ['/pages/guias', 'Impostos e guias', '▤'], ['/pages/documentos', 'Documentos', '▢'], ['/pages/fator-r', 'Fator R', '％'], ['/pages/relatorios', 'Relatórios', '▧'], ['/pages/importar', 'Importar planilhas', '⇪'], ['/pages/notificacoes', 'Notificações', '🔔'], ['/pages/equipe', 'Equipe', '☻']
];

export async function iniciarPagina(atual) {
  aplicarPreferenciasLocais();
  const user = await exigirSessao();
  if (!user) return null;
  let ws;
  try { ws = await obterWorkspace(); } catch (e) { console.error(e); }
  if (!ws) { location.href = '/'; return null; }
  document.body.innerHTML = `
  <div class="app">
    <aside class="lateral"><div class="marca">▦ <span class="txt">Central Contábil</span></div>
      <nav class="nav" aria-label="Principal">${MENU.map(([href, nome, ic, etapa]) => href
        ? `<a href="${href}" ${href === atual ? 'aria-current="page"' : ''}>${ic} <span class="txt">${nome}</span></a>`
        : `<span class="item" title="Disponível na Etapa ${etapa}">${ic} <span class="txt">${nome}</span><em>Etapa ${etapa}</em></span>`).join('')}
      </nav></aside>
    <header class="topo">
      <button class="btn" id="btn-menu" aria-label="Recolher ou expandir menu">☰</button>
      <strong id="workspace-nome"></strong><span class="espaco"></span><small id="usuario-email"></small>
      <a class="btn" id="sino" href="/pages/notificacoes" aria-label="Notificações">🔔<span id="sino-n" hidden></span></a><button class="btn" id="btn-tema">Tema</button><button class="btn" id="btn-sair">Sair</button>
    </header>
    <main id="conteudo"></main>
  </div><div id="avisos"></div>`;
  document.getElementById('btn-sair').onclick = sair;
  iniciarLayout(user, ws);
  iniciarSino();
  iniciarSeletor(ws);
  // Os botões só aparecem para quem pode usar; o RLS reforça no banco.
  return {
    user, ws, main: document.getElementById('conteudo'), aviso,
    podeEditar: ['administrador', 'contador'].includes(ws.perfil),
    podeObrigacoes: ['administrador', 'contador', 'fiscal'].includes(ws.perfil)
  };
}
