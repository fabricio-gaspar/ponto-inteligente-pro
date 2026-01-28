

# Plano: Suporte a Múltiplas Escalas Mensais por Empresa

## Objetivo
Permitir que o sistema gerencie múltiplas escalas mensais independentes, possibilitando que cada empresa tenha sua própria paleta de cores (tipos de dia) e escalas para seus funcionários.

---

## Seção 1: Análise da Arquitetura Atual

### Como Funciona Hoje

| Componente | Comportamento Atual |
|------------|---------------------|
| **Horários (Schedules)** | Um horário MENSAL guarda os `tipos_dia` (paleta de cores) |
| **Funcionários** | Cada funcionário tem `empresa_id` + `horario_id` |
| **Escala Mensal** | Uma escala é criada por funcionário/mês, referenciando o `horario_id` |
| **Paleta de Cores** | Atualmente, todos os tipos de dia são carregados globalmente de TODOS os horários mensais |

### Problema Atual
O sistema usa `getOrCreateMonthlySchedule()` que busca OU cria **um único** horário mensal global. Isso significa que:
1. Todas as empresas compartilham a mesma paleta de cores
2. Não há separação por empresa

---

## Seção 2: Solução Proposta

### 2.1 Associar Horários Mensais a Empresas

Cada empresa terá seu próprio horário mensal com sua paleta de cores independente:

| Empresa | Horário Mensal | Tipos de Dia |
|---------|----------------|--------------|
| Empresa A | "Escala Mensal - Empresa A" | DIA (verde), FGO (rosa), FER (amarelo) |
| Empresa B | "Escala Mensal - Empresa B" | TRB (azul), FOLGA (vermelho), ATE (laranja) |

### 2.2 Fluxo de Seleção

Ao acessar **Movimentações > Escalas Mensais**:
1. Usuário seleciona a **Empresa** no filtro superior
2. Sistema filtra funcionários E carrega a paleta de cores específica daquela empresa
3. Tipos de dia criados ficam vinculados ao horário mensal daquela empresa

### 2.3 Filtro de Horário Mensal (Opcional)

Adicionar um seletor de "Escala" quando existir mais de um horário mensal para a mesma empresa:

```text
+----------------------------------------------------------+
| Empresa: [Empresa A ▼]  Escala: [Escala Turno 1 ▼]       |
+----------------------------------------------------------+
```

---

## Seção 3: Alterações na Interface

### 3.1 Novo Seletor de Horário Mensal

Quando uma empresa for selecionada, exibir um dropdown com os horários mensais disponíveis:

```text
+----------------------------------------------------------+
| Empresa         | Departamento      | Escala Mensal       |
| [Empresa A ▼]   | [Todos ▼]         | [Turno Geral ▼]     |
+----------------------------------------------------------+
```

### 3.2 Criação de Nova Escala Mensal

Botão `[+ Nova Escala]` ao lado do seletor que:
1. Abre modal para definir nome da escala
2. Cria um novo horário MENSAL vinculado à empresa selecionada
3. A paleta de cores começa vazia para configuração

### 3.3 Indicador de Paleta Isolada

Exibir o nome da escala/empresa na paleta de cores:

```text
+----------------------------------------------------------+
| 🎨 PALETA: Escala Turno Geral (Empresa A)  [+] [✏️] [-]  |
+----------------------------------------------------------+
```

---

## Seção 4: Alterações no Modelo de Dados

### 4.1 Adicionar empresa_id ao Schedule (Opcional)

Para vincular explicitamente horários a empresas:

```typescript
interface Schedule {
  id: string;
  numero: string;
  descricao: string;
  tipo: ScheduleType;
  empresa_id?: string; // NOVO: vincula a uma empresa específica
  desativado: boolean;
  config: ScheduleWeekConfig | ScheduleMonthlyConfig;
  created_at: string;
}
```

Isso permitiria filtrar horários por empresa de forma nativa.

---

## Seção 5: Alterações no Código

### Arquivos a Modificar

| Arquivo | Alteração |
|---------|-----------|
| `src/types/index.ts` | Adicionar `empresa_id` opcional ao `Schedule` |
| `src/pages/movimentacoes/EscalaMensal.tsx` | Adicionar seletor de horário mensal, filtrar paleta por empresa/horário selecionado |
| `src/services/databaseService.ts` | Modificar `getOrCreateMonthlySchedule` para aceitar `empresa_id` como parâmetro |

