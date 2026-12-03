// Leitura e validação de planilhas de importação (empresas, obrigações, tarefas e Fator R).
// Tudo aqui é lógica pura (sem acesso ao banco), validada por testes.
import { cnpjValido, soDigitos } from './validacao.js';
import { lerMoeda } from './moeda.js';
import { REGIMES, STATUS_EDITAVEIS, PRIORIDADES, STATUS_TAREFA, DEPARTAMENTOS, UFS } from './rotulos.js';

export const MAX_LINHAS = 2000;
export const norm = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\*/g, ' ').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

// ---------------- Esquemas (rótulos idênticos aos das planilhas-modelo) ----------------
const col = (chave, rotulo, obrigatoria = false, apelidos = []) => ({ chave, rotulo, obrigatoria, apelidos });
export const ESQUEMAS = {
  empresas: { nome: 'Empresas', colunas: [
    col('razao_social', 'Razão social *', true), col('nome_fantasia', 'Nome fantasia'), col('cnpj', 'CNPJ *', true),
    col('inscricao_estadual', 'Inscrição estadual'), col('inscricao_municipal', 'Inscrição municipal'), col('logradouro', 'Logradouro'),
    col('numero', 'Número'), col('complemento', 'Complemento'), col('bairro', 'Bairro'), col('municipio', 'Município'), col('estado', 'UF', false, ['estado']),
    col('cep', 'CEP'), col('telefone', 'Telefone'), col('email', 'E-mail'), col('regime', 'Regime tributário', false, ['regime']),
    col('cnae_principal', 'CNAE principal'), col('cnaes_secundarios', 'CNAEs secundários'), col('atividade_economica', 'Atividade econômica'),
    col('data_inicio', 'Início das atividades'), col('situacao_cadastral', 'Situação cadastral'), col('particularidades', 'Particularidades tributárias'),
    col('possui_funcionarios', 'Possui funcionários'), col('possui_inscricao_estadual', 'Possui inscrição estadual'), col('contribuinte_icms', 'Contribuinte do ICMS'),
    col('operacoes_interestaduais', 'Operações interestaduais'), col('possui_retencoes', 'Retenções tributárias'), col('fator_r', 'Acompanhar Fator R'),
    col('observacoes', 'Observações')] },
  obrigacoes: { nome: 'Obrigações', colunas: [
    col('cnpj', 'CNPJ da empresa *', true, ['cnpj']), col('tipo', 'Tipo de obrigação', false, ['tipo']), col('titulo', 'Título (se não houver tipo)', false, ['titulo']),
    col('competencia', 'Competência (MM/AAAA)', false, ['competencia']), col('vencimento', 'Vencimento *', true, ['vencimento', 'data de vencimento']),
    col('status', 'Situação', false, ['status']), col('responsavel', 'E-mail do responsável', false, ['responsavel', 'email do responsavel']),
    col('departamento', 'Departamento'), col('data_transmissao', 'Data de transmissão'), col('recibo', 'Número do recibo', false, ['recibo']),
    col('data_conclusao', 'Data de conclusão'), col('observacoes', 'Observações')] },
  tarefas: { nome: 'Tarefas', colunas: [
    col('titulo', 'Título *', true), col('descricao', 'Descrição'), col('cnpj', 'CNPJ da empresa', false, ['cnpj']),
    col('responsavel', 'E-mail do responsável', false, ['responsavel']), col('prioridade', 'Prioridade'), col('prazo', 'Prazo'),
    col('status', 'Situação', false, ['status']), col('obrigacao_tipo', 'Obrigação vinculada (tipo)', false, ['obrigacao vinculada']),
    col('obrigacao_competencia', 'Competência da obrigação (MM/AAAA)', false, ['competencia da obrigacao'])] },
  fatorr: { nome: 'Fator R', colunas: [
    col('cnpj', 'CNPJ da empresa *', true, ['cnpj']), col('competencia', 'Competência (MM/AAAA) *', true, ['competencia']),
    col('receita', 'Receita bruta do mês *', true, ['receita bruta', 'receita']), col('salarios', 'Salários e 13º', false, ['salarios']),
    col('pro_labore', 'Pró-labore'), col('autonomos', 'Autônomos (pessoa física)', false, ['autonomos']),
    col('encargos', 'Encargos (FGTS e INSS patronal)', false, ['encargos']), col('observacoes', 'Observações')] }
};

