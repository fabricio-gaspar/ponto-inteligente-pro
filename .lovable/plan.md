
# Cadastro de 35 Funcionarios em 3 Empresas

## Resumo

Serao criadas **3 novas empresas** e cadastrados **35 funcionarios** no banco de dados, cada um vinculado a sua respectiva empresa. O horario comercial existente sera utilizado para todos.

## Empresas a Criar

| Empresa | Qtd Funcionarios |
|---|---|
| ANJOLAV INDUSTRIAL | 16 |
| ANJOVAL CLARIOS | 14 |
| ANJOLAV RESIDENCIAL | 5 |

## Funcionarios por Empresa

### ANJOLAV INDUSTRIAL (16)
| Matricula | Nome | CPF |
|---|---|---|
| 72 | ADEMIR APARECIDO DOS SANTOS | 290.683.778-41 |
| 136 | ADJANIA ALVES CARVALHO | 304.701.798-05 |
| 1000 | ADRIANA PAULA DA SILVA | 184.017.108-12 |
| 12 | ANA FLAVIA DE ARRUDA ROSA | 144.847.668-25 |
| 99 | DANIELA GONCALVES VIEIRA | 536.400.188-18 |
| 61 | DAVI DE MORAES | 144.942.318-35 |
| 22 | EDILEIA IVONETE DE OLIVEIRA | 197.361.788-97 |
| 138 | ELIZABETE DA CONCEICAO GOMES | 377.646.258-25 |
| 74 | IRENE SOUZA BARBOSA | 008.888.975-02 |
| 123 | LUZIANE DA CRUZ FRANCA | 921.435.205-49 |
| 80 | MARIA DAS GRACAS GADELHA SOARES | 316.120.018-74 |
| 77 | MARIA DE FATIMA DOS SANTOS | 422.161.248-77 |
| 113 | RENATA DOS SANTOS SAVIOLI | 236.966.518-18 |

### ANJOVAL CLARIOS (14)
| Matricula | Nome | CPF |
|---|---|---|
| 106 | ALESSANDRA R.SANTOS ZANON | 330.162.658-00 |
| 55 | ANDREIA DA SILVA BATISTA | 278.760.418-84 |
| 130 | DAIANE PLACEDINO DE OLIVEIRA DUARTE | 386.721.018-71 |
| 109 | ELISANGELA DA C. VICENCOTTO | 360.318.328-28 |
| 114 | ELISANGELA DA SILVA EPIFANIO | 149.694.018-02 |
| 112 | ELLIENAY DOS SANTOS TAVARES | 423.256.808-51 |
| 104 | FERNANDA DA SILVA SANTOS | 505.855.448-83 |
| 78 | FLAVIA ALMEIDA SILVA | 563.829.758-85 |
| 139 | IGOR COELHO DA SILVA | 582.016.928-02 |
| 131 | JESSICA CAROLINA GOMES DOS SANTOS | 419.900.608-70 |
| 10 | JESSICA SILVA DE MENEZES | 234.396.818-74 |
| 125 | KELLY CRISTINA DA SILVA GOMES | 464.418.208-70 |
| 88 | MARCIA APARECIDA BENEDITO | 198.207.818-92 |
| 120 | MARIA DE FATIMA S.RIGOLINO | 280.491.498-46 |
| 52 | RAQUEL VIEIRA SILVA | 393.837.948-01 |

### ANJOLAV RESIDENCIAL (5)
| Matricula | Nome | CPF |
|---|---|---|
| 20 | ADRIANA DE JESUS SOARES DOS SANTOS | 456.423.608-33 |
| 3000 | JENIFFER THAIS URBANSKI RIBEIRO | 451.681.298-38 |
| 16 | JULIA VIANA DOS SANTOS | 325.571.998-42 |
| 91 | JUSSARA VIANA RAMOS DE ASSUMCAO | 330.625.738-99 |
| 2000 | TALISSA LUISA HERNANDES LOMBARDI | 492.155.858-26 |

## Detalhamento Tecnico

### Passo 1 -- Criar 3 empresas na tabela `companies`
Inserir registros para ANJOLAV INDUSTRIAL, ANJOVAL CLARIOS e ANJOLAV RESIDENCIAL com UUIDs fixos para facilitar vinculacao.

### Passo 2 -- Inserir 35 funcionarios na tabela `employees`
Cada funcionario sera inserido com:
- `nome`, `matricula`, `cpf` conforme a lista
- `empresa_id` apontando para a empresa correta
- `horario_id` usando o horario COMERCIAL existente (`b0000000-0000-0000-0000-000000000001`)
- `ativo = true`

### Passo 3 -- Remover dados demo anteriores (opcional)
Os 5 funcionarios demo anteriores (ADEMIR JOSE DA SILVA, MARIA FERNANDA SOUZA, etc.) podem ser removidos ou mantidos. Serao mantidos a menos que solicitado.

### Observacoes
- O CNPJ das novas empresas sera preenchido com valor placeholder pois nao foi fornecido na lista
- Campos opcionais (funcao, departamento, pis_pasep) ficarao vazios
- Nenhuma alteracao de schema e necessaria -- todas as tabelas ja existem
