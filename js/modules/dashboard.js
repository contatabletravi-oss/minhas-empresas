// Dashboard — indicadores lidos diretamente do banco (sem dados fictícios).
import { supabase } from '../config/supabase.js';
import { hojeISO, somarDias } from '../utils/formatacao.js';

const FINAIS = '(transmitida,concluida,dispensada)';

async function contar(filtro) {
  const { count, error } = await filtro(supabase.from('obligations_view').select('id', { count: 'exact', head: true }));
  if (error) throw error;
  return count ?? 0;
}

export async function carregarIndicadores() {
  const hoje = hojeISO(), em7 = somarDias(hoje, 7), mes = hoje.slice(0, 8) + '01';
  const [vencemHoje, proximos7, atrasadas, pendentes, andamento, concluidasMes, empresas] = await Promise.all([
    contar(q => q.eq('data_vencimento', hoje).not('status_efetivo', 'in', FINAIS)),
    contar(q => q.gt('data_vencimento', hoje).lte('data_vencimento', em7).not('status_efetivo', 'in', FINAIS)),
    contar(q => q.eq('status_efetivo', 'atrasada')),
    contar(q => q.eq('status_efetivo', 'pendente')),
    contar(q => q.eq('status_efetivo', 'em_andamento')),
    contar(q => q.eq('status_efetivo', 'concluida').gte('data_conclusao', mes)),
    supabase.from('companies').select('id', { count: 'exact', head: true }).eq('ativa', true)
      .then(r => { if (r.error) throw r.error; return r.count ?? 0; })
  ]);
  return [
    { id: 'hoje', rotulo: 'Vencem hoje', valor: vencemHoje, alerta: vencemHoje > 0 },
    { id: 'sete', rotulo: 'Próximos 7 dias', valor: proximos7 },
    { id: 'atrasadas', rotulo: 'Atrasadas', valor: atrasadas, critico: atrasadas > 0 },
    { id: 'pendentes', rotulo: 'Pendentes', valor: pendentes },
    { id: 'andamento', rotulo: 'Em andamento', valor: andamento },
    { id: 'concluidas', rotulo: 'Concluídas no mês', valor: concluidasMes },
    { id: 'empresas', rotulo: 'Empresas ativas', valor: empresas }
  ];
}