// ---------------- CSV ----------------
export function lerCSV(texto) {
  const t = texto.replace(/^\ufeff/, '');
  const primeira = t.split(/\r?\n/)[0] || '';
  const sep = [';', ',', '\t'].map(s => [s, (primeira.match(new RegExp(s === '\t' ? '\t' : '\\' + s, 'g')) || []).length]).sort((a, b) => b[1] - a[1])[0][0];
  const linhas = []; let linha = [], campo = '', aspas = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (aspas) {
      if (c === '"') { if (t[i + 1] === '"') { campo += '"'; i++; } else aspas = false; } else campo += c;
    } else if (c === '"') aspas = true;
    else if (c === sep) { linha.push(campo); campo = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && t[i + 1] === '\n') i++; linha.push(campo); linhas.push(linha); linha = []; campo = ''; }
    else campo += c;
  }
  if (campo !== '' || linha.length) { linha.push(campo); linhas.push(linha); }
  return linhas;
}
// Decodifica bytes de CSV: UTF-8 e, se não for válido, Windows-1252 (padrão do Excel em português).
export function decodificarCSV(bytes) {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { return new TextDecoder('windows-1252').decode(bytes); }
}

// ---------------- Células ----------------
// Converte o valor de uma célula do ExcelJS em número, texto ou data ISO (AAAA-MM-DD).
export function valorCelula(v) {
  if (v === null || v === undefined) return '';
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === 'object') {
    if (Array.isArray(v.richText)) return v.richText.map(p => p.text).join('');
    if ('result' in v) return valorCelula(v.result);
    if ('text' in v) return valorCelula(v.text);
    return '';
  }
  return v;
}
const vazio = v => v === '' || v === null || v === undefined || (typeof v === 'string' && !v.trim());
export const texto = v => vazio(v) ? null : String(v).trim();

function montarData(a, m, d) {
  const dt = new Date(Date.UTC(a, m - 1, d));
  if (a < 1900 || a > 2100 || dt.getUTCFullYear() !== a || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) throw new Error('Data inexistente');
  return dt.toISOString().slice(0, 10);
}
export function lerData(v) {
  if (vazio(v)) return null;
  if (typeof v === 'number') {                                   // número de série do Excel
    if (v < 1 || v > 80000) throw new Error(`Data inválida “${v}”`);
    return new Date(Date.UTC(1899, 11, 30) + Math.floor(v) * 86400000).toISOString().slice(0, 10);
  }
  const s = String(v).trim();
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  try {
    if (m) return montarData(+m[1], +m[2], +m[3]);
    m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/);
    if (m) return montarData(+m[3] < 100 ? 2000 + +m[3] : +m[3], +m[2], +m[1]);
  } catch (e) { throw new Error(`${e.message} “${s}” (use DD/MM/AAAA)`); }
  throw new Error(`Data inválida “${s}” (use DD/MM/AAAA)`);
}
// Competência: devolve AAAA-MM-01. Aceita MM/AAAA, AAAA-MM, data completa ou número de série.
export function lerCompetencia(v) {
  if (vazio(v)) return null;
  if (typeof v !== 'number') {
    const s = String(v).trim();
    let m = s.match(/^(\d{1,2})[/.-](\d{4})$/);
    if (m) { if (+m[1] < 1 || +m[1] > 12) throw new Error(`Competência inválida “${s}” (mês de 1 a 12)`); return `${m[2]}-${String(m[1]).padStart(2, '0')}-01`; }
    m = s.match(/^(\d{4})[-/](\d{1,2})$/);
    if (m) { if (+m[2] < 1 || +m[2] > 12) throw new Error(`Competência inválida “${s}” (mês de 1 a 12)`); return `${m[1]}-${String(m[2]).padStart(2, '0')}-01`; }
  }
  try { return lerData(v).slice(0, 8) + '01'; } catch { throw new Error(`Competência inválida “${v}” (use MM/AAAA)`); }
}
export function lerSimNao(v, campo) {
  if (vazio(v)) return null;
  const s = norm(v);
  if (['sim', 's', 'yes', 'y', 'true', 'verdadeiro', '1', 'x'].includes(s)) return true;
  if (['nao', 'n', 'no', 'false', 'falso', '0'].includes(s)) return false;
  throw new Error(`${campo}: use Sim ou Não (recebido “${v}”)`);
}
export function lerCnpj(v) {
  if (vazio(v)) return null;
  let d = typeof v === 'number' ? String(Math.round(v)).padStart(14, '0') : soDigitos(String(v));
  if (d.length < 14 && d.length >= 12 && typeof v !== 'number') d = d.padStart(14, '0');
  if (!cnpjValido(d)) throw new Error(`CNPJ inválido “${v}”`);
  return d;
}
export function lerCep(v) {
  if (vazio(v)) return null;
  const d = typeof v === 'number' ? String(Math.round(v)).padStart(8, '0') : soDigitos(String(v));
  if (d.length !== 8) throw new Error(`CEP deve ter 8 dígitos (“${v}”)`);
  return d;
}
export function lerEmail(v, campo = 'E-mail') {
  if (vazio(v)) return null;
  const s = String(v).trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s)) throw new Error(`${campo} inválido “${v}”`);
  return s;
}
export function lerValor(v, campo) {
  if (vazio(v)) return null;
  if (typeof v === 'number') { if (v < 0) throw new Error(`${campo}: valor não pode ser negativo`); return Math.round(v * 100) / 100; }
  try { return lerMoeda(v); } catch { throw new Error(`${campo}: valor inválido “${v}” (use 1.234,56)`); }
}
const mapa = (dicionario, campo) => {
  const m = new Map(); Object.entries(dicionario).forEach(([k, rot]) => { m.set(norm(k), k); m.set(norm(rot), k); });
  return v => { if (vazio(v)) return null; const k = m.get(norm(v)); if (!k) throw new Error(`${campo}: valor “${v}” não reconhecido`); return k; };
};
const lerRegime = mapa(REGIMES, 'Regime'), lerStatusOb = mapa(STATUS_EDITAVEIS, 'Situação'), lerPrioridade = mapa(PRIORIDADES, 'Prioridade'),
  lerStatusTarefa = mapa(STATUS_TAREFA, 'Situação'), lerDepartamento = mapa(DEPARTAMENTOS, 'Departamento');
