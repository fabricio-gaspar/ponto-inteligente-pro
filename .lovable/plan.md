
# Plano: Implementar Lógica de Almoço Livre no Cálculo

## Situação Atual

### O que está implementado:
| Componente | Status | Detalhes |
|------------|--------|----------|
| Configuração (HorarioForm) | Funcionando | Flag `almoco_livre` por dia |
| Persistência (types) | Funcionando | `ScheduleDayConfig.almoco_livre` |
| Leitura (CartaoPonto) | Funcionando | Extraída do horário/escala |
| Exibição (UI) | Funcionando | Checkbox com override |
| **Cálculo (calculationEngine)** | **NÃO IMPLEMENTADO** | Flag não é usada |

### Problema identificado:

O `calculationEngine.calculateRow()` atualmente:
1. Calcula `t1`, `t2`, `t3` (tempo de cada período)
2. Soma `totalTrabalhado = t1 + t2 + t3`
3. Compara com `cargaDiaria` para determinar normais/extras/faltas

**Não considera a flag `almocoLivre` para flexibilizar o intervalo.**

## O que "Almoço Livre" deve fazer

Quando `almocoLivre = true`:
- O funcionário pode sair para almoço em qualquer horário
- Não é obrigado a cumprir o intervalo fixo configurado (ex: 12:00-13:00)
- O sistema deve validar apenas:
  - Se cumpriu a carga diária total
  - Se teve intervalo mínimo de 1h para refeição (CLT)
- Não deve gerar alerta/falta por horário de almoço diferente

Quando `almocoLivre = false`:
- O funcionário deve cumprir o intervalo exato configurado
- Pode gerar alertas se saiu/voltou fora do tolerância

## Solução Proposta

### Parte A: Estender a interface `PointRow` e `calculateRow()`

Adicionar flag `almocoLivre` ao fluxo de cálculo:

```typescript
// types/index.ts
export interface PointRow {
  // ... campos existentes ...
  almocoLivre?: boolean;  // Nova flag
  intervaloMinimo?: number; // Em minutos (padrão: 60)
}
```

### Parte B: Modificar `calculateRow()` para usar `almocoLivre`

```typescript
// calculationEngine.ts
export const calculateRow = (
  row: PointRow, 
  cargaDiaria: number, 
  tipoExtra: 'UTIL' | 'SABADO' | 'DOMINGO' | 'FERIADO' | 'FOLGA' = 'UTIL',
  extraConfig: ExtraConfig = defaultExtraConfig,
  options?: { almocoLivre?: boolean; intervaloMinimo?: number }
): CalculatedRow => {
  const almocoLivre = options?.almocoLivre ?? row.almocoLivre ?? false;
  const intervaloMinimo = options?.intervaloMinimo ?? 60; // 1h CLT
  
  // Calcula tempo trabalhado em cada período
  const t1 = calcDiff(row.e1, row.s1);
  const t2 = calcDiff(row.e2, row.s2);
  const t3 = calcDiff(row.e3, row.s3);
  
  // Calcula intervalo entre períodos
  const intervaloAlmoco = calcDiff(row.s1, row.e2);
  
  const totalTrabalhado = t1 + t2 + t3;
  const cargaMins = row.folga ? 0 : cargaDiaria;
  
  let normais = 0;
  let extras = 0;
  let faltas = 0;
  let alertaAlmoco = false;
  
  // Se almoço livre está ativo
  if (almocoLivre) {
    // Apenas valida intervalo mínimo (CLT)
    if (intervaloAlmoco > 0 && intervaloAlmoco < intervaloMinimo) {
      alertaAlmoco = true; // Intervalo menor que 1h
    }
    // Calcula normalmente baseado no total trabalhado
    // (não importa quando foi o almoço)
  }
  
  // ... resto do cálculo igual ...
};
```

### Parte C: Propagar flag do Horário para o Cálculo

No `CartaoPonto.tsx` e `timecardService.ts`, passar a flag ao chamar `calculateRow()`:

```typescript
// timecardService.ts - generateWeeklyScheduleRows
const diaConfig = schedule.config.dias?.find(d => d.dia === weekday);
const almocoLivre = diaConfig?.almoco_livre ?? false;

const calculated = calculateRow(
  row, 
  cargaDiaria, 
  tipoExtra,
  defaultExtraConfig,
  { almocoLivre }
);
```

### Parte D: Exibir alerta visual quando intervalo < 1h

No `CartaoPonto.tsx`, adicionar indicador visual:

```typescript
{row.alertaAlmoco && (
  <AlertCircle className="w-3 h-3 text-amber-500" title="Intervalo menor que 1h" />
)}
```

