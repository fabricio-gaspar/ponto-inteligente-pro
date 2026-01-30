
# Plano: Persistir e Propagar Alterações do Cartão Ponto para Todo o Sistema

## Problema Identificado

Analisando o código, identifiquei que as alterações feitas no Cartão Ponto **não são persistidas e não propagam** para o resto do sistema por três razões:

### 1. Estados Apenas em Memória (Sem Persistência)

No `CartaoPonto.tsx`, os seguintes estados são apenas locais:

```typescript
const [manualEdits, setManualEdits] = useState<ManualEdit[]>([]);       // Edições manuais de horários
const [justificativas, setJustificativas] = useState<Justificativa[]>([]); // Justificativas por dia
const [flagOverrides, setFlagOverrides] = useState<FlagOverride[]>([]);   // Overrides de flags
```

Esses dados são perdidos ao recarregar a página porque não são salvos no localStorage.

### 2. Botão "Salvar" Não Faz Nada

O botão Salvar na linha 598-600 não tem função onClick:

```typescript
<Button variant="default" size="sm" className="bg-primary hover:bg-primary/90 h-8 px-3">
  <Save className="w-4 h-4" />
</Button>
```

### 3. Espelho Não Considera Edições Manuais

O `timecardService.ts` e o `Espelho.tsx` leem apenas os dados do banco (`getPunchesByEmployee`), sem considerar as edições manuais feitas no Cartão Ponto.

## Solução Proposta

### Parte A: Criar Persistência no databaseService.ts

Adicionar novas chaves no LocalStorage e funções CRUD:

| Nova Chave | Finalidade |
|------------|------------|
| `pontoweb_manual_edits` | Edições manuais de horários |
| `pontoweb_flag_overrides` | Overrides de flags (Folga, Almoço Livre, etc.) |
| `pontoweb_day_justificativas` | Justificativas por dia (Atestado, Férias, etc.) |

Funções a criar:

- `saveManualEdits(employeeId, year, month, edits)`
- `getManualEdits(employeeId, year, month)`
- `saveFlagOverrides(employeeId, year, month, overrides)`
- `getFlagOverrides(employeeId, year, month)`
- `saveDayJustificativas(employeeId, year, month, justificativas)`
- `getDayJustificativas(employeeId, year, month)`

### Parte B: Atualizar CartaoPonto.tsx

1. **Carregar dados persistidos no useEffect**:
   - Ao selecionar funcionário/mês, carregar `manualEdits`, `flagOverrides` e `justificativas` do localStorage

2. **Implementar função handleSave()**:
   - Salvar os três estados no localStorage
   - Mostrar toast de confirmação
   - Criar AuditLog para rastreabilidade

3. **Auto-save opcional**:
   - Salvar automaticamente a cada alteração (debounced)

### Parte C: Atualizar timecardService.ts

Modificar `generateTimecard()` para considerar edições manuais:

```typescript
export const generateTimecard = (
  employeeId: string,
  year: number,
  month: number,
  options?: {
    includeManualEdits?: boolean; // default: true
    includeFlagOverrides?: boolean; // default: true
  }
): TimecardResult | null => {
  // ...
  const manualEdits = getManualEdits(employeeId, year, month);
  const flagOverrides = getFlagOverrides(employeeId, year, month);
  
  // Aplicar edições manuais aos horários
  // Aplicar overrides de flags
};
```

### Parte D: Espelho e Relatórios

O Espelho já usa `generateTimecard()`, então automaticamente receberá as edições manuais após a Parte C ser implementada.

## Arquivos a Modificar

| Arquivo | Alteração |
|---------|-----------|
| `src/services/databaseService.ts` | Adicionar CRUD para manualEdits, flagOverrides, justificativas |
| `src/pages/CartaoPonto.tsx` | Carregar/salvar estados, implementar handleSave() |
| `src/services/timecardService.ts` | Aplicar edições manuais e overrides no cálculo |
| `src/types/index.ts` | Adicionar tipos para persistência de edições |

## Fluxo Após Implementação

```text
Usuário edita horário no Cartão Ponto
           ↓
Estado local é atualizado (para UI imediata)
           ↓
Clica em "Salvar" (ou auto-save)
           ↓
databaseService salva no localStorage
           ↓
timecardService lê as edições ao gerar dados
           ↓
Espelho/Resumo/Extras mostram dados corretos
```

## Detalhamento Técnico

### Novos Tipos (types/index.ts)

```typescript
// Edição manual de horário persistida
export interface PersistedManualEdit {
  dateObj: string;
  field: 'e1' | 's1' | 'e2' | 's2' | 'e3' | 's3';
  value: string;
  editedAt: string; // timestamp da edição
  editedBy?: string; // ID do usuário que editou
}

// Override de flag persistido
export interface PersistedFlagOverride {
  dateObj: string;
  field: 'almocoLivre' | 'compensado' | 'neutro' | 'isFolga' | 'refeicao';
  value: boolean;
  editedAt: string;
}

// Justificativa por dia persistida
export interface PersistedDayJustificativa {
  dateObj: string;
  tipo: 'FOLGA' | 'AFASTAMENTO' | 'ATESTADO' | 'FERIAS' | 'LICENCA';
  observacao?: string;
  createdAt: string;
}

// Container para todas as edições de um período
export interface TimecardEdits {
  employee_id: string;
  year: number;
  month: number;
  manualEdits: PersistedManualEdit[];
  flagOverrides: PersistedFlagOverride[];
  justificativas: PersistedDayJustificativa[];
  updatedAt: string;
}
```

### Novas Funções (databaseService.ts)

