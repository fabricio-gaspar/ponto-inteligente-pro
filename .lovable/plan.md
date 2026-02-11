

# Plano: Restauracao de Backup, Autenticacao com Permissoes, Logo Global e Refinamento Visual

## Resumo

Apos analise completa do sistema, identifiquei 4 lacunas principais e um conjunto de melhorias visuais para padronizar todo o sistema.

---

## 1. Restauracao de Backup (Upload JSON)

**Estado atual:** A pagina `BackupConfig.tsx` so tem exportacao (download JSON). Nao existe funcionalidade de importar/restaurar backup.

**O que sera feito:**
- Adicionar secao "Importar Backup" com botao de upload de arquivo JSON
- Validar estrutura do arquivo antes de importar (verificar campos `system`, `data`, `exportedAt`)
- Dialog de confirmacao com aviso de que dados existentes serao sobrescritos
- Progresso visual durante importacao (barra de progresso)
- Importar na ordem correta: companies -> employees -> schedules -> holidays -> punches (respeitar dependencias)
- Usar `upsert` para nao duplicar registros existentes (baseado no `id`)
- Toast de sucesso/erro com contagem de registros importados

**Arquivo modificado:** `src/pages/config/BackupConfig.tsx`

---

## 2. Sistema de Autenticacao com Controle de Permissoes

**Estado atual:** `UsuariosConfig.tsx` e apenas informativo (mostra perfis planejados). Nao existe autenticacao real nem controle de acesso.

**O que sera implementado:**

### 2a. Infraestrutura de Banco de Dados
- Criar tabela `profiles` (id, user_id FK auth.users, nome, email, avatar_url, created_at)
- Criar enum `app_role` com valores: `admin`, `gestor`, `operador`
- Criar tabela `user_roles` (id, user_id FK auth.users, role app_role)
- Trigger para auto-criar profile + role `admin` no primeiro usuario
- Funcao `has_role(uuid, app_role)` com SECURITY DEFINER
- RLS policies em todas as tabelas usando `has_role`

### 2b. Paginas de Login/Registro
- Criar `src/pages/Auth.tsx` com formulario de login (email/senha)
- Aba de registro para criar novos usuarios
- Verificacao de email antes de ativar conta
- Redirect automatico apos login

### 2c. Contexto de Autenticacao
- Criar `src/contexts/AuthContext.tsx` com `useAuth` hook
- Provider no `App.tsx` envolvendo todas as rotas
- `ProtectedRoute` component para proteger rotas
- Rota `/auth` publica, demais protegidas

### 2d. Pagina de Gerenciamento de Usuarios (Admin)
- Reescrever `UsuariosConfig.tsx` com funcionalidade real
- Listagem de usuarios com seus perfis e roles
- Botao para convidar novo usuario (signup com role pre-definido)
- Alterar role de usuario existente
- Desativar/reativar usuario
- Apenas admins podem acessar esta pagina

### 2e. Integracao com Header
- Atualizar `AppHeader.tsx` para mostrar nome real do usuario logado
- Botao "Sair" funcional com `supabase.auth.signOut()`
- Avatar do usuario

**Arquivos:**
- Migracoes SQL: profiles, user_roles, enum, funcao, RLS, trigger
- Criar: `src/pages/Auth.tsx`, `src/contexts/AuthContext.tsx`, `src/components/auth/ProtectedRoute.tsx`
- Modificar: `src/App.tsx`, `src/pages/config/UsuariosConfig.tsx`, `src/components/layout/AppHeader.tsx`, `src/components/layout/AppSidebar.tsx`

---

## 3. Logo da Empresa Global (Sidebar + Header + Relatorios)

**Estado atual:** Logo e salvo em `companies.logotipo_base64` e so aparece no Espelho de Ponto. Nao aparece no sidebar, header ou outros relatorios.

**O que sera feito:**
- Na pagina `GeralConfig.tsx`, adicionar upload de logo do sistema (salvo no localStorage como `pontowebpro_logo`)
- No `AppSidebar.tsx`, substituir o icone de relogio pelo logo da empresa (se existir)
- No `AppHeader.tsx`, exibir mini-logo ao lado do relogio (opcional)
- Nos relatorios `Resumo.tsx` e `ResumoEscritorio.tsx`, incluir logo no cabecalho (similar ao Espelho)
- No Espelho de Ponto, ja funciona corretamente via `company.logotipo_base64`
- Criar hook `useSystemConfig()` para centralizar leitura das configs de localStorage

**Arquivos:**
- Modificar: `src/pages/config/GeralConfig.tsx` (adicionar upload)
- Criar: `src/hooks/useSystemConfig.ts`
- Modificar: `src/components/layout/AppSidebar.tsx` (exibir logo)
- Modificar: `src/pages/relatorios/Resumo.tsx` (cabecalho com logo)
- Modificar: `src/pages/relatorios/ResumoEscritorio.tsx` (cabecalho com logo)

