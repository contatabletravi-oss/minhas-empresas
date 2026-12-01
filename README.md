# Central Contábil — Etapa 1 (Fundação)

## Arquitetura
Frontend estático (HTML/CSS/JS em módulos ES) → Supabase (Auth, PostgreSQL com RLS, Storage privado) → Vercel.
Toda autorização está no banco (RLS + `has_role`); esconder botões é só conveniência.
Isolamento: todas as tabelas de negócio têm `workspace_id` e políticas por `is_member`/`has_role`.

## Configuração
1. Crie um projeto no Supabase e execute `supabase/migrations/0001_fundacao.sql` no SQL Editor.
2. Em Authentication → URL Configuration, informe a URL da Vercel (e `http://localhost:3000` para testes).
3. Local: crie `js/config/env.js` com
   `export const ENV = { SUPABASE_URL: '...', SUPABASE_ANON_KEY: '...' };` e rode `npx serve .`
4. Vercel: defina as variáveis `SUPABASE_URL` e `SUPABASE_ANON_KEY` (chave **anon**, nunca a Service Role).
   O build executa `scripts/gerar-config.js`.

## Perfis e permissões (resumo)
- administrador: tudo; contador: empresas, catálogo e obrigações; fiscal: obrigações, guias e documentos;
  auxiliar: leitura e tarefas atribuídas; departamento_pessoal: reservado.
