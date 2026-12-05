# Central Contábil

Sistema para escritórios contábeis gerenciarem empresas clientes, obrigações fiscais, tarefas, guias, documentos e Fator R.

**Frontend estático (HTML/CSS/JS em módulos ES) → Supabase (Auth, PostgreSQL + RLS, Storage) → Vercel.**

Toda autorização está no banco (RLS + `has_role`); esconder botões é só conveniência.
Isolamento multi-tenant: todas as tabelas de negócio têm `workspace_id` e políticas por `is_member` / `has_role`.

---

## O que foi melhorado (v2)

### Design system
- Visual de sistema de escritório: plano, denso, sem sombras nem gradientes, cantos de 3px.
- Fonte do sistema (Segoe UI no Windows), sem dependência de Google Fonts.
- Tokens CSS em `css/global.css` (superfícies, texto, linhas, cor principal, estados, barra lateral).
- Tema claro/escuro com os mesmos tokens.
- Tabelas com cabeçalho fixo e linhas alternadas; indicadores em faixa única; etiquetas de situação retangulares.

### Navegação e UX
- Menu lateral **agrupado** (Operacional / Gestão / Sistema) com hierarquia visual.
- **Command Palette** (`Ctrl+K` / `Cmd+K` ou botão ⌘K) para navegação rápida.
- Menu mobile em drawer com overlay.
- Botão de tema e notificações com ícones mais limpos.
- Dashboard com saudação personalizada, ações rápidas e indicadores em cards com hierarquia visual (alerta/crítico).

### Login
- Tela de autenticação mais polida, com marca e placeholders úteis.

### Arquitetura (mantida)
- Segurança continua 100% no RLS do Supabase.
- Módulos ES, serviços separados, utils de formatação brasileira.
- Roles: administrador, contador, fiscal, departamento_pessoal, auxiliar.

---

## Configuração

1. Crie um projeto no Supabase e execute as migrations em `supabase/migrations/` (em ordem) no SQL Editor.
2. Em **Authentication → URL Configuration**, informe a URL da Vercel e `http://localhost:3000` para testes.
3. Local: crie `js/config/env.js` com:
   ```js
   export const ENV = { SUPABASE_URL: '...', SUPABASE_ANON_KEY: '...' };
   ```
   Depois rode `npx serve .` (ou qualquer static server).
4. Vercel: defina as variáveis `SUPABASE_URL` e `SUPABASE_ANON_KEY` (chave **anon**, nunca a Service Role).
   O build executa `scripts/gerar-config.js`.

## Perfis e permissões (resumo)

| Perfil                | Acesso principal                                              |
|-----------------------|---------------------------------------------------------------|
| administrador         | Tudo (equipe, empresas, catálogo, obrigações, documentos…)    |
| contador              | Empresas, catálogo, obrigações, guias, documentos, tarefas    |
| fiscal                | Obrigações, guias, documentos e tarefas                       |
| auxiliar              | Leitura + tarefas atribuídas a ele                            |
| departamento_pessoal  | Reservado para expansão futura                                |

## Atalhos

- `Ctrl+K` / `Cmd+K` — Command Palette (ir para qualquer tela)
- Menu lateral — clique no ícone ☰ para recolher (desktop) ou abrir drawer (mobile)

## Estrutura principal

```
css/           → design system (global + componentes)
js/modules/    → páginas e UI
js/services/   → chamadas ao Supabase
js/utils/      → formatação, validação, importação
pages/         → shells HTML das rotas
supabase/      → migrations SQL
assets/modelos → planilhas de importação
```

## Roadmap sugerido (próximas melhorias)

- [ ] Realtime (Supabase Realtime) para notificações e status de obrigações
- [x] Kanban de tarefas com drag-and-drop
- [x] Calendário unificado (obrigações + tarefas) com deep links
- [ ] Gráficos no dashboard (Chart.js)
- [ ] Busca global de empresas/obrigações no command palette
- [ ] PWA / instalação no desktop
- [ ] Auditoria de alterações (activity log)
- [ ] Anexos com preview e versionamento mais rico
