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

export const TIPOS_DOCUMENTO = {
  guia: 'Guia de imposto', comprovante_pagamento: 'Comprovante de pagamento', recibo_transmissao: 'Recibo de transmissão',
  declaracao: 'Declaração', relatorio: 'Relatório', documento_cliente: 'Documento do cliente', outro: 'Outro'
};
export const STATUS_GUIA = {
  a_apurar: 'A apurar', apurado: 'Apurado', guia_emitida: 'Guia emitida', aguardando_pagamento: 'Aguardando pagamento',
  pago: 'Pago', vencido: 'Vencido', cancelado: 'Cancelado'
};
export const STATUS_GUIA_EDITAVEIS = Object.fromEntries(Object.entries(STATUS_GUIA).filter(([k]) => k !== 'vencido'));

export const PERFIS = {
  administrador: 'Administrador', contador: 'Contador', fiscal: 'Fiscal',
  departamento_pessoal: 'Departamento Pessoal', auxiliar: 'Auxiliar'
};
export const PERFIS_DESCRICAO = {
  administrador: 'Acesso total: gerencia a equipe, empresas, catálogo, regras, obrigações, guias, documentos (inclusive excluir), tarefas e relatórios.',
  contador: 'Gerencia empresas, catálogo, regras, obrigações, guias, documentos e tarefas; consulta relatórios. Não gerencia a equipe nem exclui documentos.',
  fiscal: 'Gerencia obrigações, guias, documentos e tarefas. Consulta empresas e catálogo.',
  departamento_pessoal: 'Reservado para a futura expansão. Por enquanto, apenas consulta.',
  auxiliar: 'Consulta empresas e obrigações. Vê e atualiza o andamento apenas das tarefas atribuídas a ele.'
};
export const PRIORIDADES = { baixa: 'Baixa', media: 'Média', alta: 'Alta', urgente: 'Urgente' };
export const STATUS_TAREFA = { pendente: 'Pendente', em_andamento: 'Em andamento', concluida: 'Concluída', cancelada: 'Cancelada' };
