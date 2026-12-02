// Dados dos relatórios. Consultas respeitam o RLS; relatórios agregados usam funções do banco.
import { supabase } from '../config/supabase.js';

const FINAIS = '(transmitida,concluida,dispensada)';
const AMPLO = { de: '2000-01-01', ate: '2100-12-31' };

// Busca em blocos de 1000 linhas, até 10.000 registros.
async function paginar(montar) {
  const tudo = [];
  for (let i = 0; i < 10; i++) {
    const { data, error } = await montar().range(i * 1000, i * 1000 + 999);
    if (error) throw error;
    tudo.push(...data);
    if (data.length < 1000) return { linhas: tudo, cortado: false };
  }
  return { linhas: tudo, cortado: true };
}

function obrigacoes(f, ajustar) {
  return paginar(() => {
    let q = supabase.from('obligations_painel').select('*').eq('empresa_ativa', true).order('data_vencimento').order('created_at');
    if (f.empresa) q = q.eq('company_id', f.empresa);
    if (f.regime) q = q.eq('regime_tributario', f.regime);
    return ajustar(q);
  });
}
const faixa = (q, campo, f) => { if (f.de) q = q.gte(campo, f.de); if (f.ate) q = q.lte(campo, f.ate); return q; };

export const concluidas = f => obrigacoes(f, q => faixa(q.eq('status_efetivo', 'concluida'), 'data_conclusao', f));
export const pendentes = f => obrigacoes(f, q => faixa(q.not('status_efetivo', 'in', FINAIS).neq('status_efetivo', 'atrasada'), 'data_vencimento', f));
export const atrasadas = f => obrigacoes(f, q => faixa(q.eq('status_efetivo', 'atrasada'), 'data_vencimento', f));

function guias(f, ajustar) {
  return paginar(() => {
    let q = supabase.from('tax_guides_painel').select('*').eq('empresa_ativa', true).order('data_vencimento', { nullsFirst: false });
    if (f.empresa) q = q.eq('company_id', f.empresa);
    return ajustar(q);
  });
}
export const guiasEmitidas = f => guias(f, q => faixa(q.in('status', ['guia_emitida', 'aguardando_pagamento', 'pago']), 'data_vencimento', f));
export const guiasPagas = f => guias(f, q => faixa(q.eq('status', 'pago'), 'data_pagamento', f));
export const guiasAbertas = f => guias(f, q => faixa(q.not('status_efetivo', 'in', '(pago,cancelado)'), 'data_vencimento', f));

async function rpc(nome, wsId, f) {
  const { data, error } = await supabase.rpc(nome, { p_ws: wsId, p_de: f.de || AMPLO.de, p_ate: f.ate || AMPLO.ate });
  if (error) throw error;
  return { linhas: data, cortado: false };
}
export const situacaoEmpresas = (wsId, f) => rpc('relatorio_situacao_empresas', wsId, f);
export const porRegime = (wsId, f) => rpc('relatorio_por_regime', wsId, f);
export const produtividade = (wsId, f) => rpc('relatorio_produtividade', wsId, f);
