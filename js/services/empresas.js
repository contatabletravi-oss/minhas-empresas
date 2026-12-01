// Acesso a dados de empresas (Supabase). A segurança real está no RLS.
import { supabase } from '../config/supabase.js';

const COLUNAS_LISTA = 'id,razao_social,nome_fantasia,cnpj,regime_tributario,municipio,estado,ativa';

export async function listar({ busca = '', regime = '', situacao = 'ativas', pagina = 0, tamanho = 25 } = {}) {
  let q = supabase.from('companies').select(COLUNAS_LISTA, { count: 'exact' })
    .order('razao_social').range(pagina * tamanho, pagina * tamanho + tamanho - 1);
  if (regime) q = q.eq('regime_tributario', regime);
  if (situacao === 'ativas') q = q.eq('ativa', true);
  if (situacao === 'inativas') q = q.eq('ativa', false);
  const termo = busca.trim().replace(/[,()%*]/g, ' ');
  if (termo) {
    const digitos = termo.replace(/\D/g, '');
    const filtros = [`razao_social.ilike.%${termo}%`, `nome_fantasia.ilike.%${termo}%`];
    if (digitos.length >= 3) filtros.push(`cnpj.like.%${digitos}%`);
    q = q.or(filtros.join(','));
  }
  const { data, count, error } = await q;
  if (error) throw error;
  return { itens: data, total: count ?? 0 };
}

export async function obter(id) {
  const { data, error } = await supabase.from('companies').select('*').eq('id', id).maybeSingle();
  if (error) throw error;
  return data;
}

export async function criar(workspaceId, dados) {
  const { data, error } = await supabase.from('companies')
    .insert({ ...dados, workspace_id: workspaceId }).select('id').single();
  if (error) throw traduzir(error);
  return data;
}

export async function atualizar(id, dados) {
  const { error } = await supabase.from('companies').update(dados).eq('id', id);
  if (error) throw traduzir(error);
}

export const definirAtiva = (id, ativa) => atualizar(id, { ativa });

// Obrigações da empresa (status "atrasada" já calculado pela visão).
export async function obrigacoesDaEmpresa(id) {
  const { data, error } = await supabase.from('obligations_view')
    .select('id,titulo,competencia,data_vencimento,status_efetivo,obligation_type_id')
    .eq('company_id', id).order('data_vencimento', { ascending: false }).limit(100);
  if (error) throw error;
  const tipoIds = [...new Set(data.map(o => o.obligation_type_id).filter(Boolean))];
  let nomes = new Map();
  if (tipoIds.length) {
    const r = await supabase.from('obligation_types').select('id,nome').in('id', tipoIds);
    if (r.error) throw r.error;
    nomes = new Map(r.data.map(t => [t.id, t.nome]));
  }
  return data.map(o => ({ ...o, obligation_types: { nome: nomes.get(o.obligation_type_id) } }));
}

// Últimas alterações nas obrigações da empresa.
export async function historicoDaEmpresa(idsObrigacoes) {
  if (!idsObrigacoes.length) return [];
  const { data, error } = await supabase.from('obligation_history')
    .select('id,operacao,created_at,dados_novos').in('obligation_id', idsObrigacoes)
    .order('created_at', { ascending: false }).limit(20);
  if (error) throw error;
  return data;
}

function traduzir(error) {
  if (error.code === '23505') return new Error('Já existe uma empresa com este CNPJ neste ambiente.');
  if (error.code === '42501') return new Error('Seu perfil não tem permissão para esta operação.');
  return error;
}
