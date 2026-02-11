
## Corrigir Cartao Ponto - Folgas da Escala Mensal nao Aparecem

### Causa Raiz

O problema tem duas causas:

**1. Tipos de Dia salvos no schedule errado**

A Escala Mensal permite selecionar diferentes schedules por empresa. Os tipos de dia (FOLGA, DIA TRABALHADO) foram criados no schedule `998fead5`, mas o funcionario Fabricio Gaspar esta vinculado ao schedule `a2a7422e`. A escala mensal dele (`escalas_mensais`) aponta para `a2a7422e`, cujo `config.tipos_dia` esta **vazio** (`[]`).

Quando o Cartao Ponto tenta resolver o tipo de cada dia, faz:
```
tipoDia = monthlyConfig.tipos_dia.find(t => t.id === tipoId)
```
Como `tipos_dia` esta vazio, `tipoDia` e sempre `undefined`, e `isFolga` e sempre `false`.

**2. O tipo "FOLGA" esta com `is_folga: false`**

O tipo de dia "FOLGA" (id: `tipo-1770762648953-aibgya3ta`) no banco esta com `is_folga: false`. Mesmo que a busca funcionasse, a folga nao seria marcada.

### Solucao

#### Arquivo 1: `src/pages/CartaoPonto.tsx`

Na logica `gridRows` (linha 138), ao resolver o `tipoDia`, buscar tambem nos tipos de dia de **todos os schedules MENSAL da mesma empresa** do funcionario, nao apenas no schedule atribuido ao funcionario.

Mudancas:
- No `loadData` (useEffect), carregar todos os schedules MENSAL da empresa do funcionario
- Armazenar num novo estado `allMonthlyTiposDia` 
- No `gridRows`, usar fallback: `monthlyConfig.tipos_dia.find(t => t.id === tipoId) || allMonthlyTiposDia.find(t => t.id === tipoId)`

#### Arquivo 2: `src/services/timecardService.ts`

Aplicar a mesma correcao na funcao `generateMonthlyScheduleRows` (linha 190):
- Receber ou buscar todos os schedules MENSAL da empresa
- Usar fallback ao resolver `tipoDia`

#### Correcao de dados (unica vez)

Executar SQL para corrigir os dois problemas no banco:

1. **Copiar os tipos de dia** do schedule `998fead5` para o schedule `a2a7422e` (o que o funcionario realmente usa)
2. **Corrigir `is_folga`** do tipo "FOLGA" para `true`

### Secao Tecnica

**CartaoPonto.tsx - Novo estado e carregamento:**
```typescript
const [allMonthlyTiposDia, setAllMonthlyTiposDia] = useState<TipoDia[]>([]);

// No loadData:
if (sch && isScheduleMonthlyConfig(sch.config)) {
  // Buscar todos schedules MENSAL da empresa para fallback de tipos
  const allSchedules = await getSchedulesByCompany(emp.empresa_id);
  const allTipos: TipoDia[] = [];
  allSchedules.filter(s => s.tipo === 'MENSAL').forEach(s => {
    if (isScheduleMonthlyConfig(s.config)) {
      s.config.tipos_dia.forEach(t => {
        if (!allTipos.find(x => x.id === t.id)) allTipos.push(t);
      });
    }
  });
  setAllMonthlyTiposDia(allTipos);
}
```

**CartaoPonto.tsx - Resolver tipoDia com fallback (linha 138):**
```typescript
const tipoDia = monthlyConfig.tipos_dia?.find(t => t.id === tipoId) 
  || allMonthlyTiposDia.find(t => t.id === tipoId);
```

**timecardService.ts - Mesma logica de fallback:**
```typescript
// Buscar todos schedules MENSAL da empresa
const allSchedules = await getSchedulesByCompany(employee.empresa_id);
const allTipos: TipoDia[] = [];
allSchedules.filter(s => s.tipo === 'MENSAL').forEach(s => {
  if (isScheduleMonthlyConfig(s.config)) {
    s.config.tipos_dia.forEach(t => {
      if (!allTipos.find(x => x.id === t.id)) allTipos.push(t);
    });
  }
});

// Na resolucao:
const tipoDia = monthlyConfig.tipos_dia?.find(t => t.id === tipoId) 
  || allTipos.find(t => t.id === tipoId);
```

**databaseService.ts - Nova funcao:**
```typescript
export const getSchedulesByCompany = async (empresaId: string): Promise<Schedule[]> => {
  const { data } = await supabase.from('schedules').select('*').eq('empresa_id', empresaId);
  return (data || []) as Schedule[];
};
```

**Migracao SQL para corrigir dados existentes:**
- Copiar `tipos_dia` do schedule `998fead5` para o `a2a7422e`
- Atualizar `is_folga: true` no tipo FOLGA

### Resultado Esperado

Apos a correcao, o Cartao Ponto do Fabricio Gaspar mostrara:
- Dias marcados como "D.F" (FOLGA) com checkbox Folga marcado e fundo diferenciado
- Dias marcados como "DIA" (DIA TRABALHADO) como dias uteis normais
- As flags (Almoco Livre, Compensado, Neutro, Folga, Refeicao) refletindo a configuracao de cada tipo de dia
