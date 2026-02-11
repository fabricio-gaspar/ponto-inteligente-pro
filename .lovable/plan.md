
# Novo Relatorio: Resumo Simplificado para Escritorio

## Objetivo
Criar uma nova pagina de relatorio que reproduza fielmente o layout da planilha Excel enviada, agrupando funcionarios por empresa com as colunas: Cod, Nome, H.E.100%, H.E.70%, H.E.50%, Adicional Noturno, Faltas (Dias) e Vale Transporte.

## Layout da Planilha (referencia)
A planilha possui:
- Cabecalho por empresa com razao social e CNPJ/CEI
- Referencia: mes e ano
- Colunas: Cod | Nome | H.E.100% | H.E.70% | H.E.50% | Adicional Noturno | Faltas Dias | Vale Transporte
- Funcionarios listados por empresa
- Celulas podem conter texto como "AFASTADO", "FERIAS" alem de valores de horas

## Alteracoes Planejadas

### 1. Nova pagina `src/pages/relatorios/ResumoEscritorio.tsx`
- Filtros: mes, ano (igual ao Resumo atual)
- Carrega empresas e funcionarios agrupados por empresa
- Para cada funcionario, gera o timecard e extrai:
  - `matricula` como Cod
  - `nome`
  - Horas extras 100%, 70%, 50% do summary do timecard
  - Adicional noturno (campo informativo - sera exibido se disponivel)
  - Faltas em dias
  - Vale transporte (campo do cadastro do funcionario, se existir, senao coluna manual SIM/NAO)
- Tabela agrupada por empresa com cabecalho contendo razao social e CNPJ
- Estilo limpo, otimizado para impressao (CSS @media print)
- Botao de exportar CSV com mesmo formato da planilha
- Botao de imprimir

### 2. Rota e navegacao
- Adicionar rota `/relatorios/resumo-escritorio` no `App.tsx`
- Adicionar item "Resumo Escritorio" no submenu Relatorios do `AppSidebar.tsx`

### 3. Detalhes tecnicos
- Reutiliza `generateTimecard` e `toMins`/`toHHMM` do `calculationEngine`
- Reutiliza `getEmployees`, `getCompanies` do `databaseService`
- Agrupa funcionarios por `empresa_id` e renderiza secoes separadas por empresa
- Cada secao de empresa tem um mini-cabecalho com:
  - "Funcionarios Gerais"
  - Razao social da empresa
  - Referencia (mes/ano)
  - CNPJ/CEI
- A tabela usa bordas simples e fundo branco para melhor impressao
- Campos como "AFASTADO" ou "FERIAS" serao exibidos se o funcionario tiver `data_demissao` ou justificativa ativa no periodo (logica simplificada inicialmente)
- O campo Vale Transporte nao existe atualmente no cadastro de funcionarios; sera adicionado como coluna editavel inline (SIM/NAO) ou deixado em branco para preenchimento manual

### 4. Estrutura da tabela (por empresa)

```text
+-----+-------------------------------+----------+---------+---------+----------------------------+------+---------------+
| Cod | Nome                          | H.E.100% | H.E.70% | H.E.50% | Adicional Noturno          | Dias | V. Transporte |
+-----+-------------------------------+----------+---------+---------+----------------------------+------+---------------+
| 72  | ADEMIR APARECIDO DOS SANTOS   | 73:00    |         | 67:15   |                            |      | NAO           |
| 136 | ADJANIA ALVES CARVALHO        |          |         | 10:00   |                            |      | SIM           |
+-----+-------------------------------+----------+---------+---------+----------------------------+------+---------------+
```

### 5. Arquivos a criar/modificar
- **Criar**: `src/pages/relatorios/ResumoEscritorio.tsx`
- **Modificar**: `src/App.tsx` (adicionar rota)
- **Modificar**: `src/components/layout/AppSidebar.tsx` (adicionar menu)