---

## 4. Refinamento Visual e Padronizacao

**Estado atual:** O sistema tem inconsistencias visuais entre paginas (headers diferentes, espacamentos variados, estilos de cards misturados).

**Melhorias detalhadas:**

### 4a. Header de Pagina Padronizado
- Todas as paginas usarao o mesmo padrao: icone + titulo (text-2xl font-bold) + subtitulo (text-muted-foreground) + acoes a direita
- Adicionar `Separator` abaixo do header de cada pagina para separacao visual
- Paginas afetadas: Dashboard, todas em Cadastros, Movimentacoes, Relatorios, Config

### 4b. Cards com Sombra e Hover Consistentes
- Aplicar `shadow-sm hover:shadow-md transition-shadow` em todos os cards interativos
- Cards informativos: `border-dashed bg-muted/30` (padrao ja usado em Integracoes)
- Cards de formulario: borda solida padrao

### 4c. Tabelas com Estilo Uniforme
- Aplicar header de tabela com `bg-muted/50` em todas as tabelas
- Hover nas linhas: `hover:bg-muted/30`
- Zebra stripes sutis em tabelas longas (Funcionarios, Demitidos, Resumo)

### 4d. Botoes e Acoes
- Botao primario de acao principal: sempre a direita com icone
- Botoes de acao secundaria: variant="outline"
- Botoes destrutivos: variant="destructive" com confirmacao

### 4e. Espacamento e Tipografia
- `space-y-6` padrao entre secoes
- `gap-4` entre cards em grids
- Labels: `text-sm font-medium` padrao
- Descricoes: `text-sm text-muted-foreground`

### 4f. Status Badges Padronizados
- Ativo: `bg-primary/10 text-primary`
- Inativo: `variant="secondary"`
- Pendente: `variant="outline"` com cor amarela
- Erro/Destructivo: `variant="destructive"`

### 4g. Empty States
- Todas as tabelas vazias: icone grande centralizado (opacity-20) + texto + subtexto + botao de acao
- Padrao visual uniforme (ja existe em Funcionarios, replicar para demais)

### 4h. Sidebar Refinado
- Logo com fallback elegante
- Transicoes mais suaves nos menus colapsaveis
- Indicador de pagina ativa mais visivel (barra lateral esquerda alem do bg)
- Footer do sidebar: versao do sistema + link para ajuda

**Arquivos modificados (refinamento visual):**
- `src/pages/Dashboard.tsx`
- `src/pages/cadastros/Funcionarios.tsx`
- `src/pages/cadastros/FuncionariosDemitidos.tsx`
- `src/pages/cadastros/Empresas.tsx` (se existir inconsistencias)
- `src/pages/relatorios/Resumo.tsx`
- `src/pages/relatorios/Extras.tsx`
- `src/pages/config/GeralConfig.tsx`
- `src/pages/config/AparenciaConfig.tsx`
- `src/pages/config/BackupConfig.tsx`
- `src/pages/config/ExtrasConfig.tsx`
- `src/pages/config/RepConfig.tsx`
- `src/components/layout/AppSidebar.tsx`
- `src/components/layout/AppHeader.tsx`
- `src/index.css` (adicionar utilitarios globais)

---

## Ordem de Implementacao

Dado o volume, implementarei em 3 etapas:

**Etapa 1:** Restauracao de Backup + Logo Global + Hook de config
**Etapa 2:** Sistema de Autenticacao completo (migracao + paginas + contexto + RLS)
**Etapa 3:** Refinamento visual em todas as paginas

---

## Resumo de Arquivos

### Novos (5)
1. `src/pages/Auth.tsx`
2. `src/contexts/AuthContext.tsx`
3. `src/components/auth/ProtectedRoute.tsx`
4. `src/hooks/useSystemConfig.ts`

### Modificados (15+)
1. `src/pages/config/BackupConfig.tsx` -- importacao de backup
2. `src/pages/config/UsuariosConfig.tsx` -- CRUD real de usuarios
3. `src/pages/config/GeralConfig.tsx` -- upload de logo
4. `src/components/layout/AppSidebar.tsx` -- logo + refinamento
5. `src/components/layout/AppHeader.tsx` -- usuario real + logo
6. `src/App.tsx` -- auth provider + rotas protegidas
7. `src/pages/Dashboard.tsx` -- refinamento visual
8. `src/pages/relatorios/Resumo.tsx` -- logo no cabecalho
9. `src/pages/relatorios/ResumoEscritorio.tsx` -- logo no cabecalho
10. Demais paginas -- padronizacao visual

### Migracoes SQL (1 batch)
- Tabela `profiles`
- Enum `app_role`
- Tabela `user_roles`
- Funcao `has_role`
- Trigger auto-create profile
- RLS policies

