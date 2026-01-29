
# Plano: Flags do Cartão Ponto Respondendo à Configuração da Escala

## Problema Atual

As colunas "Almoço Livre", "Compensado", "Neutro", "Folga" e "Refeição" no Cartão Ponto estão com valores fixos (hardcoded) em vez de responder às configurações definidas nos menus de Horários e Escala Mensal.

## Estrutura de Dados Existente

### Escala Mensal (TipoDia)
Cada tipo de dia já possui os campos:
- `almoco_livre: boolean`
- `compensado: boolean`
- `neutro: boolean`
- `is_folga: boolean`
- `somar_t: boolean` (pode ser usado para Refeição)

### Escala Semanal/Cíclica (ScheduleDayConfig)
Cada dia da semana tem:
- `almoco_livre: boolean`
- `compensado: boolean`
- `neutro: boolean`
- `is_extra: boolean`
- `somar_t: boolean`

## Solução Proposta

### 1. Correção da Lógica de Flags

Modificar o `CartaoPonto.tsx` para ler as flags da configuração correta:

**Para Escala Mensal:**
```typescript
const tipoDia = monthlyConfig.tipos_dia?.find(t => t.id === tipoId);

return {
  ...calculated,
  almocoLivre: tipoDia?.almoco_livre ?? false,
  compensado: tipoDia?.compensado ?? false,
  neutro: tipoDia?.neutro ?? false,
  isFolga: tipoDia?.is_folga || !!holiday,
  refeicao: tipoDia?.somar_t ?? false,
};
```

**Para Escala Semanal:**
```typescript
const diaConfig = schedule?.config?.dias?.find(d => d.dia === weekday);

return {
  ...calculated,
  almocoLivre: diaConfig?.almoco_livre ?? false,
  compensado: diaConfig?.compensado ?? false,
  neutro: diaConfig?.neutro ?? false,
  isFolga: diaConfig?.is_extra || !!holiday,
  refeicao: diaConfig?.somar_t ?? false,
};
```

### 2. Sistema de Overrides (Correções Manuais)

Criar um estado para armazenar alterações manuais nas flags:

```typescript
interface FlagOverride {
  dateObj: string;
  field: 'almocoLivre' | 'compensado' | 'neutro' | 'isFolga' | 'refeicao';
  value: boolean;
}

const [flagOverrides, setFlagOverrides] = useState<FlagOverride[]>([]);
```

### 3. Checkboxes Interativos

Transformar os checkboxes em interativos para permitir correções:

```typescript
<Checkbox 
  checked={getFlagValue(row.dateObj, 'almocoLivre', row.almocoLivre)}
  onCheckedChange={(checked) => setFlagOverride(row.dateObj, 'almocoLivre', checked)}
/>
```

### 4. Indicador Visual de Override

Mostrar quando uma flag foi alterada manualmente (similar ao ícone de lápis vermelho nos horários):

```typescript
{isFlagOverridden(row.dateObj, 'almocoLivre') && (
  <PenLine className="w-2.5 h-2.5 text-orange-500 absolute -top-1 -right-1" />
)}
```

## Mudanças Técnicas

### Arquivo: `src/pages/CartaoPonto.tsx`

1. **Adicionar novo estado para overrides de flags:**
```typescript
const [flagOverrides, setFlagOverrides] = useState<FlagOverride[]>([]);
```

2. **Criar funções auxiliares:**
```typescript
const getFlagValue = (dateObj: string, field: string, defaultValue: boolean) => {
  const override = flagOverrides.find(o => o.dateObj === dateObj && o.field === field);
  return override !== undefined ? override.value : defaultValue;
};

const setFlagOverride = (dateObj: string, field: string, value: boolean) => {
  setFlagOverrides(prev => {
    const filtered = prev.filter(o => !(o.dateObj === dateObj && o.field === field));
    return [...filtered, { dateObj, field, value }];
  });
};

const isFlagOverridden = (dateObj: string, field: string) => {
  return flagOverrides.some(o => o.dateObj === dateObj && o.field === field);
};
```

3. **Corrigir geração de linhas para Escala Mensal (linhas ~210-268):**
   - Buscar `tipoDia` corretamente
   - Extrair flags do `tipoDia` em vez de valores hardcoded

4. **Corrigir geração de linhas para Escala Semanal (linhas ~270-340):**
   - Buscar `diaConfig` pelo dia da semana
   - Extrair flags do `diaConfig`

5. **Tornar checkboxes interativos (linhas ~756-779):**
   - Adicionar `onCheckedChange` em cada checkbox
   - Usar `getFlagValue` para determinar o valor
   - Adicionar indicador visual de override

## Fluxo do Usuário

1. **Visualização Inicial**: Checkboxes refletem a configuração da escala (Horários/Escala Mensal)
2. **Correção Manual**: Usuário clica em um checkbox para alterar o valor daquele dia específico
3. **Feedback Visual**: Checkbox com override mostra indicador (ícone de lápis pequeno)
4. **Persistência**: Overrides são salvos no estado (futuro: localStorage ou banco)

## Exemplo Visual

| Data | Almoço Livre | Compensado | Neutro | Folga | Refeição |
|------|--------------|------------|--------|-------|----------|
| 02/01 Qui | [x] (escala) | [ ] | [ ] | [ ] | [ ] |
| 03/01 Sex | [x] (escala) | [x]🖊️ | [ ] | [ ] | [ ] |
| 04/01 Sab | [ ] | [ ] | [ ] | [x] (escala) | [ ] |
| 05/01 Dom | [ ] | [ ] | [ ] | [x] (escala) | [ ] |

## Arquivos a Modificar

| Arquivo | Alteração |
|---------|-----------|
| `src/pages/CartaoPonto.tsx` | Corrigir lógica de flags e tornar checkboxes interativos |

## Benefícios

1. **Consistência**: Flags refletem configuração real da escala
2. **Flexibilidade**: Permite correções pontuais quando necessário
3. **Rastreabilidade**: Indicador visual mostra o que foi alterado manualmente
4. **Centralização**: Configuração principal fica nos menus de Horários/Escala Mensal
