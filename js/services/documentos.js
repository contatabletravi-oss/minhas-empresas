// Documentos no armazenamento privado do Supabase (URLs assinadas e de curta duração).
import { supabase } from '../config/supabase.js';
import { validarArquivo, nomeSeguro, extensao, EXT_MIME } from '../utils/arquivos.js';

const BUCKET = 'documentos';

function traduzir(error) {
  const m = error.message || '';
  if (error.code === '42501' || /row-level security|not authorized|Unauthorized/i.test(m)) return new Error('Seu perfil não tem permissão para esta operação.');
  if (/mime type|not supported/i.test(m)) return new Error('Tipo de arquivo não aceito pelo armazenamento.');
  if (/exceeded|too large|maximum allowed size/i.test(m)) return new Error('O arquivo passa do tamanho máximo permitido (20 MB).');
  return new Error(m);
}

// Envia o arquivo e registra o documento. Se o registro falhar, o arquivo enviado é removido.
export async function enviar({ workspaceId, file, tipo, companyId = null, obligationId = null, competencia = null }) {
  validarArquivo(file);
  const caminho = `${workspaceId}/${crypto.randomUUID()}-${nomeSeguro(file.name)}`;
  const mime = EXT_MIME[extensao(file.name)];
  const up = await supabase.storage.from(BUCKET).upload(caminho, file, { contentType: mime, upsert: false });
  if (up.error) throw traduzir(up.error);
  const { data, error } = await supabase.from('documents').insert({
    workspace_id: workspaceId, company_id: companyId, obligation_id: obligationId, nome: file.name, tipo,
    competencia, storage_path: caminho, tamanho_bytes: file.size, mime_type: mime
  }).select('*').single();
  if (error) { await supabase.storage.from(BUCKET).remove([caminho]); throw traduzir(error); }
  return data;
}

export async function listar({ empresa = '', tipo = '', competencia = '', busca = '', pagina = 0, tamanho = 25 } = {}) {
  let q = supabase.from('documents').select('*', { count: 'exact' }).order('created_at', { ascending: false })
    .range(pagina * tamanho, pagina * tamanho + tamanho - 1);
  if (empresa) q = q.eq('company_id', empresa);
  if (tipo) q = q.eq('tipo', tipo);
  if (competencia) q = q.eq('competencia', competencia + '-01');
  const termo = busca.trim().replace(/[,()%*]/g, ' ');
  if (termo) q = q.ilike('nome', `%${termo}%`);
  const { data, count, error } = await q;
  if (error) throw error;
  return { itens: data, total: count ?? 0 };
}

export async function porObrigacao(obligationId) {
  const { data, error } = await supabase.from('documents').select('*').eq('obligation_id', obligationId).order('created_at', { ascending: false });
  if (error) throw error;
  return data;
}

export async function porIds(ids) {
  if (!ids.length) return [];
  const { data, error } = await supabase.from('documents').select('id,nome,tipo,storage_path').in('id', ids);
  if (error) throw error;
  return data;
}

// Gera uma URL assinada válida por 60 segundos e inicia o download.
export async function baixar(doc) {
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(doc.storage_path, 60, { download: doc.nome });
  if (error) throw traduzir(error);
  const a = document.createElement('a'); a.href = data.signedUrl; a.rel = 'noopener'; document.body.append(a); a.click(); a.remove();
}

// Remove o registro e depois o arquivo (somente administrador, pelo RLS).
export async function excluir(doc) {
  const { data, error } = await supabase.from('documents').delete().eq('id', doc.id).select('id');
  if (error) throw traduzir(error);
  if (!data.length) throw new Error('Seu perfil não tem permissão para excluir documentos.');
  const r = await supabase.storage.from(BUCKET).remove([doc.storage_path]);
  if (r.error) throw new Error('O registro foi excluído, mas o arquivo não pôde ser removido do armazenamento.');
}

// Obrigações da empresa, para vincular o documento.
export async function obrigacoesDaEmpresa(companyId) {
  const { data, error } = await supabase.from('obligations_painel')
    .select('id,tipo_nome,titulo,competencia,data_vencimento').eq('company_id', companyId)
    .order('data_vencimento', { ascending: false }).limit(100);
  if (error) throw error;
  return data;
}
