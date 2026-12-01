// Gera js/config/env.js a partir das variáveis de ambiente da Vercel.
// Somente a chave pública "anon" vai para o navegador. NUNCA use a Service Role aqui.
const fs = require('fs');
const { SUPABASE_URL, SUPABASE_ANON_KEY } = process.env;
if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
  console.error('Defina SUPABASE_URL e SUPABASE_ANON_KEY nas variáveis de ambiente.');
  process.exit(1);
}
fs.mkdirSync('js/config', { recursive: true });
fs.writeFileSync('js/config/env.js',
  `export const ENV = ${JSON.stringify({ SUPABASE_URL, SUPABASE_ANON_KEY })};\n`);
console.log('js/config/env.js gerado.');