export const chaveObrigacao = (empresaId, tipoId, competencia) => `${empresaId}:${tipoId}:${competencia}`;

// ---------------- Localização do cabeçalho e das linhas ----------------
// matriz: array de linhas (cada uma, array de valores). Procura, nas primeiras linhas, a que mais casa com o esquema.
export function extrairLinhas(matriz, esquema) {
  const mapaCab = new Map();
  esquema.colunas.forEach(c => { [c.rotulo, ...c.apelidos].forEach(r => mapaCab.set(norm(r), c.chave)); });
  let melhor = { idx: -1, acertos: 0 };
  matriz.slice(0, 15).forEach((linha, i) => {
    const acertos = new Set(linha.map(h => mapaCab.get(norm(h))).filter(Boolean)).size;
    if (acertos > melhor.acertos) melhor = { idx: i, acertos };
  });
  if (melhor.idx < 0) return { erro: 'Não encontrei a linha de títulos. Use a planilha-modelo e não altere os títulos das colunas.' };
  const cab = matriz[melhor.idx].map(h => mapaCab.get(norm(h)) || null);
  const presentes = new Set(cab.filter(Boolean));
  const faltando = esquema.colunas.filter(c => c.obrigatoria && !presentes.has(c.chave)).map(c => c.rotulo.replace(' *', ''));
  if (faltando.length) return { erro: `Faltam colunas obrigatórias: ${faltando.join(', ')}. Use a planilha-modelo.` };
  const desconhecidas = matriz[melhor.idx].filter((h, i) => !cab[i] && !vazio(h)).map(String);
  const linhas = [];
  for (let i = melhor.idx + 1; i < matriz.length; i++) {
    const celulas = matriz[i];
    if (celulas.every(vazio)) continue;
    if (celulas.some(c => typeof c === 'string' && /^\s*exemplo\b/i.test(c))) continue;   // linha de exemplo do modelo
    const v = {}; cab.forEach((k, j) => { if (k) v[k] = celulas[j] ?? ''; });
    linhas.push({ n: i + 1, v });
  }
  return { linhas, desconhecidas };
}

// ---------------- Validadores por linha ----------------
function acumular(fn, erros) { try { return fn(); } catch (e) { erros.push(e.message); return undefined; } }