### Nova Função: getOrCreateMonthlyScheduleForCompany

```typescript
export const getOrCreateMonthlyScheduleForCompany = (empresaId: string, nome?: string): Schedule => {
  const schedules = getSchedules();
  
  // Buscar horário mensal existente para esta empresa
  const existing = schedules.find(s => 
    s.tipo === 'MENSAL' && s.empresa_id === empresaId
  );
  
  if (existing) return existing;
  
  // Buscar o nome da empresa
  const company = getCompanyById(empresaId);
  const descricao = nome || `ESCALA MENSAL - ${company?.nome || 'EMPRESA'}`;
  
  // Criar novo horário mensal para esta empresa
  return createSchedule({
    numero: String(getNextScheduleNumber()),
    descricao,
    tipo: 'MENSAL',
    empresa_id: empresaId,
    desativado: false,
    config: {
      tipos_dia: [],
      escala_padrao: Array(31).fill(''),
    },
  });
};
```

### Lógica de Carregamento na EscalaMensal.tsx

```typescript
// Quando selecionar empresa
useEffect(() => {
  if (selectedCompany && selectedCompany !== 'all') {
    // Buscar horários mensais desta empresa
    const monthlySchedulesForCompany = schedules.filter(
      s => s.tipo === 'MENSAL' && s.empresa_id === selectedCompany
    );
    
    if (monthlySchedulesForCompany.length > 0) {
      setSelectedScheduleId(monthlySchedulesForCompany[0].id);
    }
    
    // Carregar tipos de dia do horário selecionado
    loadTiposDiaFromSchedule(selectedScheduleId);
  }
}, [selectedCompany]);
```

---

## Seção 6: Fluxo de Uso Após Implementação

### Cenário: Duas Empresas com Escalas Diferentes

1. **Cadastrar Empresa A** (Restaurante)
2. **Cadastrar Empresa B** (Escritório)
3. Acessar **Movimentações > Escalas Mensais**
4. Selecionar **Empresa A** no filtro
   - Sistema cria automaticamente "ESCALA MENSAL - Restaurante"
   - Criar tipos: DIA (verde), FGO (rosa), PLANTAO (azul)
5. Selecionar **Empresa B** no filtro
   - Sistema cria automaticamente "ESCALA MENSAL - Escritório"
   - Criar tipos: TRABALHO (verde), FOLGA (cinza), HOME (amarelo)
6. Cada empresa tem sua paleta isolada

---

## Seção 7: Interface Final

```text
+----------------------------------------------------------------------+
| 📅 ESCALAS MENSAIS                            [Salvar] [📋] [🖨️]    |
+----------------------------------------------------------------------+
| Empresa           | Departamento      | Escala Mensal    | Período   |
| [Empresa A ▼]     | [Todos ▼]         | [Turno Geral ▼]  | [01/2026] |
|                   |                   | [+ Nova Escala]  |           |
+----------------------------------------------------------------------+
| 🎨 PALETA: Turno Geral (Empresa A)                  [+] [✏️] [-]     |
+----------------------------------------------------------------------+
|   [DIA]       [FGO]       [PLANTAO]                                   |
|    🟢          🔴           🔵                                        |
|   ✓ Ativo                                                             |
+----------------------------------------------------------------------+
|       01   02   03   04   05   06   ...                               |
| João  DIA  DIA  DIA  FGO  FGO  DIA  ...                               |
| Maria DIA  FGO  DIA  DIA  DIA  FGO  ...                               |
+----------------------------------------------------------------------+
```

---

## Resumo das Entregas

1. Adicionar campo `empresa_id` opcional ao modelo `Schedule`
2. Modificar `getOrCreateMonthlySchedule` para criar escalas por empresa
3. Adicionar seletor de "Escala Mensal" na interface quando existir mais de uma
4. Exibir nome da escala/empresa na paleta de cores
5. Botão `[+ Nova Escala]` para criar escalas adicionais para a mesma empresa
6. Filtrar paleta de cores (tipos de dia) pelo horário mensal selecionado

