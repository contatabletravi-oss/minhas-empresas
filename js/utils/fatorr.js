// Fator R (Simples Nacional): razão entre a folha de salários e a receita bruta de 12 meses.
// Fórmula e limite: LC 123/2006, art. 18, §§ 5º-J a 5º-M; Resolução CGSN 140/2018, art. 26.
// Resultado meramente INDICATIVO: a aplicação depende da atividade da empresa e de regras específicas
// (por exemplo, início de atividade). Confira sempre a legislação vigente.
import { addMeses } from './datas.js';

// Janela de 12 meses por período de apuração. A defasagem é quantos meses antes da apuração termina a janela.
export const REGRAS_JANELA = [
  { a_partir: '2027-01-01', defasagem: 2, descricao: 'a partir de 01/2027 (Res. CGSN 190/2026): 12 meses anteriores ao mês imediatamente anterior à apuração' },
  { a_partir: '0000-01-01', defasagem: 1, descricao: 'até 12/2026 (Res. CGSN 140/2018, art. 26): 12 meses imediatamente anteriores à apuração' }
];
export const LIMITE_PADRAO = 28;                       // em %; configurável por ambiente
export const FONTE_PADRAO = 'LC 123/2006, art. 18, §§ 5º-J a 5º-M';

// competencia: 'AAAA-MM-DD' (qualquer dia do mês de apuração). Retorna o primeiro e o último mês (inclusive) da janela.
export function janela(competencia) {
  const c = competencia.slice(0, 8) + '01';
  const regra = REGRAS_JANELA.find(r => c >= r.a_partir);
  const fim = addMeses(c, -regra.defasagem);
  return { inicio: addMeses(fim, -11), fim, regra };
}

const centavos = v => Math.round(Number(v || 0) * 100);

// soma: { folha, receita, meses }; limitePct em % (ex.: 28). Comparação em centavos, sem erro de arredondamento.
export function avaliar({ folha, receita, meses }, limitePct) {
  const f = centavos(folha), r = centavos(receita), l = Math.round(Number(limitePct) * 100);   // 28% = 2800
  if (!meses) return { situacao: 'sem_dados', fator: null, saldo: null };
  if (r <= 0) return { situacao: f > 0 ? 'receita_zero' : 'sem_receita', fator: null, saldo: null };
  const acima = f * 10000 >= r * l;
  const saldo = Math.round((f * 10000 - r * l) / 10000) / 100;          // folha - limite × receita, em R$ (positivo = margem)
  return { situacao: acima ? 'acima' : 'abaixo', fator: f / r, saldo };
}

export const mesesDeAtividade = (inicioAtividades, competencia) => {
  if (!inicioAtividades) return null;
  const n = s => +s.slice(0, 4) * 12 + +s.slice(5, 7);
  return n(competencia) - n(inicioAtividades);
};

export function alertas({ meses, data_inicio_atividades }, competencia) {
  const a = [];
  if (meses < 12) a.push(`Histórico incompleto (${meses} de 12 meses informados)`);
  const ativ = mesesDeAtividade(data_inicio_atividades, competencia);
  if (ativ !== null && ativ < 14) a.push('Início de atividade (menos de 14 meses): há regras específicas; confira');
  return a;
}

// Fator R acumulado para cada competência de apuração, a partir dos movimentos mensais (ordem livre).
export function historico(movimentos, competencias, limitePct) {
  return competencias.map(comp => {
    const { inicio, fim } = janela(comp);
    const dentro = movimentos.filter(m => m.competencia >= inicio && m.competencia <= fim);
    const soma = {
      meses: dentro.length,
      receita: dentro.reduce((s, m) => s + Number(m.receita_bruta || 0), 0),
      folha: dentro.reduce((s, m) => s + Number(m.salarios || 0) + Number(m.pro_labore || 0) + Number(m.autonomos || 0) + Number(m.encargos || 0), 0)
    };
    return { competencia: comp, janela: { inicio, fim }, ...soma, ...avaliar(soma, limitePct) };
  });
}
