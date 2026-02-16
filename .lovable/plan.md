

# Formulario do Funcionario - Dados Completos

## Resumo

Preencher as 4 abas que estao como placeholder no formulario do funcionario: **Dados Adicionais** (endereco e dados pessoais), **Central do Funcionario** (periodo encerrado, nivel de permissao, perfil), **Afastamentos** (registros de ausencias/licencas) e **Arquivos** (documentos com confirmacao de recebimento).

## Novas Tabelas no Banco de Dados

### 1. Tabela `employee_leaves` (Afastamentos)

| Coluna | Tipo | Descricao |
|--------|------|-----------|
| id | uuid | PK |
| employee_id | uuid | FK para employees |
| tipo | text | ATESTADO, FERIAS, LICENCA_MEDICA, LICENCA_MATERNIDADE, LICENCA_PATERNIDADE, ACIDENTE_TRABALHO, FALTA_JUSTIFICADA, FALTA_INJUSTIFICADA, SUSPENSAO, OUTRO |
| data_inicio | date | Inicio do afastamento |
| data_fim | date | Fim do afastamento |
| motivo | text | Descricao do ocorrido |
| cid | text | Codigo CID (para atestados medicos) |
| documento_numero | text | Numero do documento/atestado |
| medico_nome | text | Nome do medico (se aplicavel) |
| crm | text | CRM do medico |
| observacoes | text | Observacoes adicionais |
| created_at | timestamptz | Data de criacao |

### 2. Tabela `employee_documents` (Arquivos)

| Coluna | Tipo | Descricao |
|--------|------|-----------|
| id | uuid | PK |
| employee_id | uuid | FK para employees |
| tipo | text | HOLERITE, INFORME_RENDIMENTOS, CONTRATO, ADVERTENCIA, FERIAS, OUTRO |
| titulo | text | Titulo do documento |
| descricao | text | Descricao |
| referencia | text | Mes/Ano de referencia |
| file_url | text | URL do arquivo no storage |
| file_name | text | Nome original do arquivo |
| recebimento_confirmado | boolean | Se o funcionario confirmou recebimento |
| recebimento_data | timestamptz | Data/hora da confirmacao |
| recebimento_ip | text | IP da confirmacao |
| created_at | timestamptz | Data de criacao |

### 3. Colunas adicionais na tabela `employees`

Adicionar ao employees existente:

| Coluna | Tipo | Descricao |
|--------|------|-----------|
| endereco | text | Endereco |
| bairro | text | Bairro |
| cidade | text | Cidade |
| estado | text | Estado (UF) |
| cep | text | CEP |
| telefone | text | Telefone |
| celular | text | Celular |
| email | text | Email pessoal |
| data_nascimento | date | Data de nascimento |
| sexo | text | M/F |
| estado_civil | text | Solteiro, Casado, etc |
| escolaridade | text | Nivel de escolaridade |
| nacionalidade | text | Nacionalidade |
| naturalidade | text | Naturalidade |
| nome_mae | text | Nome da mae |
| nome_pai | text | Nome do pai |
| rg | text | Numero do RG |
| rg_orgao | text | Orgao emissor do RG |
| titulo_eleitor | text | Titulo de eleitor |
| reservista | text | Certificado de reservista |
| banco | text | Banco para pagamento |
| agencia | text | Agencia |
| conta | text | Conta corrente |
| pix | text | Chave PIX |

### 4. Storage Bucket `employee-documents`

Criar bucket para armazenar os arquivos/documentos dos funcionarios (holerites, contratos, etc).

## Mudancas na Interface

### Aba DADOS ADICIONAIS

Alem do campo Matricula existente, adicionar:

- **Dados Pessoais**: Data nascimento, Sexo, Estado civil, Escolaridade, Nacionalidade, Naturalidade, Nome da mae, Nome do pai
- **Documentos**: RG, Orgao emissor, Titulo de eleitor, Reservista
- **Endereco**: CEP (com mascara), Endereco, Bairro, Cidade, Estado (UF), Telefone, Celular, Email
- **Dados Bancarios**: Banco, Agencia, Conta, Chave PIX

### Aba CENTRAL DO FUNCIONARIO

- **Periodo Encerrado**: Ultimo periodo encerrado (mes/ano) - informacao de leitura baseada em assinaturas existentes
- **Nivel de Permissao**: Mostrar role do usuario vinculado (admin/gestor/operador) - somente leitura
- **Perfil**: Resumo do perfil do funcionario (empresa, departamento, horario, status)

### Aba AFASTAMENTOS

- Tabela listando todos os afastamentos do funcionario
- Botao "Novo Afastamento" abre dialog com campos: Tipo, Data Inicio, Data Fim, Motivo, CID, Documento, Medico, CRM, Observacoes
- Acoes de editar e excluir em cada linha
- Indicador visual de afastamentos ativos (data atual dentro do periodo)

### Aba ARQUIVOS

- Tabela com documentos do funcionario: Tipo, Titulo, Referencia, Data upload, Status recebimento
- Botao "Adicionar Documento" para upload de arquivo com metadados
- Coluna "Recebimento" com badge verde (Confirmado) ou amarelo (Pendente)
- Botao "Confirmar Recebimento" que registra data/hora e IP como assinatura digital
- Os arquivos sao armazenados no storage bucket, nao no banco de dados

## Detalhes Tecnicos

### Arquivo: `src/pages/cadastros/FuncionarioForm.tsx`

- Expandir `formData` com os novos campos de endereco e dados pessoais
- Atualizar `loadEmployee` para carregar os novos campos
- Atualizar `handleSubmit` para salvar os novos campos
- Implementar conteudo real para as 4 abas (substituindo os placeholders)
- Adicionar estados para afastamentos e documentos (carregados via useEffect quando `id` existe)
- Adicionar dialogs para criar/editar afastamentos e upload de documentos

### Migracao SQL

1. ALTER TABLE employees ADD COLUMN para cada novo campo
2. CREATE TABLE employee_leaves com RLS
3. CREATE TABLE employee_documents com RLS
4. INSERT INTO storage.buckets para o bucket de documentos
5. Politicas de storage para upload/download

### RLS Policies

- employee_leaves: auth.uid() IS NOT NULL para todas as operacoes (mesmo padrao das outras tabelas)
- employee_documents: auth.uid() IS NOT NULL para todas as operacoes
- Storage: usuarios autenticados podem fazer upload e download

