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
// "Atrasada" é calculada pelo sistema; não pode ser escolhida manualmente.
export const STATUS_EDITAVEIS = Object.fromEntries(Object.entries(STATUS_OBRIGACAO).filter(([k]) => k !== 'atrasada'));
export const STATUS_FINAIS = ['transmitida', 'concluida', 'dispensada'];
export const PERIODICIDADES = {
  diaria: 'Diária', semanal: 'Semanal', mensal: 'Mensal', trimestral: 'Trimestral',
  semestral: 'Semestral', anual: 'Anual', personalizada: 'Personalizada'
};
export const DEPARTAMENTOS = {
  fiscal: 'Fiscal', contabil: 'Contábil', pessoal: 'Pessoal', societario: 'Societário', financeiro: 'Financeiro'
};
export const CAMPOS_HIST = {
  status: 'Situação', data_vencimento: 'Vencimento', data_conclusao: 'Conclusão', data_transmissao: 'Transmissão',
  numero_recibo: 'Recibo', responsavel_id: 'Responsável', competencia: 'Competência', observacoes: 'Observações',
  cancelada: 'Cancelada', company_id: 'Empresa', obligation_type_id: 'Tipo', titulo: 'Título', departamento: 'Departamento'
};
export const UFS = ['AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA','PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO'];
export const sim = v => v === true ? 'Sim' : v === false ? 'Não' : '—';
