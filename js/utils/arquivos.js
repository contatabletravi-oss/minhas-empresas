// Regras de arquivos enviados (também aplicadas no bucket pelo banco).
export const MAX_BYTES = 20 * 1024 * 1024;
export const EXT_MIME = {
  pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp',
  xml: 'application/xml', csv: 'text/csv', txt: 'text/plain', xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', zip: 'application/zip'
};
export const extensao = nome => (nome.split('.').pop() || '').toLowerCase();

export function validarArquivo(file) {
  if (!file) throw new Error('Selecione um arquivo.');
  if (!EXT_MIME[extensao(file.name)]) throw new Error('Tipo de arquivo não permitido. Use PDF, imagem, XML, CSV, TXT, Excel, Word ou ZIP.');
  if (file.size === 0) throw new Error('O arquivo está vazio.');
  if (file.size > MAX_BYTES) throw new Error('O arquivo passa de 20 MB.');
}
// Nome seguro para o caminho no armazenamento (sem acentos, espaços ou símbolos).
export const nomeSeguro = n => n.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-zA-Z0-9._-]+/g, '_').slice(-100);
export const tamanhoLegivel = b => b >= 1048576 ? (b / 1048576).toFixed(1).replace('.', ',') + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB';