export function validarEmpresa(v) {
  const erros = [];
  const razao = texto(v.razao_social); if (!razao) erros.push('Razão social é obrigatória');
  const cnpj = acumular(() => lerCnpj(v.cnpj), erros); if (cnpj === null) erros.push('CNPJ é obrigatório');
  const estado = texto(v.estado)?.toUpperCase();
  if (estado && !UFS.includes(estado)) erros.push(`UF inválida “${v.estado}”`);
  const dados = {
    razao_social: razao, nome_fantasia: texto(v.nome_fantasia), cnpj, inscricao_estadual: texto(v.inscricao_estadual), inscricao_municipal: texto(v.inscricao_municipal),
    endereco: Object.fromEntries(['logradouro', 'numero', 'complemento', 'bairro'].map(k => [k, texto(v[k])]).filter(([, x]) => x)),
    municipio: texto(v.municipio), estado: estado || null, cep: acumular(() => lerCep(v.cep), erros) ?? null, telefone: texto(v.telefone),
    email: acumular(() => lerEmail(v.email), erros) ?? null, regime_tributario: acumular(() => lerRegime(v.regime), erros) ?? null,
    cnae_principal: texto(v.cnae_principal), cnaes_secundarios: (texto(v.cnaes_secundarios) || '').split(/[,;\n]/).map(s => s.trim()).filter(Boolean),
    atividade_economica: texto(v.atividade_economica), data_inicio_atividades: acumular(() => lerData(v.data_inicio), erros) ?? null,
    situacao_cadastral: texto(v.situacao_cadastral), particularidades_tributarias: texto(v.particularidades), observacoes: texto(v.observacoes),
    possui_funcionarios: acumular(() => lerSimNao(v.possui_funcionarios, 'Possui funcionários'), erros) ?? null,
    possui_inscricao_estadual: acumular(() => lerSimNao(v.possui_inscricao_estadual, 'Possui inscrição estadual'), erros) ?? null,
    contribuinte_icms: acumular(() => lerSimNao(v.contribuinte_icms, 'Contribuinte do ICMS'), erros) ?? null,
    operacoes_interestaduais: acumular(() => lerSimNao(v.operacoes_interestaduais, 'Operações interestaduais'), erros) ?? null,
    possui_retencoes: acumular(() => lerSimNao(v.possui_retencoes, 'Retenções tributárias'), erros) ?? null,
    fator_r: acumular(() => lerSimNao(v.fator_r, 'Acompanhar Fator R'), erros) === true
  };
  return { dados, erros };
}

// ctx: { empresas: Map(cnpj -> {id, ativa}), tipos: Map(norm(nome) -> {id, ativo, departamento}), membros: Map(email -> userId), obrigacoes: Map(chave -> id) }
export function validarObrigacao(v, ctx) {
  const erros = [], cnpj = acumular(() => lerCnpj(v.cnpj), erros);
  if (cnpj === null) erros.push('CNPJ é obrigatório');
  const empresa = cnpj ? ctx.empresas.get(cnpj) : null;
  if (cnpj && !empresa) erros.push(`Empresa não cadastrada (CNPJ ${cnpj})`);
  if (empresa && !empresa.ativa) erros.push('Empresa inativa');
  let tipo = null; const nomeTipo = texto(v.tipo), titulo = texto(v.titulo);
  if (nomeTipo) { tipo = ctx.tipos.get(norm(nomeTipo)); if (!tipo) erros.push(`Tipo “${nomeTipo}” não existe no catálogo`); else if (!tipo.ativo) erros.push(`Tipo “${nomeTipo}” está inativo`); }
  else if (!titulo) erros.push('Informe o tipo de obrigação ou um título');
  const competencia = acumular(() => lerCompetencia(v.competencia), erros) ?? null;
  const vencimento = acumular(() => lerData(v.vencimento), erros); if (vencimento === null) erros.push('Vencimento é obrigatório');
  const pediuAtrasada = !vazio(v.status) && norm(v.status) === 'atrasada';
  if (pediuAtrasada) erros.push('“Atrasada” é calculada pelo sistema; use Pendente ou outra situação');
  const status = (!pediuAtrasada && acumular(() => lerStatusOb(v.status), erros)) || 'pendente';
  const departamento = acumular(() => lerDepartamento(v.departamento), erros) || tipo?.departamento || 'fiscal';
  const email = acumular(() => lerEmail(v.responsavel, 'E-mail do responsável'), erros);
  let responsavel = null; if (email) { responsavel = ctx.membros.get(email); if (!responsavel) erros.push(`Responsável “${email}” não é membro da equipe`); }
  const dados = {
    company_id: empresa?.id, obligation_type_id: tipo?.id || null, titulo, departamento, competencia, data_vencimento: vencimento, status,
    responsavel_id: responsavel, data_transmissao: acumular(() => lerData(v.data_transmissao), erros) ?? null, numero_recibo: texto(v.recibo),
    data_conclusao: acumular(() => lerData(v.data_conclusao), erros) ?? null, observacoes: texto(v.observacoes)
  };
  dados.chave_evento = empresa && tipo && competencia ? chaveObrigacao(empresa.id, tipo.id, competencia) : null;
  return { dados, erros, chave: dados.chave_evento };
}

