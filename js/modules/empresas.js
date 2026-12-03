// Lista de empresas: pesquisa, filtros, paginação, cadastro e inativação.
import { iniciarPagina } from './shell.js';
import { listar, definirAtiva } from '../services/empresas.js';
import { abrirFormulario } from './empresa-form.js';
import { cnpj, esc } from '../utils/formatacao.js';
import { REGIMES } from '../utils/rotulos.js';

const ctx = await iniciarPagina('/pages/empresas');
if (ctx) {
  const { main, ws, podeEditar, aviso } = ctx;
  const estado = { busca: '', regime: '', situacao: 'ativas', pagina: 0, tamanho: 25 };
  main.innerHTML = `
    <div class="cabecalho"><div><h1>Empresas</h1><p class="sub" id="resumo"></p></div>
      ${podeEditar ? '<div class="acoes"><a class="btn" href="/pages/importar#empresas">Importar planilha</a><button class="btn btn-primario" id="nova">Nova empresa</button></div>' : ''}</div>
    <div class="barra">
      <input type="search" id="busca" placeholder="Razão social, nome fantasia ou CNPJ" aria-label="Pesquisar">
      <select id="regime" aria-label="Regime tributário"><option value="">Todos os regimes</option>
        ${Object.entries(REGIMES).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select>
      <select id="situacao" aria-label="Situação"><option value="ativas">Ativas</option>
        <option value="inativas">Inativas</option><option value="todas">Todas</option></select>
    </div>
    <div class="rolagem"><table class="tabela"><thead><tr><th>Razão social</th><th>CNPJ</th><th>Regime</th><th>Município</th><th>Situação</th><th></th></tr></thead>
      <tbody id="linhas"></tbody></table></div>
    <div class="paginacao"><button class="btn" id="ant">Anterior</button><span id="pag"></span><button class="btn" id="prox">Próxima</button></div>`;
  const $ = id => document.getElementById(id);

  async function carregar() {
    $('linhas').innerHTML = '<tr><td colspan="6" class="vazio-td">Carregando…</td></tr>';
    try {
      const { itens, total } = await listar(estado);
      const paginas = Math.max(1, Math.ceil(total / estado.tamanho));
      $('resumo').textContent = `${total} ${total === 1 ? 'empresa encontrada' : 'empresas encontradas'}`;
      $('pag').textContent = `Página ${estado.pagina + 1} de ${paginas}`;
      $('ant').disabled = estado.pagina === 0; $('prox').disabled = estado.pagina + 1 >= paginas;
      $('linhas').innerHTML = itens.length ? itens.map(e => `<tr>
        <td><a href="/pages/empresa?id=${e.id}"><strong>${esc(e.razao_social)}</strong></a>${e.nome_fantasia ? `<br><small>${esc(e.nome_fantasia)}</small>` : ''}</td>
        <td>${cnpj(e.cnpj)}</td><td>${REGIMES[e.regime_tributario] || '—'}</td>
        <td>${esc(e.municipio || '—')}${e.estado ? '/' + e.estado : ''}</td>
        <td><span class="badge ${e.ativa ? 'ok' : 'neutro'}">${e.ativa ? 'Ativa' : 'Inativa'}</span></td>
        <td class="acoes-td">${podeEditar ? `<button class="btn" data-alternar="${e.id}" data-ativa="${e.ativa}">${e.ativa ? 'Inativar' : 'Reativar'}</button>` : ''}</td></tr>`).join('')
        : `<tr><td colspan="6" class="vazio-td">${total === 0 && !estado.busca && !estado.regime && estado.situacao === 'ativas'
            ? 'Nenhuma empresa cadastrada. Use “Nova empresa” para começar.' : 'Nenhuma empresa corresponde aos filtros.'}</td></tr>`;
    } catch (err) { console.error(err); $('linhas').innerHTML = `<tr><td colspan="6" class="erro">Não foi possível carregar: ${esc(err.message)}</td></tr>`; }
  }

  let t; // pesquisa com atraso para não consultar a cada tecla
  $('busca').oninput = e => { clearTimeout(t); t = setTimeout(() => { estado.busca = e.target.value; estado.pagina = 0; carregar(); }, 300); };
  $('regime').onchange = e => { estado.regime = e.target.value; estado.pagina = 0; carregar(); };
  $('situacao').onchange = e => { estado.situacao = e.target.value; estado.pagina = 0; carregar(); };
  $('ant').onclick = () => { estado.pagina--; carregar(); };
  $('prox').onclick = () => { estado.pagina++; carregar(); };
  if (podeEditar) $('nova').onclick = () => abrirFormulario({ workspaceId: ws.id, aoSalvar: msg => { aviso(msg); carregar(); } });

  $('linhas').onclick = async ev => {
    const b = ev.target.closest('[data-alternar]'); if (!b) return;
    const ativar = b.dataset.ativa !== 'true';
    if (!confirm(ativar ? 'Reativar esta empresa?' : 'Inativar esta empresa? Os dados e o histórico são mantidos.')) return;
    b.disabled = true;
    try { await definirAtiva(b.dataset.alternar, ativar); aviso(ativar ? 'Empresa reativada.' : 'Empresa inativada.'); carregar(); }
    catch (err) { aviso(err.message, 'erro'); b.disabled = false; }
  };
  carregar();
}
