// Cálculo de vencimento — espelha a função _calcular_vencimento do banco (usado na pré-visualização).
const pad = n => String(n).padStart(2, '0');
const ultimoDia = (ano, mes) => new Date(Date.UTC(ano, mes, 0)).getUTCDate();   // mes: 1 a 12

function dataNoMes(ano, mes, meses, dia) {
  const t = ano * 12 + (mes - 1) + meses, a = Math.floor(t / 12), m = (t % 12) + 1;
  return `${a}-${pad(m)}-${pad(Math.min(dia, ultimoDia(a, m)))}`;
}

function ajustarFimDeSemana(iso, modo) {
  const [a, m, d] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(a, m - 1, d)), dow = dt.getUTCDay();          // 0 = domingo, 6 = sábado
  const delta = modo === 'postergar' ? ({ 6: 2, 0: 1 }[dow] || 0) : modo === 'antecipar' ? -({ 6: 1, 0: 2 }[dow] || 0) : 0;
  dt.setUTCDate(dt.getUTCDate() + delta);
  return dt.toISOString().slice(0, 10);
}

// regra: {tipo:'dia_do_mes', dia, mes_offset} ou {tipo:'dia_mes_ano', dia, mes, ano_offset}; competencia: 'AAAA-MM-01'
export function calcularVencimento(regra, competencia) {
  const [ano, mes] = competencia.split('-').map(Number), dia = Number(regra.dia);
  if (!Number.isInteger(dia) || dia < 1 || dia > 31) throw new Error('Dia de vencimento inválido');
  let r;
  if (regra.tipo === 'dia_do_mes') r = dataNoMes(ano, mes, Number(regra.mes_offset || 0), dia);
  else if (regra.tipo === 'dia_mes_ano') {
    const m = Number(regra.mes);
    if (!Number.isInteger(m) || m < 1 || m > 12) throw new Error('Mês de vencimento inválido');
    r = dataNoMes(ano + Number(regra.ano_offset || 0), m, 0, dia);
  } else throw new Error('Tipo de regra de vencimento não reconhecido');
  return ajustarFimDeSemana(r, regra.fim_de_semana);
}

export function resumoVencimento(v) {
  if (!v?.tipo) return '—';
  const fim = v.fim_de_semana === 'postergar' ? ', adiado se cair no fim de semana' : v.fim_de_semana === 'antecipar' ? ', antecipado se cair no fim de semana' : '';
  if (v.tipo === 'dia_do_mes') return `Dia ${v.dia}, ${v.mes_offset ? v.mes_offset + (v.mes_offset === 1 ? ' mês' : ' meses') + ' após a competência' : 'no mês da competência'}${fim}`;
  return `Dia ${v.dia}/${pad(v.mes)}, ${v.ano_offset ? v.ano_offset + (v.ano_offset === 1 ? ' ano' : ' anos') + ' após a competência' : 'no ano da competência'}${fim}`;
}
