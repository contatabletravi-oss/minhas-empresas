// Importação em lote por planilha: empresas, obrigações, tarefas e movimentos do Fator R.
import { iniciarPagina } from './shell.js';
import { ESQUEMAS, MAX_LINHAS, extrairLinhas, lerCSV, decodificarCSV, valorCelula, consolidar, lerCnpj,
  validarEmpresa, validarObrigacao, validarTarefa, validarFatorR } from '../utils/importacao.js';
import { paraCSV } from '../utils/exportar.js';
import * as svc from '../services/importacao.js';
import { cnpj as fmtCnpj, dataBR, moeda, esc } from '../utils/formatacao.js';

const MODELOS = {
  empresas: { arquivo: 'modelo-empresas.xlsx', descricao: 'Cadastra várias empresas de uma vez. CNPJ já cadastrado é ignorado, sem sobrescrever nada.', perfis: 'administrador ou contador' },
  obrigacoes: { arquivo: 'modelo-obrigacoes.xlsx', descricao: 'Cadastra várias obrigações. A empresa é identificada pelo CNPJ e o tipo, pelo nome exato do Catálogo. Obrigação repetida (empresa + tipo + competência) é ignorada.', perfis: 'administrador, contador ou fiscal' },
  tarefas: { arquivo: 'modelo-tarefas.xlsx', descricao: 'Cadastra várias tarefas, com empresa, responsável (e-mail) e obrigação vinculada opcionais.', perfis: 'administrador, contador ou fiscal' },
  fatorr: { arquivo: 'modelo-fator-r.xlsx', descricao: 'Lança a receita e a folha de cada mês de cada empresa. Meses que já existem são atualizados com os valores da planilha.', perfis: 'administrador, contador ou fiscal' }
};

const carregarExcelJS = () => new Promise((ok, falha) => {
  if (window.ExcelJS) return ok();
  const s = document.createElement('script'); s.src = 'https://cdnjs.cloudflare.com/ajax/libs/exceljs/4.4.0/exceljs.min.js'; s.onload = ok;
  s.onerror = () => falha(new Error('Não foi possível carregar o leitor de planilhas. Verifique a conexão ou salve a planilha como CSV.')); document.head.append(s);
});

async function lerArquivo(file) {
  const ext = file.name.split('.').pop().toLowerCase();
  if (ext === 'xls') throw new Error('Arquivos .xls não são aceitos. Salve a planilha como .xlsx (ou CSV) e tente de novo.');
  if (!['xlsx', 'csv'].includes(ext)) throw new Error('Envie um arquivo .xlsx ou .csv.');
  if (file.size > 5 * 1024 * 1024) throw new Error('O arquivo passa de 5 MB.');
  const buf = await file.arrayBuffer();
  if (ext === 'csv') return lerCSV(decodificarCSV(new Uint8Array(buf)));
  await carregarExcelJS();
  const wb = new window.ExcelJS.Workbook();
  try { await wb.xlsx.load(buf); } catch { throw new Error('Não consegui abrir a planilha. Confirme que é um .xlsx válido.'); }
  const ws = wb.worksheets[0]; if (!ws) throw new Error('A planilha não tem nenhuma aba.');
  const nCol = ws.columnCount, linhas = [];
  for (let r = 1; r <= ws.rowCount; r++) { const row = ws.getRow(r), l = []; for (let c = 1; c <= nCol; c++) l.push(valorCelula(row.getCell(c).value)); linhas.push(l); }
  return linhas;
}

