

# Aviso de Ferias no Dashboard

## Situacao Atual

O sistema permite registrar ferias como justificativa no Cartao Ponto (tipo `FERIAS` na tabela `timecard_edits.justificativas`), mas **nao existe nenhum aviso ou notificacao** sobre ferias no dashboard ou em qualquer outro lugar do sistema.

## O Que Sera Implementado

### 1. Novo componente: `src/components/dashboard/FeriasCard.tsx`

Um card dedicado no dashboard que mostra:

- **Funcionarios em ferias hoje** - lista com nome e periodo
- **Ferias proximas (proximos 30 dias)** - quem vai entrar de ferias em breve
- **Ferias terminando em breve (proximos 7 dias)** - quem esta voltando

O card tera:
- Icone de aviao/palmeira (Palmtree ou Plane do lucide-react)
- Badge com contagem de funcionarios em ferias
- Lista compacta com nome do funcionario, datas e status (Em ferias / Inicia em X dias / Retorna em X dias)
- Visual com fundo azul/roxo suave para ferias

### 2. Logica de busca de ferias

A busca sera feita consultando a tabela `timecard_edits` para encontrar justificativas do tipo `FERIAS`, cruzando com os dados de `employees` para exibir o nome do funcionario. A logica:

```text
1. Buscar todos os timecard_edits que contenham justificativas do tipo FERIAS
2. Para cada justificativa, verificar se o periodo inclui hoje ou os proximos 30 dias
3. Cruzar com employees para obter nome/matricula
4. Agrupar em: "em ferias agora", "iniciando em breve", "retornando em breve"
```

### 3. Integracao no Dashboard (`src/pages/Dashboard.tsx`)

- Importar o novo `FeriasCard`
- Adicionar na grid de 3 colunas junto com os outros cards (Tendencia, Alertas, Sync)
- Passar os dados de employees e timecard_edits como props

### 4. Exportar no barrel (`src/components/dashboard/index.ts`)

- Adicionar export do `FeriasCard`

## Arquivos Modificados

1. **`src/components/dashboard/FeriasCard.tsx`** (novo) - Card de avisos de ferias
2. **`src/pages/Dashboard.tsx`** - Adicionar card e buscar dados de timecard_edits
3. **`src/components/dashboard/index.ts`** - Exportar novo componente

## Detalhes Tecnicos

### FeriasCard.tsx - Estrutura

```text
Props:
- employees: Employee[]
- timecardEdits: TimecardEdits[] (buscados do Supabase)

Logica interna:
- Filtra justificativas tipo FERIAS
- Calcula periodos (data inicio/fim baseado nos dateObj)
- Classifica em: ativas, proximas, retornando
- Exibe lista com badges coloridos

Visual:
- Header com icone Plane + "Ferias" + badge com contagem
- Lista de funcionarios com status
- Cores: azul para em ferias, amarelo para proximas, verde para retornando
- Mensagem "Nenhum registro de ferias" quando vazio
```

### Dashboard.tsx - Mudancas

```text
- Importar supabase client para buscar timecard_edits
- Novo state: timecardEdits
- No useEffect, buscar timecard_edits do mes atual e proximo
- Renderizar FeriasCard na grid de cards
```

