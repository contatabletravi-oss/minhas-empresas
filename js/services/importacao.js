// Acesso a dados da importação em lote.
import { supabase } from '../config/supabase.js';
import { norm, chaveObrigacao } from '../utils/importacao.js';

async function paginar(montar, paginas = 20) {
  const tudo = [];
  for (let i = 0; i < paginas; i++) {
    const { data, error } = await montar().range(i * 1000, i * 1000 + 999);
    if (error) throw error;
    tudo.push(...data);
    if (data.length < 1000) break;
  }
  return tudo;
}

// CNPJ -> { id, razao_social, ativa }
export async function empresasPorCnpj() {
  const l = await paginar(() => supabase.from('companies').select('id,cnpj,razao_social,ativa').order('id'));
  return new Map(l.map(e => [e.cnpj, e]));
}
// nome normalizado -> { id, nome, ativo, departamento }
export async function tiposPorNome() {
  const { data, error } = await supabase.from('obligation_types').select('id,nome,ativo,departamento');
  if (error) throw error;
  return new Map(data.map(t => [norm(t.nome), t]));
}
// e-mail -> user_id
export async function membrosPorEmail(workspaceId) {
  const { data, error } = await supabase.rpc('listar_membros', { p_ws: workspaceId });
  if (error) throw error;
  return new Map(data.map(m => [m.email.toLowerCase(), m.user_id]));
}
// chave empresa:tipo:competência -> id da obrigação (inclui canceladas, como a geração automática)
export async function obrigacoesExistentes(companyIds) {
  const mapa = new Map(), ids = [...new Set(companyIds)];
  for (let i = 0; i < ids.length; i += 40) {
    const bloco = ids.slice(i, i + 40);
    const l = await paginar(() => supabase.from('obligations').select('id,company_id,obligation_type_id,competencia').in('company_id', bloco).order('id'));
    l.forEach(o => { if (o.obligation_type_id && o.competencia) mapa.set(chaveObrigacao(o.company_id, o.obligation_type_id, o.competencia), o.id); });
  }
  return mapa;
}

function traduzir(error) {
  if (error.code === '23505') return 'Registro duplicado';
  if (error.code === '23503') return 'Referência inválida (empresa, tipo ou responsável não encontrado)';
  if (error.code === '23514') return 'Valor fora do permitido';
  return error.message;
}

// Grava em blocos; se um bloco falhar, grava linha a linha para isolar o problema.
// Retorna { gravadas, falhas: [{ indice, mensagem }] }.
export async function gravar(tabela, linhas, workspaceId, { upsertEm = null, tamanho = 100, aoProgresso } = {}) {
  const itens = linhas.map(l => ({ ...l, workspace_id: workspaceId }));
  const executar = lote => upsertEm ? supabase.from(tabela).upsert(lote, { onConflict: upsertEm }) : supabase.from(tabela).insert(lote);
  let gravadas = 0; const falhas = [];
  for (let i = 0; i < itens.length; i += tamanho) {
    const bloco = itens.slice(i, i + tamanho), r = await executar(bloco);
    if (!r.error) gravadas += bloco.length;
    else if (r.error.code === '42501') throw new Error('Seu perfil não tem permissão para importar este tipo de dado.');
    else for (let j = 0; j < bloco.length; j++) {
      const r2 = await executar([bloco[j]]);
      if (!r2.error) gravadas++; else if (r2.error.code === '42501') throw new Error('Seu perfil não tem permissão para importar este tipo de dado.');
      else falhas.push({ indice: i + j, mensagem: traduzir(r2.error) });
    }
    aoProgresso?.(Math.min(i + tamanho, itens.length), itens.length);
  }
  return { gravadas, falhas };
}