const ctx = await iniciarPagina('/pages/importar');
if (ctx) {
  const { main, ws, podeEditar, podeObrigacoes, aviso } = ctx;
  const $ = id => document.getElementById(id);
  const pode = { empresas: podeEditar, obrigacoes: podeObrigacoes, tarefas: podeObrigacoes, fatorr: podeObrigacoes };
  let tipo = MODELOS[location.hash.slice(1)] ? location.hash.slice(1) : 'empresas', resultados = [], falhasGravacao = [];

  main.innerHTML = `<div class="cabecalho"><div><h1>Importar planilhas</h1><p class="sub">Cadastre vários registros de uma vez, a partir de uma planilha preenchida.</p></div></div>
    <div class="abas" role="tablist">${Object.keys(MODELOS).map(k => `<button class="aba" role="tab" data-aba="${k}">${ESQUEMAS[k].nome}</button>`).join('')}</div><div id="painel"></div>`;

  function desenharAba() {
    const m = MODELOS[tipo];
    document.querySelectorAll('.aba').forEach(b => b.setAttribute('aria-selected', String(b.dataset.aba === tipo)));
    resultados = []; falhasGravacao = [];
    $('painel').innerHTML = pode[tipo] ? `
      <section class="cartao"><h2>1. Baixe a planilha-modelo</h2><p class="nota" style="margin-bottom:.6rem">${esc(m.descricao)}</p>
        <a class="btn" href="/assets/modelos/${m.arquivo}" download>Baixar modelo (.xlsx)</a>
        <p class="nota" style="margin-top:.6rem">Não altere os títulos das colunas. A linha cinza de exemplo é ignorada. Limite de ${MAX_LINHAS.toLocaleString('pt-BR')} linhas por arquivo.</p></section>
      <section class="cartao"><h2>2. Envie a planilha preenchida</h2>
        <div class="geracao"><label>Arquivo (.xlsx ou .csv)<input type="file" id="arq" accept=".xlsx,.csv"></label><button class="btn btn-primario" id="conferir">Conferir planilha</button></div>
        <p class="erro" id="erro" role="alert"></p></section>
      <section id="previa"></section>` : `<p class="vazio">Seu perfil não pode importar ${esc(ESQUEMAS[tipo].nome.toLowerCase())}. É necessário ser ${m.perfis}.</p>`;
    if (pode[tipo]) $('conferir').onclick = conferir;
  }
  document.querySelectorAll('.aba').forEach(b => { b.onclick = () => { tipo = b.dataset.aba; location.hash = tipo; desenharAba(); }; });

  // Carrega os cadastros necessários e valida todas as linhas.
  async function validar(linhas) {
    if (tipo === 'empresas') {
      const existentes = await svc.empresasPorCnpj();
      return consolidar(linhas.map(l => ({ n: l.n, ...validarEmpresa(l.v) })), { chave: r => r.dados.cnpj, existentes: new Set(existentes.keys()), mensagemExistente: 'CNPJ já cadastrado (ignorada)' });
    }
    const [empresas, tipos, membros] = await Promise.all([svc.empresasPorCnpj(), svc.tiposPorNome(), svc.membrosPorEmail(ws.id)]);
    const cnpjsArquivo = linhas.map(l => { try { return lerCnpj(l.v.cnpj); } catch { return null; } }).filter(Boolean);
    const ids = cnpjsArquivo.map(c => empresas.get(c)?.id).filter(Boolean);
    const precisaObrig = tipo === 'obrigacoes' || (tipo === 'tarefas' && linhas.some(l => l.v.obrigacao_tipo));
    const obrigacoes = precisaObrig ? await svc.obrigacoesExistentes(ids) : new Map();
    const c = { empresas, tipos, membros, obrigacoes };
    if (tipo === 'obrigacoes') return consolidar(linhas.map(l => ({ n: l.n, ...validarObrigacao(l.v, c) })), { existentes: obrigacoes, mensagemExistente: 'Obrigação já cadastrada (ignorada)' });
    if (tipo === 'tarefas') return consolidar(linhas.map(l => ({ n: l.n, ...validarTarefa(l.v, c) })), { chave: () => null });
    return consolidar(linhas.map(l => ({ n: l.n, ...validarFatorR(l.v, c) })), { ignorarExistentes: false });
  }

  const resumoLinha = r => {
    const d = r.dados || {};
    if (tipo === 'empresas') return `${esc(d.razao_social || '—')}<br><small>${d.cnpj ? fmtCnpj(d.cnpj) : '—'}</small>`;
    if (tipo === 'obrigacoes') return `${d.titulo ? esc(d.titulo) : 'Obrigação'}<br><small>${d.competencia ? dataBR(d.competencia).slice(3) : 's/ competência'} · venc. ${d.data_vencimento ? dataBR(d.data_vencimento) : '—'}</small>`;
    if (tipo === 'tarefas') return `${esc(d.titulo || '—')}<br><small>${d.prazo ? 'prazo ' + dataBR(d.prazo) : 'sem prazo'}</small>`;
    return `${d.competencia ? dataBR(d.competencia).slice(3) : '—'}<br><small>receita ${d.receita_bruta != null ? moeda(d.receita_bruta) : '—'}</small>`;
  };

  async function conferir(e) {
    const arq = $('arq').files[0]; $('erro').textContent = ''; $('previa').innerHTML = '';
    if (!arq) { $('erro').textContent = 'Selecione o arquivo.'; return; }
    e.target.disabled = true; e.target.textContent = 'Conferindo…';
    try {
      const matriz = await lerArquivo(arq), ex = extrairLinhas(matriz, ESQUEMAS[tipo]);
      if (ex.erro) throw new Error(ex.erro);
      if (!ex.linhas.length) throw new Error('A planilha não tem nenhuma linha preenchida.');
      if (ex.linhas.length > MAX_LINHAS) throw new Error(`A planilha tem ${ex.linhas.length} linhas; o limite é ${MAX_LINHAS}. Divida em arquivos menores.`);
      resultados = await validar(ex.linhas);
      desenharPrevia(ex.desconhecidas);
    } catch (err) { console.error(err); $('erro').textContent = err.message; }
    e.target.disabled = false; e.target.textContent = 'Conferir planilha';
  }

  function desenharPrevia(desconhecidas = []) {
    const ok = resultados.filter(r => r.status === 'ok').length, ign = resultados.filter(r => r.status === 'ignorada').length, err = resultados.filter(r => r.status === 'erro').length;
    $('previa').innerHTML = `<section class="cartao"><h2>3. Confira e importe</h2>
      <p><strong>${resultados.length}</strong> linha(s) lida(s): <span class="badge ok">${ok} válida(s)</span> <span class="badge neutro">${ign} ignorada(s)</span> <span class="badge ${err ? 'critico' : 'neutro'}">${err} com erro</span></p>
      ${desconhecidas.length ? `<p class="nota">Colunas não reconhecidas (ignoradas): ${desconhecidas.map(esc).join(', ')}</p>` : ''}
      <div class="barra"><select id="filtro" aria-label="Filtrar"><option value="todas">Mostrar todas</option><option value="problemas">Só ignoradas e com erro</option></select>
        <span style="flex:1"></span><button class="btn" id="baixar-erros" ${err + ign ? '' : 'disabled'}>Baixar lista de problemas (CSV)</button>
        <button class="btn btn-primario" id="importar" ${ok ? '' : 'disabled'}>Importar ${ok} linha(s)</button></div>
      <div class="rolagem"><table class="tabela"><thead><tr><th>Linha</th><th>Registro</th><th>Situação</th><th>Detalhe</th></tr></thead><tbody id="corpo"></tbody></table></div>
      <p class="nota" id="limite"></p><div id="resultado"></div></section>`;
    const pintar = () => {
      const so = $('filtro').value === 'problemas', l = resultados.filter(r => !so || r.status !== 'ok'), mostrar = l.slice(0, 300);
      $('corpo').innerHTML = mostrar.map(r => `<tr><td>${r.n}</td><td>${resumoLinha(r)}</td>
        <td><span class="badge ${r.status === 'ok' ? 'ok' : r.status === 'erro' ? 'critico' : 'neutro'}">${r.status === 'ok' ? 'Válida' : r.status === 'erro' ? 'Erro' : 'Ignorada'}</span></td>
        <td>${r.mensagens.map(esc).join('<br>') || '—'}</td></tr>`).join('') || '<tr><td colspan="4" class="vazio-td">Nada para mostrar.</td></tr>';
      $('limite').textContent = l.length > 300 ? `Mostrando as primeiras 300 de ${l.length} linhas.` : '';
    };
    $('filtro').onchange = pintar; pintar();
    $('baixar-erros').onclick = () => baixarProblemas();
    $('importar').onclick = importar;
  }

  function baixarProblemas(extra = []) {
    const linhas = [...resultados.filter(r => r.status !== 'ok').map(r => [r.n, r.status === 'erro' ? 'Erro' : 'Ignorada', r.mensagens.join(' | ')]), ...extra];
    const blob = new Blob([paraCSV(['Linha', 'Situação', 'Detalhe'], linhas)], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `problemas-importacao-${tipo}.csv`; document.body.append(a); a.click(); a.remove();
  }

  async function importar(e) {
    const validas = resultados.filter(r => r.status === 'ok');
    if (!validas.length || !confirm(`Importar ${validas.length} linha(s) de ${ESQUEMAS[tipo].nome.toLowerCase()}? Esta ação cria registros no sistema.`)) return;
    e.target.disabled = true; $('filtro').disabled = true; $('resultado').innerHTML = '<p class="vazio" id="prog">Importando…</p>';
    const tabela = { empresas: 'companies', obrigacoes: 'obligations', tarefas: 'tasks', fatorr: 'fator_r_movimentos' }[tipo];
    try {
      const r = await svc.gravar(tabela, validas.map(v => v.dados), ws.id, {
        upsertEm: tipo === 'fatorr' ? 'workspace_id,company_id,competencia' : null,
        aoProgresso: (feito, total) => { $('prog').textContent = `Importando… ${feito} de ${total}`; }
      });
      falhasGravacao = r.falhas.map(f => [validas[f.indice].n, 'Falha ao gravar', f.mensagem]);
      $('resultado').innerHTML = `<p><span class="badge ok">${r.gravadas} importada(s)</span> <span class="badge ${r.falhas.length ? 'critico' : 'neutro'}">${r.falhas.length} falha(s)</span></p>
        ${r.falhas.length ? `<ul class="diff">${falhasGravacao.slice(0, 50).map(f => `<li>Linha ${f[0]}: ${esc(f[2])}</li>`).join('')}</ul><button class="btn" id="baixar-falhas">Baixar lista de problemas (CSV)</button>` : ''}
        <p class="nota">Para importar outro arquivo, escolha a planilha novamente.</p>`;
      if (r.falhas.length) $('baixar-falhas').onclick = () => baixarProblemas(falhasGravacao);
      aviso(`${r.gravadas} registro(s) importado(s).`, r.falhas.length ? 'erro' : 'ok');
      resultados = [];
    } catch (err) { console.error(err); $('resultado').innerHTML = `<p class="erro">${esc(err.message)}</p>`; aviso(err.message, 'erro'); e.target.disabled = false; }
  }
  desenharAba();
}