export function validarTarefa(v, ctx) {
  const erros = [], titulo = texto(v.titulo); if (!titulo) erros.push('Título é obrigatório');
  const cnpj = acumular(() => lerCnpj(v.cnpj), erros); let empresa = null;
  if (cnpj) { empresa = ctx.empresas.get(cnpj); if (!empresa) erros.push(`Empresa não cadastrada (CNPJ ${cnpj})`); }
  const email = acumular(() => lerEmail(v.responsavel, 'E-mail do responsável'), erros); let responsavel = null;
  if (email) { responsavel = ctx.membros.get(email); if (!responsavel) erros.push(`Responsável “${email}” não é membro da equipe`); }
  const status = acumular(() => lerStatusTarefa(v.status), erros) || 'pendente';
  let obligation_id = null; const nomeTipo = texto(v.obrigacao_tipo);
  if (nomeTipo) {
    const tipo = ctx.tipos.get(norm(nomeTipo)), comp = acumular(() => lerCompetencia(v.obrigacao_competencia), erros);
    if (!tipo) erros.push(`Tipo “${nomeTipo}” não existe no catálogo`);
    else if (!empresa || !comp) erros.push('Para vincular a obrigação, informe o CNPJ e a competência da obrigação');
    else { obligation_id = ctx.obrigacoes.get(chaveObrigacao(empresa.id, tipo.id, comp)) || null; if (!obligation_id) erros.push('Obrigação vinculada não encontrada para esta empresa, tipo e competência'); }
  }
  const dados = {
    titulo, descricao: texto(v.descricao), company_id: empresa?.id || null, responsavel_id: responsavel, obligation_id,
    prioridade: acumular(() => lerPrioridade(v.prioridade), erros) || 'media', prazo: acumular(() => lerData(v.prazo), erros) ?? null, status
  };
  if (status === 'concluida') dados.data_conclusao = new Date().toISOString().slice(0, 10);
  return { dados, erros };
}

export function validarFatorR(v, ctx) {
  const erros = [], cnpj = acumular(() => lerCnpj(v.cnpj), erros); if (cnpj === null) erros.push('CNPJ é obrigatório');
  const empresa = cnpj ? ctx.empresas.get(cnpj) : null; if (cnpj && !empresa) erros.push(`Empresa não cadastrada (CNPJ ${cnpj})`);
  const competencia = acumular(() => lerCompetencia(v.competencia), erros); if (competencia === null) erros.push('Competência é obrigatória');
  const receita = acumular(() => lerValor(v.receita, 'Receita bruta'), erros); if (receita === null) erros.push('Receita bruta é obrigatória (use 0 se não houve)');
  const parte = (k, nome) => acumular(() => lerValor(v[k], nome), erros) ?? 0;
  const dados = { company_id: empresa?.id, competencia, receita_bruta: receita, salarios: parte('salarios', 'Salários'), pro_labore: parte('pro_labore', 'Pró-labore'),
    autonomos: parte('autonomos', 'Autônomos'), encargos: parte('encargos', 'Encargos'), observacoes: texto(v.observacoes) };
  return { dados, erros, chave: empresa && competencia ? `${empresa.id}:${competencia}` : null };
}

// Marca repetições dentro do arquivo e itens já existentes no banco.
// resultados: [{n, erros, dados, chave?}]; existentes: Set/Map com as chaves já cadastradas (ou null).
export function consolidar(resultados, { chave = r => r.chave, existentes = null, mensagemExistente = 'Já cadastrado (ignorado)', ignorarExistentes = true } = {}) {
  const vistos = new Map();
  return resultados.map(r => {
    const out = { n: r.n, dados: r.dados, mensagens: [...r.erros], status: r.erros.length ? 'erro' : 'ok' };
    const k = chave(r);
    if (k && !r.erros.length) {
      if (vistos.has(k)) { out.status = 'erro'; out.mensagens.push(`Repetida no arquivo (mesma da linha ${vistos.get(k)})`); }
      else {
        vistos.set(k, r.n);
        if (existentes && existentes.has(k) && ignorarExistentes) { out.status = 'ignorada'; out.mensagens.push(mensagemExistente); }
      }
    }
    return out;
  });
}
