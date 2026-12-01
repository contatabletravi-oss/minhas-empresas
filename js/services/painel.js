// Consultas do painel e do calendário (visão obligations_painel; status "atrasada" já calculado).
import { supabase } from '../config/supabase.js';
import { addDias } from '../utils/datas.js';

const FINAIS = '(transmitida,concluida,dispensada)';
const LIMITE_ATRASADAS = 300, LIMITE_PROXIMAS = 500;

function base(f) {
  let q = supabase.from('obligations_painel').select('*').eq('empresa_ativa', true);
  if (f.empresa) q = q.eq('company_id', f.empresa);
  if (f.regime) q = q.eq('regime_tributario', f.regime);
  if (f.tipo) q = q.eq('obligation_type_id', f.tipo);
  if (f.competencia) q = q.eq('competencia', f.competencia + '-01');
  if (f.status === 'abertas') q = q.not('status_efetivo', 'in', FINAIS);
  else if (f.status && f.status !== 'todas') q = q.eq('status_efetivo', f.status);
  return q;
}

// Obrigações vencidas e próximas, respeitando os filtros do dashboard.
export async function dashboard(f, hoje) {
  let a = base(f).lt('data_vencimento', hoje).order('data_vencimento').limit(LIMITE_ATRASADAS);
  const inicio = f.de && f.de > hoje ? f.de : hoje;
  let b = base(f).gte('data_vencimento', inicio).lte('data_vencimento', f.ate || addDias(hoje, 30))
    .order('data_vencimento').limit(LIMITE_PROXIMAS);
  if (f.de) a = a.gte('data_vencimento', f.de);
  if (f.ate) a = a.lte('data_vencimento', f.ate);
  const [ra, rb] = await Promise.all([a, b]);
  if (ra.error) throw ra.error;
  if (rb.error) throw rb.error;
  return { vencidas: ra.data, proximas: rb.data,
    cortadas: ra.data.length === LIMITE_ATRASADAS || rb.data.length === LIMITE_PROXIMAS };
}

// Todas as obrigações de um intervalo (pagina em blocos de 1000, até 5000 registros).
export async function periodo(f, de, ate) {
  const tudo = [];
  for (let i = 0; i < 5; i++) {
    const { data, error } = await base(f).gte('data_vencimento', de).lte('data_vencimento', ate)
      .order('data_vencimento').order('created_at').range(i * 1000, i * 1000 + 999);
    if (error) throw error;
    tudo.push(...data);
    if (data.length < 1000) return { itens: tudo, cortado: false };
  }
  return { itens: tudo, cortado: true };
}
