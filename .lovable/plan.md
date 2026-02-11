
# Corrigir Espelho de Ponto para exibir Ferias/Justificativas

## Problema
A Adriana de Jesus tem ferias registradas para todo fevereiro/2026 na tabela `timecard_edits` (campo `justificativas`), porem o Espelho de Ponto ignora essas justificativas e exibe a escala normal (horarios ou "Folga").

**Causa raiz:** O `timecardService.ts` processa apenas `manualEdits` e `flagOverrides` do `timecard_edits`, mas **nao processa `justificativas`**. Portanto os dados de ferias nunca chegam ao Espelho.

## Solucao

### 1. Atualizar `src/services/timecardService.ts`
- Apos aplicar `manualEdits` e `flagOverrides`, processar tambem as `justificativas`
- Para cada dia com justificativa:
  - Adicionar campo `justificativa` (tipo e observacao) ao row
  - Marcar `folga = true` para que faltas nao sejam contabilizadas
  - Zerar os campos de horario (e1, s1, e2, s2, e3, s3) para que nao exiba horarios da escala
- Expandir a interface `TimecardDayRow` com campo opcional `justificativa: { tipo: string; observacao?: string }`

### 2. Atualizar `src/pages/relatorios/Espelho.tsx`
- Na renderizacao das celulas de horario (e1, s1, e2, s2, e3, s3):
  - Se o dia tem `justificativa`, exibir o texto correspondente (ex: "Ferias") em vez de horario ou "Folga"
  - Aplicar fundo especial (roxo para ferias, cinza para outros) na linha
- Na coluna de Normais/Faltas: exibir vazio para dias com justificativa (nao contar como falta)

### 3. Mapeamento de tipos de justificativa para label
- FERIAS -> "Ferias"
- ATESTADO -> "Atestado"
- AFASTAMENTO -> "Afastado"
- LICENCA -> "Licenca"
- FOLGA -> "Folga"

## Detalhes Tecnicos

### Alteracao no `timecardService.ts` (linhas ~100-149)
Adicionar bloco apos `flagOverrides`:
```typescript
if (timecardEdits.justificativas) {
  timecardEdits.justificativas.forEach(just => {
    const rowIdx = rows.findIndex(r => r.dateObj === just.dateObj);
    if (rowIdx >= 0) {
      rows[rowIdx] = {
        ...rows[rowIdx],
        justificativa: { tipo: just.tipo, observacao: just.observacao },
        folga: true,
        e1: '', s1: '', e2: '', s2: '', e3: '', s3: '',
        normais: '', faltas: '', ex50: '', ex70: '', ex100: '',
      };
    }
  });
}
```

### Alteracao no `Espelho.tsx` (renderizacao da tabela)
Na funcao `renderTimeCell`:
```typescript
const justificativa = row.justificativa;
if (justificativa) {
  const label = JUSTIFICATIVA_LABELS[justificativa.tipo] || justificativa.tipo;
  return <span className="text-purple-700 font-medium">{label}</span>;
}
```

Na linha da tabela, aplicar classe condicional para fundo roxo claro quando ha justificativa.

### Interface expandida
Adicionar ao `TimecardDayRow`:
```typescript
justificativa?: { tipo: string; observacao?: string };
```

## Arquivos a modificar
- `src/services/timecardService.ts` - processar justificativas e expandir interface
- `src/pages/relatorios/Espelho.tsx` - renderizar justificativas nas celulas
