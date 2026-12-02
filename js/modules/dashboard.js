// Dashboard — indicadores lidos diretamente do banco (sem dados fictícios).
import { supabase } from '../config/supabase.js';
import { hojeISO, somarDias } from '../utils/formatacao.js';

const FINAIS = '(transmitida,concluida,dispensada)';

async function contar(filtro) {
  const { count, error } = await filtro(supabase.from('obligations_view').select('id', { count: 'exact', head: true }));
  if (error) throw error;
  return count ?? 0;
}

// Guias: se a visão ainda não existir no banco (migration 0005), os indicadores de guias são omitidos.
async function contarGuias(filtro) {
  const { count, error } = await filtro(supabase.from('tax_guides_painel').select('id', { count: 'exact', head: true }).eq('empresa_ativa', true));
  return error ? null : (count ?? 0);
}

// Tarefas abertas (gestores veem as do ambiente; auxiliares, as suas — política do banco).
async function contarTarefas() {
  const { count, error } = await supabase.from('tasks').select('id', { count: 'exact', head: true }).in('status', ['pendente', 'em_andamento']);
  return error ? null : (count ?? 0);
}

export async function carregarIndicadores() {
  const hoje = hojeISO(), em7 = somarDias(hoje, 7), mes = hoje.slice(0, 8) + '01';
  const [vencemHoje, proximos7, atrasadas, pendentes, andamento, concluidasMes, empresas, guiasAbertas, guiasVencidas, tarefasAbertas] = await Promise.all([
    contar(q => q.eq('data_vencimento', hoje).not('status_efetivo', 'in', FINAIS)),
    contar(q => q.gt('data_vencimento', hoje).lte('data_vencimento', em7).not('status_efetivo', 'in', FINAIS)),
    contar(q => q.eq('status_efetivo', 'atrasada')),
    contar(q => q.eq('status_efetivo', 'pendente')),
    contar(q => q.eq('status_efetivo', 'em_andamento')),
    contar(q => q.eq('status_efetivo', 'concluida').gte('data_conclusao', mes)),
    supabase.from('companies').select('id', { count: 'exact', head: true }).eq('ativa', true)
      .then(r => { if (r.error) throw r.error; return r.count ?? 0; }),
    contarGuias(q => q.not('status_efetivo', 'in', '(pago,cancelado)')),
    contarGuias(q => q.eq('status_efetivo', 'vencido')),
    contarTarefas()
  ]);
  const itens = [
    { id: 'hoje', rotulo: 'Vencem hoje', valor: vencemHoje, alerta: vencemHoje > 0 },
    { id: 'sete', rotulo: 'Próximos 7 dias', valor: proximos7 },
    { id: 'atrasadas', rotulo: 'Atrasadas', valor: atrasadas, critico: atrasadas > 0 },
    { id: 'pendentes', rotulo: 'Pendentes', valor: pendentes },
    { id: 'andamento', rotulo: 'Em andamento', valor: andamento },
    { id: 'concluidas', rotulo: 'Concluídas no mês', valor: concluidasMes },
    { id: 'empresas', rotulo: 'Empresas ativas', valor: empresas }
  ];
  if (guiasAbertas !== null) itens.push({ id: 'guias', rotulo: 'Guias a pagar', valor: guiasAbertas, alerta: guiasAbertas > 0 });
  if (guiasVencidas !== null) itens.push({ id: 'guias-vencidas', rotulo: 'Guias vencidas', valor: guiasVencidas, critico: guiasVencidas > 0 });
  if (tarefasAbertas !== null) itens.push({ id: 'tarefas', rotulo: 'Tarefas em aberto', valor: tarefasAbertas });
  return itens;
}
