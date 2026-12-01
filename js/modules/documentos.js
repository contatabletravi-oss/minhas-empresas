// Página de documentos: lista, filtros, envio, download por URL assinada e exclusão (administrador).
import { iniciarPagina } from './shell.js';
import { listar, baixar, excluir } from '../services/documentos.js';
import { empresasParaSelecao, membros as listarMembros } from '../services/obrigacoes.js';
import { abrirUpload } from './documento-upload.js';
import { dataBR, esc } from '../utils/formatacao.js';
import { tamanhoLegivel } from '../utils/arquivos.js';
import { TIPOS_DOCUMENTO } from '../utils/rotulos.js';

const ctx = await iniciarPagina('/pages/documentos');
if (ctx) {
  const { main, ws, podeObrigacoes, aviso } = ctx, admin = ws.perfil === 'administrador';
  const $ = id => document.getElementById(id);
  const estado = { empresa: '', tipo: '', competencia: '', busca: '', pagina: 0, tamanho: 25 };
  let empresas = [], membros = [], itens = [];
  try { [empresas, membros] = await Promise.all([empresasParaSelecao(), listarMembros(ws.id)]); }
  catch (err) { console.error(err); aviso('Não foi possível carregar empresas e membros: ' + err.message, 'erro'); }
  const nomeEmp = id => empresas.find(e => e.id === id)?.razao_social || '—';
  const email = id => membros.find(m => m.user_id === id)?.email || '—';

  main.innerHTML = `<div class="cabecalho"><div><h1>Documentos</h1><p class="sub" id="resumo"></p></div>
      ${podeObrigacoes ? '<button class="btn btn-primario" id="enviar">Enviar documento</button>' : ''}</div>
    <div class="filtros">
      <label>Pesquisar<input type="search" id="f-busca" placeholder="Nome do arquivo"></label>
      <label>Empresa<select id="f-empresa"><option value="">Todas</option>${empresas.map(e => `<option value="${e.id}">${esc(e.razao_social)}</option>`).join('')}</select></label>
      <label>Tipo<select id="f-tipo"><option value="">Todos</option>${Object.entries(TIPOS_DOCUMENTO).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></label>
      <label>Competência<input type="month" id="f-comp"></label></div>
    <div class="rolagem"><table class="tabela"><thead><tr><th>Arquivo</th><th>Tipo</th><th>Empresa</th><th>Compet.</th><th>Enviado em</th><th>Enviado por</th><th></th></tr></thead>
      <tbody id="linhas"></tbody></table></div>
    <div class="paginacao"><button class="btn" id="ant">Anterior</button><span id="pag"></span><button class="btn" id="prox">Próxima</button></div>
    <p class="nota">Os arquivos ficam em armazenamento privado. Cada download usa um link temporário (60 segundos).</p>`;

  async function carregar() {
    $('linhas').innerHTML = '<tr><td colspan="7" class="vazio-td">Carregando…</td></tr>';
    try {
      const r = await listar(estado); itens = r.itens;
      const paginas = Math.max(1, Math.ceil(r.total / estado.tamanho));
      $('resumo').textContent = `${r.total} ${r.total === 1 ? 'documento' : 'documentos'}`;
      $('pag').textContent = `Página ${estado.pagina + 1} de ${paginas}`; $('ant').disabled = estado.pagina === 0; $('prox').disabled = estado.pagina + 1 >= paginas;
      $('linhas').innerHTML = itens.length ? itens.map(d => `<tr><td><strong>${esc(d.nome)}</strong><br><small>${d.tamanho_bytes ? tamanhoLegivel(d.tamanho_bytes) : ''}</small></td>
        <td>${esc(TIPOS_DOCUMENTO[d.tipo] || d.tipo)}</td><td>${d.company_id ? `<a href="/pages/empresa?id=${d.company_id}">${esc(nomeEmp(d.company_id))}</a>` : '—'}</td>
        <td>${d.competencia ? dataBR(d.competencia).slice(3) : '—'}</td><td>${new Date(d.created_at).toLocaleDateString('pt-BR')}</td><td>${esc(email(d.enviado_por))}</td>
        <td><div class="acoes-linha"><button class="btn btn-mini" data-acao="baixar" data-id="${d.id}">Baixar</button>
          ${admin ? `<button class="btn btn-mini" data-acao="excluir" data-id="${d.id}">Excluir</button>` : ''}</div></td></tr>`).join('')
        : '<tr><td colspan="7" class="vazio-td">Nenhum documento encontrado.</td></tr>';
    } catch (err) { console.error(err); $('linhas').innerHTML = `<tr><td colspan="7" class="erro">Não foi possível carregar: ${esc(err.message)}</td></tr>`; }
  }
  let t; $('f-busca').oninput = e => { clearTimeout(t); t = setTimeout(() => { estado.busca = e.target.value; estado.pagina = 0; carregar(); }, 300); };
  [['f-empresa', 'empresa'], ['f-tipo', 'tipo'], ['f-comp', 'competencia']].forEach(([id, k]) => { $(id).onchange = e => { estado[k] = e.target.value; estado.pagina = 0; carregar(); }; });
  $('ant').onclick = () => { estado.pagina--; carregar(); }; $('prox').onclick = () => { estado.pagina++; carregar(); };
  if (podeObrigacoes) $('enviar').onclick = () => abrirUpload({ workspaceId: ws.id, empresas, aoSalvar: m => { aviso(m); carregar(); } });
  $('linhas').onclick = async ev => {
    const b = ev.target.closest('[data-acao]'); if (!b) return;
    const d = itens.find(x => x.id === b.dataset.id); if (!d) return; b.disabled = true;
    try {
      if (b.dataset.acao === 'baixar') await baixar(d);
      else if (confirm(`Excluir “${d.nome}”? O arquivo será apagado definitivamente.`)) { await excluir(d); aviso('Documento excluído.'); carregar(); }
    } catch (err) { console.error(err); aviso(err.message, 'erro'); }
    b.disabled = false;
  };
  carregar();
}
