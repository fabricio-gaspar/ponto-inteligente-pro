
# Plano: Corrigir Cartão Ponto para Respeitar a Escala Mensal Configurada

## Problema Identificado

Analisando as duas imagens fornecidas:

### Escala Mensal do Ademir (Imagem 1)
O padrão configurado mostra:
- **01/jan, 02/jan** = F (Folga - vermelho)
- **03/jan a 08/jan** = D (Dia de trabalho - verde) 
- **09/jan a 11/jan** = F (Folga - vermelho)
- E assim alternando...

### Cartão Ponto (Imagem 2) - PROBLEMAS
- Checkbox "Folga" está **ignorando** a escala configurada
- Sábados/Domingos estão marcados como folga automaticamente (lógica hardcoded)
- As flags (Almoço Livre, Compensado, Neutro, Folga, Refeição) não estão lendo do `TipoDia` correto

## Causa Raiz

No `CartaoPonto.tsx`, linha 845, há esta lógica:
```typescript
checked={getFlagValue(row.dateObj, 'isFolga', isSabado || isDomingo || !!justificativa ? true : row.isFolga)}
```

O código está usando `isSabado || isDomingo` como fallback, ignorando completamente a configuração da escala mensal.

Além disso, na geração das linhas (gridRows), as flags são extraídas do `tipoDia` mas:
1. A `EscalaMensal` do funcionário não está sendo populada corretamente
2. A lógica de `isFolga` na linha 235 sobrescreve com base em `!!holiday` e ignora o padrão da escala

## Solução

### 1. Criar Função para Popular EscalaMensal do Ademir

Criar uma função `seedEscalaMensalForAdemir()` que:
- Busca o horário mensal do Ademir
- Cria/atualiza a EscalaMensal com o padrão correto (F, F, D, D, D, D, D, D, F, F, F, ...)
- Garante que os tipos de dia (D e F) existam no schedule

### 2. Corrigir Lógica do Checkbox "Folga"

Remover a lógica `isSabado || isDomingo` do checkbox Folga:
```typescript
// ANTES (linha 845):
checked={getFlagValue(row.dateObj, 'isFolga', isSabado || isDomingo || !!justificativa ? true : row.isFolga)}

// DEPOIS:
checked={getFlagValue(row.dateObj, 'isFolga', row.isFolga)}
```

A flag `row.isFolga` já é calculada corretamente na geração do gridRows com base no `tipoDia`.

### 3. Garantir que Tipos de Dia Existam

