
# Portal do Funcionario - Self-Service

## Resumo

Criar um portal elegante e separado do sistema administrativo onde o funcionario faz login usando seu **numero identificador** como usuario e senha, e tem acesso somente-leitura aos seus dados.

## Autenticacao do Portal

O portal NAO usara Supabase Auth (pois funcionarios nao possuem conta de usuario). Em vez disso, usara uma autenticacao simples baseada no campo `numero_identificador` da tabela `employees`:

- **Login**: O funcionario digita seu numero identificador
- **Senha**: O mesmo numero identificador (primeira vez), com possibilidade futura de senha customizada
- Para seguranca futura, adicionar coluna `portal_senha` na tabela employees (hash da senha do portal)
- A sessao sera mantida via estado React (sessionStorage) -- nao e auth do Supabase

**Importante**: Como as tabelas usam RLS que exige `auth.uid() IS NOT NULL`, o portal precisara de uma **Edge Function** para buscar dados do funcionario de forma segura, usando o service role key no backend.

## Novo Campo no Cadastro do Funcionario

Adicionar coluna `portal_nivel` na tabela `employees`:
- Valores: `'nenhum'` (padrao), `'leitura'`, `'completo'`
- `nenhum` = sem acesso ao portal
- `leitura` = acesso somente leitura (padrao para o portal)
- `completo` = acesso futuro com mais permissoes (ex: editar dados, solicitar ferias)

Adicionar campo `portal_senha` (text, nullable) para senha customizada futura.

## Informacoes Disponiveis no Portal

### 1. Meus Dados (somente leitura)
- Nome, CPF, Matricula, Funcao, Departamento
- Empresa, Horario vinculado
- Data de admissao
- Endereco, telefone, email

### 2. Cartao Ponto (meses fechados/assinados)
- Listar meses com assinatura digital existente (tabela `assinaturas`)
- Exibir grid identico ao CartaoPonto, porem somente leitura
- Permitir visualizar qualquer mes anterior que tenha sido assinado

### 3. Holerites e Documentos
- Listar documentos da tabela `employee_documents` filtrados pelo funcionario
- Download dos arquivos
- Confirmacao de recebimento (unica acao de escrita permitida)

### 4. Ferias a Vencer
- Calcular com base na `data_admissao`
- Mostrar periodo aquisitivo atual
- Mostrar dias de direito e dias ja gozados (baseado em `employee_leaves` tipo FERIAS)
- Alerta visual quando ferias estao proximas de vencer

### 5. Afastamentos
- Historico de afastamentos (somente leitura) da tabela `employee_leaves`

### 6. Avisos / Comunicados (sugestao extra)
- Documentos do tipo ADVERTENCIA ou OUTRO servem como comunicados
- Badge de "nao lido" para documentos sem confirmacao de recebimento

## Arquitetura Tecnica

### Edge Function: `employee-portal`

Uma unica edge function que recebe o `numero_identificador` e retorna dados do funcionario. Endpoints via query param `action`:

- `POST /employee-portal` com body `{ action: 'login', identificador: '131' }` -- retorna token JWT simples + dados basicos
- `POST /employee-portal` com body `{ action: 'dados', employee_id: '...' }` -- retorna dados cadastrais
- `POST /employee-portal` com body `{ action: 'cartao-ponto', employee_id: '...', ano: 2026, mes: 1 }` -- retorna timecard calculado
- `POST /employee-portal` com body `{ action: 'documentos', employee_id: '...' }` -- retorna lista de documentos
- `POST /employee-portal` com body `{ action: 'assinaturas', employee_id: '...' }` -- retorna meses assinados
- `POST /employee-portal` com body `{ action: 'afastamentos', employee_id: '...' }` -- retorna afastamentos
- `POST /employee-portal` com body `{ action: 'confirmar-recebimento', doc_id: '...' }` -- confirma recebimento de documento

### Migracao SQL

```sql
ALTER TABLE employees ADD COLUMN IF NOT EXISTS portal_nivel text NOT NULL DEFAULT 'leitura';
ALTER TABLE employees ADD COLUMN IF NOT EXISTS portal_senha text;
```

### Novos Arquivos

1. **`src/pages/Portal.tsx`** -- Layout principal do portal com sidebar propria
2. **`src/pages/portal/PortalLogin.tsx`** -- Tela de login elegante
3. **`src/pages/portal/PortalDados.tsx`** -- Dados cadastrais somente leitura
4. **`src/pages/portal/PortalCartaoPonto.tsx`** -- Visualizacao do cartao ponto
5. **`src/pages/portal/PortalDocumentos.tsx`** -- Holerites e documentos
6. **`src/pages/portal/PortalFerias.tsx`** -- Ferias a vencer
7. **`src/contexts/PortalContext.tsx`** -- Contexto de autenticacao do portal
8. **`supabase/functions/employee-portal/index.ts`** -- Edge function

### Rotas no App.tsx

```text
/portal              -- Login do portal
/portal/dashboard    -- Dashboard do funcionario
/portal/dados        -- Meus dados
/portal/cartao-ponto -- Cartao ponto
/portal/documentos   -- Holerites e documentos
/portal/ferias       -- Ferias a vencer
```

Essas rotas NAO usam `ProtectedRoute` (pois nao dependem de Supabase Auth). Usam um `PortalProtectedRoute` proprio que verifica a sessao do portal.

### Design do Portal

- Tema escuro elegante (dark blue/navy) diferente do sistema administrativo
- Header com foto do funcionario (se disponivel), nome e empresa
- Sidebar lateral simplificada com icones: Inicio, Meus Dados, Cartao Ponto, Documentos, Ferias
- Cards com informacoes resumidas no dashboard
- Totalmente responsivo para acesso mobile

### Campo de Nivel de Permissao no Cadastro

Adicionar no `FuncionarioForm.tsx` (aba Dados Genericos ou Central):
- Select "Nivel Portal" com opcoes: Sem Acesso, Somente Leitura, Acesso Completo
- Isso permite que o admin promova funcionarios a niveis superiores no futuro
