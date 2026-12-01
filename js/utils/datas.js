// Datas no formato AAAA-MM-DD, sem depender do fuso horário do navegador.
export const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
export const DIAS_CURTOS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const DIAS_LONGOS = ['Domingo', 'Segunda-feira', 'Terça-feira', 'Quarta-feira', 'Quinta-feira', 'Sexta-feira', 'Sábado'];

const dt = s => new Date(s + 'T12:00:00Z');
const iso = d => d.toISOString().slice(0, 10);
export const addDias = (s, n) => { const d = dt(s); d.setUTCDate(d.getUTCDate() + n); return iso(d); };
export const diaSemana = s => dt(s).getUTCDay();                       // 0 = domingo
export const inicioSemana = s => addDias(s, -diaSemana(s));
export const inicioMes = s => s.slice(0, 8) + '01';
export const fimMes = s => { const d = dt(inicioMes(s)); d.setUTCMonth(d.getUTCMonth() + 1); d.setUTCDate(0); return iso(d); };
export const addMeses = (s, n) => { const d = dt(inicioMes(s)); d.setUTCMonth(d.getUTCMonth() + n); return iso(d); };
export const tituloMes = s => `${MESES[+s.slice(5, 7) - 1]} de ${s.slice(0, 4)}`;
export const dataExtenso = s => `${DIAS_LONGOS[diaSemana(s)]}, ${s.slice(8)}/${s.slice(5, 7)}/${s.slice(0, 4)}`;
export const diasEntre = (a, b) => Math.round((dt(b) - dt(a)) / 86400000);