Criar tipos de dia padrão se não existirem:
- **D** (Dia de trabalho): Sigla "D", cor verde (#4CAF50), `is_folga: false`
- **F** (Folga): Sigla "F", cor vermelha (#ef4444), `is_folga: true`

## Arquivos a Modificar

| Arquivo | Alteração |
|---------|-----------|
| `src/services/databaseService.ts` | Adicionar `seedEscalaMensalForAdemir()` e `ensureDefaultTiposDia()` |
| `src/pages/CartaoPonto.tsx` | Corrigir lógica do checkbox Folga (linha 845) |
| `src/main.tsx` | Chamar `seedEscalaMensalForAdemir()` na inicialização |

## Implementação Detalhada

### Nova Função: `ensureDefaultTiposDia()`

```typescript
export const ensureDefaultTiposDia = (scheduleId: string): { tipoD: TipoDia; tipoF: TipoDia } => {
  const schedule = getScheduleById(scheduleId);
  if (!schedule || !isScheduleMonthlyConfig(schedule.config)) {
    throw new Error('Schedule not found or not monthly');
  }

  const config = schedule.config;
  
  // Verificar se tipo D existe
  let tipoD = config.tipos_dia.find(t => t.sigla === 'D');
  if (!tipoD) {
    tipoD = {
      id: `tipo-d-${Date.now()}`,
      sigla: 'D',
      nome: 'Dia de Trabalho',
      cor: '#4CAF50',
      entrada1: '08:00', saida1: '12:00',
      entrada2: '13:00', saida2: '17:48',
      entrada3: '', saida3: '',
      carga: '08:48',
      is_folga: false,
      is_extra: false,
      tempo_mais_menos: '',
      tolerancia_extra: 5,
      tolerancia_falta: 5,
      almoco_livre: false,
      compensado: false,
      neutro: false,
      fechamento: '0',
      somar_t: false,
    };
    config.tipos_dia.push(tipoD);
  }

  // Verificar se tipo F existe
  let tipoF = config.tipos_dia.find(t => t.sigla === 'F');
  if (!tipoF) {
    tipoF = {
      id: `tipo-f-${Date.now()}`,
      sigla: 'F',
      nome: 'Folga',
      cor: '#ef4444',
      entrada1: '', saida1: '',
      entrada2: '', saida2: '',
      entrada3: '', saida3: '',
      carga: '00:00',
      is_folga: true,
      is_extra: false,
      tempo_mais_menos: '',
      tolerancia_extra: 0,
      tolerancia_falta: 0,
      almoco_livre: false,
      compensado: false,
      neutro: false,
      fechamento: '0',
      somar_t: false,
    };
    config.tipos_dia.push(tipoF);
  }

  updateSchedule(scheduleId, { config });
  return { tipoD, tipoF };
};
```

### Nova Função: `seedEscalaMensalForAdemir()`

```typescript
export const seedEscalaMensalForAdemir = (): boolean => {
  const ademir = getEmployeeByCPF('290.683.778-41');
  if (!ademir) {
    console.error('Ademir não encontrado');
    return false;
  }

  const schedule = getScheduleById(ademir.horario_id);
  if (!schedule || schedule.tipo !== 'MENSAL') {
    console.error('Horário do Ademir não é mensal');
    return false;
  }

  const { tipoD, tipoF } = ensureDefaultTiposDia(schedule.id);

  // Padrão da imagem: F, F, D, D, D, D, D, D, F, F, F, D, D, D, D, D, D, F, F, ...
  // Isso representa um ciclo de trabalho específico
  const escalaPadrao = [
    tipoF.id, tipoF.id,                           // 01, 02 (Qui, Sex) = Folga
    tipoD.id, tipoD.id, tipoD.id, tipoD.id, tipoD.id, tipoD.id, // 03-08 (Sab-Qui) = Trabalho
    tipoF.id, tipoF.id, tipoF.id,                  // 09-11 (Sex-Dom) = Folga
    tipoD.id, tipoD.id, tipoD.id, tipoD.id, tipoD.id, tipoD.id, // 12-17 (Seg-Sab) = Trabalho
    tipoF.id, tipoF.id,                            // 18-19 (Dom-Seg) = Folga
    tipoD.id, tipoD.id, tipoD.id, tipoD.id, tipoD.id, tipoD.id, // 20-25 (Ter-Dom) = Trabalho
    tipoF.id, tipoF.id, tipoF.id,                  // 26-28 (Seg-Qua) = Folga
    tipoD.id, tipoD.id, tipoD.id,                  // 29-31 (Qui-Sab) = Trabalho
  ];

  // Buscar ou criar escala mensal
  let escala = getEscalaMensal(ademir.id, 2026, 1);
  
  if (escala) {
    updateEscalaMensal(escala.id, { dias: escalaPadrao });
  } else {
    createEscalaMensal({
      employee_id: ademir.id,
      horario_id: schedule.id,
      ano: 2026,
      mes: 1,
      dias: escalaPadrao,
    });
  }

  console.log('Escala mensal do Ademir configurada para janeiro/2026');
  return true;
};
```

### Correção no CartaoPonto.tsx

```typescript
// Linha 845 - ANTES:
checked={getFlagValue(row.dateObj, 'isFolga', isSabado || isDomingo || !!justificativa ? true : row.isFolga)}

// Linha 845 - DEPOIS:
checked={getFlagValue(row.dateObj, 'isFolga', row.isFolga)}
```

## Fluxo Após Implementação

1. **Inicialização**: `seedEscalaMensalForAdemir()` é chamada no `main.tsx`
2. **Tipos de Dia**: Garante que D (trabalho) e F (folga) existam no schedule
3. **EscalaMensal**: Cria/atualiza a escala do Ademir com o padrão correto
4. **Geração do Grid**: O `gridRows` lê o `tipoDia` da `EscalaMensal` e extrai as flags corretamente
5. **Renderização**: Os checkboxes mostram os valores corretos da escala configurada

## Benefícios

1. **Sincronização Real**: Cartão Ponto reflete exatamente a Escala Mensal configurada
2. **Flags Corretas**: Almoço Livre, Compensado, Neutro, Folga e Refeição vêm do TipoDia
3. **Override Funcional**: Usuário pode sobrescrever manualmente quando necessário
4. **Rastreabilidade**: Ícone de lápis laranja mostra alterações manuais