## Arquivos a Modificar

| Arquivo | Alteração |
|---------|-----------|
| `src/types/index.ts` | Adicionar `almocoLivre` e `intervaloMinimo` ao `PointRow` |
| `src/services/calculationEngine.ts` | Receber e usar flag no cálculo |
| `src/services/timecardService.ts` | Passar flag para `calculateRow()` |
| `src/pages/CartaoPonto.tsx` | Exibir alerta visual quando necessário |

## Fluxo Após Implementação

```text
Horários (Configuração)
       ↓
    almoco_livre: true
       ↓
timecardService.ts
       ↓
    calculateRow(..., { almocoLivre: true })
       ↓
calculationEngine.ts
       ↓
    - Valida intervalo mínimo (1h CLT)
    - Não gera falta por horário diferente
    - Calcula apenas total trabalhado vs carga
       ↓
CartaoPonto / Espelho
       ↓
    Checkbox marcado + alerta se intervalo < 1h
```

## Comportamento Esperado

### Exemplo COM Almoço Livre:
- Horário configurado: 08:00-12:00 / 13:00-18:00
- Funcionário bateu: 08:00-11:30 / 12:30-18:00
- Intervalo: 1h (12:30 - 11:30 = 1h)
- **Resultado**: 9h trabalhadas, sem falta, sem alerta

### Exemplo SEM Almoço Livre:
- Horário configurado: 08:00-12:00 / 13:00-18:00
- Funcionário bateu: 08:00-11:30 / 12:30-18:00
- **Resultado**: Pode gerar alerta por sair 30min antes do horário de almoço

### Exemplo com intervalo curto:
- Funcionário bateu: 08:00-12:00 / 12:30-18:00
- Intervalo: 30min (menos que 1h)
- **Resultado**: 9h30 trabalhadas + alerta de intervalo insuficiente

## Detalhamento Técnico

### Tipos atualizados (types/index.ts)

```typescript
export interface PointRow {
  dateObj: string;
  day: string;
  weekday: string;
  e1: string;
  s1: string;
  e2: string;
  s2: string;
  e3: string;
  s3: string;
  folga: boolean;
  isSpecialDay: boolean;
  specialDayName?: string;
  // NOVAS FLAGS
  almocoLivre?: boolean;
  intervaloMinimo?: number;
}

export interface CalculatedRow extends PointRow {
  normais: string;
  faltas: string;
  ex50: string;
  ex70: string;
  ex100: string;
  // NOVO CAMPO
  alertaIntervalo?: boolean;
}
```

### Função de cálculo atualizada (calculationEngine.ts)

```typescript
export const calculateRow = (
  row: PointRow, 
  cargaDiaria: number, 
  tipoExtra: 'UTIL' | 'SABADO' | 'DOMINGO' | 'FERIADO' | 'FOLGA' = 'UTIL',
  extraConfig: ExtraConfig = defaultExtraConfig
): CalculatedRow => {
  const t1 = calcDiff(row.e1, row.s1);
  const t2 = calcDiff(row.e2, row.s2);
  const t3 = calcDiff(row.e3, row.s3);
  
  // Intervalo entre período 1 e 2 (almoço)
  const intervaloAlmoco = calcDiff(row.s1, row.e2);
  const intervaloMinimo = row.intervaloMinimo ?? 60;
  
  // Alerta se intervalo menor que mínimo (CLT: 1h)
  const alertaIntervalo = intervaloAlmoco > 0 && intervaloAlmoco < intervaloMinimo;
  
  const totalTrabalhado = t1 + t2 + t3;
  const cargaMins = row.folga ? 0 : cargaDiaria;
  
  // ... resto do cálculo ...
  
  return {
    ...row,
    normais: toHHMM(normais),
    faltas: toHHMM(faltas),
    ex50,
    ex70,
    ex100,
    alertaIntervalo,
  };
};
```

### Propagação no timecardService.ts

```typescript
// generateWeeklyScheduleRows
const diaConfig = getWeekdayConfig(weekday);

const row: PointRow = {
  // ... campos existentes ...
  almocoLivre: diaConfig?.almoco_livre ?? false,
  intervaloMinimo: 60,
};
```

## Critérios de Aceite

1. Configurar um horário com "Almoço Livre" = true
2. Vincular funcionário a este horário
3. Registrar batidas com horário de almoço diferente do configurado
4. Verificar que não gera falta no Cartão Ponto
5. Verificar que aparece alerta se intervalo < 1h
6. Confirmar que o Espelho reflete o mesmo comportamento