```typescript
const STORAGE_KEYS = {
  // ... existentes ...
  TIMECARD_EDITS: 'pontoweb_timecard_edits',
};

// Obtém as edições de um período
export const getTimecardEdits = (
  employeeId: string, 
  year: number, 
  month: number
): TimecardEdits | null => {
  const allEdits = getStorage<TimecardEdits>(STORAGE_KEYS.TIMECARD_EDITS);
  return allEdits.find(e => 
    e.employee_id === employeeId && 
    e.year === year && 
    e.month === month
  ) || null;
};

// Salva as edições de um período
export const saveTimecardEdits = (edits: TimecardEdits): void => {
  const allEdits = getStorage<TimecardEdits>(STORAGE_KEYS.TIMECARD_EDITS);
  const index = allEdits.findIndex(e => 
    e.employee_id === edits.employee_id && 
    e.year === edits.year && 
    e.month === edits.month
  );
  
  if (index >= 0) {
    allEdits[index] = { ...edits, updatedAt: new Date().toISOString() };
  } else {
    allEdits.push({ ...edits, updatedAt: new Date().toISOString() });
  }
  
  setStorage(STORAGE_KEYS.TIMECARD_EDITS, allEdits);
  
  // Criar log de auditoria
  createAuditLog({
    entity_type: 'TIMECARD_EDIT',
    entity_id: `${edits.employee_id}_${edits.year}_${edits.month}`,
    action: index >= 0 ? 'UPDATE' : 'CREATE',
    details: `Editado cartão ponto: ${edits.manualEdits.length} horários, ${edits.flagOverrides.length} flags`,
    user_id: 'system',
  });
};
```

### Modificações no CartaoPonto.tsx

```typescript
// Carregar edições persistidas ao mudar funcionário/mês
useEffect(() => {
  if (selectedEmployeeId) {
    const edits = getTimecardEdits(
      selectedEmployeeId, 
      currentDate.getFullYear(), 
      currentDate.getMonth() + 1
    );
    
    if (edits) {
      setManualEdits(edits.manualEdits.map(e => ({
        dateObj: e.dateObj,
        field: e.field,
        value: e.value,
        isManual: true
      })));
      setFlagOverrides(edits.flagOverrides.map(o => ({
        dateObj: o.dateObj,
        field: o.field,
        value: o.value
      })));
      setJustificativas(edits.justificativas.map(j => ({
        dateObj: j.dateObj,
        tipo: j.tipo,
        observacao: j.observacao
      })));
    } else {
      setManualEdits([]);
      setFlagOverrides([]);
      setJustificativas([]);
    }
  }
}, [selectedEmployeeId, currentMonth]);

// Função handleSave
const handleSave = () => {
  if (!selectedEmployeeId) return;
  
  saveTimecardEdits({
    employee_id: selectedEmployeeId,
    year: currentDate.getFullYear(),
    month: currentDate.getMonth() + 1,
    manualEdits: manualEdits.map(e => ({
      dateObj: e.dateObj,
      field: e.field,
      value: e.value,
      editedAt: new Date().toISOString()
    })),
    flagOverrides: flagOverrides.map(o => ({
      dateObj: o.dateObj,
      field: o.field,
      value: o.value,
      editedAt: new Date().toISOString()
    })),
    justificativas: justificativas.map(j => ({
      dateObj: j.dateObj,
      tipo: j.tipo,
      observacao: j.observacao,
      createdAt: new Date().toISOString()
    })),
    updatedAt: new Date().toISOString()
  });
  
  toast({
    title: 'Salvo com sucesso',
    description: 'As alterações do cartão ponto foram persistidas.',
  });
};

// Conectar ao botão
<Button onClick={handleSave} variant="default" size="sm">
  <Save className="w-4 h-4" />
</Button>
```

### Modificações no timecardService.ts

```typescript
import { getTimecardEdits } from './databaseService';

export const generateTimecard = (
  employeeId: string,
  year: number,
  month: number
): TimecardResult | null => {
  // ... código existente ...
  
  // Carregar edições manuais
  const timecardEdits = getTimecardEdits(employeeId, year, month);
  
  // Aplicar edições nas linhas
  rows = rows.map(row => {
    let modifiedRow = { ...row };
    
    // Aplicar edições de horário
    if (timecardEdits?.manualEdits) {
      timecardEdits.manualEdits.forEach(edit => {
        if (edit.dateObj === row.dateObj) {
          modifiedRow[edit.field] = edit.value;
        }
      });
    }
    
    // Aplicar overrides de flags
    if (timecardEdits?.flagOverrides) {
      timecardEdits.flagOverrides.forEach(override => {
        if (override.dateObj === row.dateObj) {
          if (override.field === 'isFolga') {
            modifiedRow.folga = override.value;
          }
          // ... outros campos
        }
      });
    }
    
    // Recalcular com os novos valores
    const recalculated = calculateRow(modifiedRow, modifiedRow.cargaDiaria, modifiedRow.tipoExtra);
    
    return { ...modifiedRow, ...recalculated };
  });
  
  // Recalcular resumo
  const summary = calculateMonthSummary(rows);
  
  return { employee, schedule, year, month, rows, summary, horasExtrasConfig };
};
```

## Critérios de Aceite

1. Editar um horário no Cartão Ponto e clicar em Salvar
2. Recarregar a página: a edição deve persistir
3. Abrir o Espelho de Ponto: deve mostrar o horário editado
4. Marcar uma folga que era dia de trabalho: deve refletir no Espelho
5. Adicionar justificativa (Atestado): deve aparecer em ambas as telas

## Riscos e Cuidados

- **Auditoria**: Todas as edições manuais serão rastreadas no AuditLog
- **Conflitos**: Se o mesmo dia tiver punch automático e edição manual, a edição manual prevalece
- **Consistência**: O `calculateRow` será chamado novamente após aplicar edições para garantir cálculos corretos
