// Rótulos legíveis para valores gravados no banco.
export const REGIMES = {
  simples_nacional: 'Simples Nacional', lucro_presumido: 'Lucro Presumido',
  lucro_real: 'Lucro Real', mei: 'MEI'
};
export const STATUS_OBRIGACAO = {
  pendente: 'Pendente', em_andamento: 'Em andamento', aguardando_documentacao: 'Aguardando documentação',
  aguardando_cliente: 'Aguardando cliente', transmitida: 'Transmitida', concluida: 'Concluída',
  dispensada: 'Dispensada', atrasada: 'Atrasada'
};
export const UFS = ['AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA','PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO'];
export const sim = v => v === true ? 'Sim' : v === false ? 'Não' : '—';
