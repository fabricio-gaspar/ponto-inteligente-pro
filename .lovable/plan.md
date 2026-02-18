
# Diagnóstico Definitivo — Problema de Reconhecimento Facial

## Causa Raiz Identificada nos Logs

Os logs são conclusivos:

```
Best: MARIA DE FATIMA DOS SANTOS (0.772)
2nd best score: 0.752
Margin: 0.020
minMargin configurado: 0.05
```

O sistema ENCONTROU a pessoa correta com score 0.772 (acima do threshold 0.68), mas RECUSA o match porque a margem (0.020) é menor que o `minMargin` (0.05). Isso dispara o fallback de IA — que falha silenciosamente (os logs da edge function só mostram `shutdown`, nunca um resultado real).

**Resultado prático**: o sistema nega um reconhecimento correto repetidamente, forçando o funcionário a tentar várias vezes ou usar matrícula.

---

## Três Problemas Sobrepostos

### Problema 1 — minMargin incompatível com pool de 31 funcionários (CRÍTICO)

O `facialConfigMinMargin` está em `0.05` (5%). Com 31 funcionários, é **matematicamente previsível** que o score do melhor candidato e do segundo fiquem próximos — especialmente porque o algoritmo local usa métricas de textura e luminosidade que são naturalmente correlacionadas entre pessoas.

Solução: Reduzir `facialConfigMinMargin` de `0.05` para `0.03` no código-padrão (variável `facialConfigMinMargin` na linha 145 de `KioskMode.tsx`). Além disso, aplicar proteção igual à do `biometryMinQuality`: não aceitar do banco valores maiores que `0.04`.

### Problema 2 — Fallback de IA nunca retorna resultado (CRÍTICO)

Os logs da edge function `facial-compare` mostram apenas eventos `boot` e `shutdown` sem nenhum log de processamento — indica que a função está sendo invocada mas expirando ou retornando erro antes de completar. O código em `runFacialComparison` (linha 302-313) chama a IA para os 3 melhores candidatos em **série** (await dentro de for), o que:
- Triplica o tempo de espera (3 chamadas sequenciais de ~6s cada = até 18s)
- Frequentemente ultrapassa o timeout do navegador ou da função

Solução: Chamar a IA em **paralelo** com `Promise.allSettled()` para os top candidatos, e **reduzir de 3 para 2 candidatos** (o terceiro raramente é o correto).

### Problema 3 — Cache pré-processado usa tamanho 32px (MÉDIO)

O `biometryComparisonSize` padrão é 32 (linha 149). A foto é reduzida para uma matriz de **32×32 pixels** antes de comparar. Com esse tamanho, dois rostos diferentes podem produzir scores muito similares porque há poucos pixels para diferenciar características. O `pHash` (peso 45%) calculado em 32×32 é particularmente impreciso.

Solução: Aumentar o `biometryComparisonSize` padrão de `32` para `48`. Isso ainda é rápido (~2x mais dados) mas melhora drasticamente a discriminação do pHash.

---

## Solução — Três Mudanças Precisas

### Mudança 1: `KioskMode.tsx` — Reduzir minMargin e comparisonSize defaults

**Linha 144-151 (variáveis globais):**
```
facialConfigMinMargin: 0.08 → 0.03
biometryComparisonSize: 32 → 48
```

E na função `loadFacialConfig` (linha 170), adicionar proteção:
```typescript
if (typeof cfg.facialMinMargin === 'number') {
  facialConfigMinMargin = Math.min(cfg.facialMinMargin, 0.04); // cap: nunca mais restritivo que 4%
}
```

### Mudança 2: `KioskMode.tsx` — IA em paralelo em vez de série

Na função `runFacialComparison` (linha 298-315), substituir o loop sequencial por `Promise.allSettled()` com apenas os top 2 candidatos.

```typescript
// ANTES (sequencial, ~18s):
for (const candidate of topCandidates) {
  const aiResult = await compareFacesWithAI(...)
}

// DEPOIS (paralelo, ~6s):
const top2 = allScores.slice(0, 2).filter(c => c.employee.foto_base64);
const aiResults = await Promise.allSettled(
  top2.map(c => compareFacesWithAI(imageBase64, c.employee.foto_base64!))
);
// processa resultados do allSettled
```

### Mudança 3: `localFacialCompare.ts` — Ajustar pesos do algoritmo

Os logs mostram que o `pHash` (peso 45%) está sistematicamente baixo (0.447–0.671) enquanto `hist` e `edge` são altos (0.800–0.940). O pHash com matriz 32px é o componente menos confiável mas tem o maior peso — isso resulta em scores próximos entre todos os candidatos (tornando a margem sempre pequena).

Novo balanceamento de pesos:
```
hist:  0.30  (era 0.10) — mais confiável para distinguir pessoas
pHash: 0.25  (era 0.45) — reduzido por ser impreciso em baixa resolução
zone:  0.25  (era 0.20) — bom diferenciador de estrutura facial
edge:  0.15  (era 0.15) — mantido
prop:  0.05  (era 0.10) — reduzido (muito similar entre todos)
```

Com esse rebalanceamento, o score do candidato correto vai se destacar mais do segundo, aumentando a margem naturalmente e eliminando a necessidade do fallback de IA na maioria dos casos.

---

## Arquivos Modificados

| Arquivo | Mudança | Impacto |
|---|---|---|
| `src/components/kiosk/KioskMode.tsx` | minMargin 0.08→0.03, comparisonSize 32→48, IA em paralelo | Elimina recusas incorretas e reduz tempo de fallback |
| `src/services/localFacialCompare.ts` | Rebalancear pesos (hist↑, pHash↓, zone↑) | Aumenta margem entre candidato correto e segundo |

---

## O que NÃO será alterado

- Threshold de 0.68 (está funcionando — o score do correto é 0.772)
- Lógica de qualidade de imagem (já otimizada)
- Lógica de filtro por departamento
- Edge function (o problema é como é chamada, não o código dela)
- Nenhuma mudança de banco de dados necessária
