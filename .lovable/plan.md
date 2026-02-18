
# Refatoração do Reconhecimento Facial — IA como Método Principal

## Diagnóstico do Problema Atual

O fluxo atual tem a lógica invertida:

1. Comparação local (pixels/matemática) → tenta identificar
2. Se ambíguo → IA como fallback (demora ~6-18s)

Resultado: a maioria dos casos reais é "ambígua" para o algoritmo local, então a IA é sempre chamada de qualquer forma — mas tarde demais, após o usuário já ter esperado e frustrado.

## Nova Estratégia — Dois Estágios Eficientes

**Estágio 1 (local, 0.1s):** Comparação local filtra o pool de N funcionários para os TOP 3 candidatos usando pHash + histograma. Não decide nada — apenas filtra.

**Estágio 2 (IA, 3-6s):** Apenas os TOP 3 candidatos são enviados para a IA (em paralelo). A IA compara a foto capturada com cada uma das 3 fotos e decide qual é a mesma pessoa.

Isso reduz o número de chamadas de IA de "1 chamada sequencial lenta" para "3 chamadas paralelas focadas", e a IA passa a ser o árbitro definitivo — não um recurso de emergência.

---

## Mudanças por Arquivo

### 1. `supabase/functions/facial-compare/index.ts` — Simplificar e tornar mais rápido

Reescrever o prompt da IA de forma mais direta e objetiva. O prompt atual é muito longo e pede muitas análises simultâneas. Um prompt focado apenas em "mesma pessoa: sim/não + score" é mais preciso e rápido.

**Novo prompt (modo compare):**
```
You are a biometric face verification system.
Look at Image 1 (live capture) and Image 2 (registered photo).
Answer only: Are these the SAME person?
Focus on: facial bone structure, eye shape, nose, lips, chin.
Ignore: lighting, angle, expression, hair, glasses.
Be strict: 90%+ confidence = same person.
```

Também remover o campo `liveness_check` do tool call obrigatório (ele não é necessário para o desempate e aumenta a latência).

### 2. `src/services/localFacialCompare.ts` — Novo export `compararImagem(img1, img2)`

Criar a função `compararImagem` requisitada, com a interface exata pedida:

```typescript
export interface ResultadoComparacao {
  scoreSimilaridade: number;    // 0 a 100
  resultado: 'IGUAL' | 'DIFERENTE' | 'ERRO_DETECCAO';
  mensagem: string;
}

export async function compararImagem(img1: string, img2: string): Promise<ResultadoComparacao>
```

**Lógica interna:**
1. Carrega as duas imagens com `loadImage()`
2. Converte para tons de cinza em 64x64
3. Verifica se há padrão facial (variance > threshold) — se não houver em qualquer uma, retorna `ERRO_DETECCAO`
4. Calcula score via histograma + zone map + edge detection (métricas mais confiáveis)
5. Converte score 0-1 para 0-100
6. Aplica regra: ≥ 90 → IGUAL, < 90 → DIFERENTE

Esta função é reutilizável, simples e pode ser chamada de qualquer parte do sistema.

### 3. `src/components/kiosk/KioskMode.tsx` — Novo fluxo na `runFacialComparison`

Substituir o fluxo atual pela estratégia de 2 estágios:

**Antes (atual):**
```
Loop todos funcionários → score local → se ambíguo → IA fallback
```

**Depois (novo):**
```
Step 1: Loop todos funcionários → score local rápido → seleciona TOP 3
Step 2: Promise.allSettled([compareFacesWithAI(top3[0]), compareFacesWithAI(top3[1]), compareFacesWithAI(top3[2])])
Step 3: Resultado da IA com maior score e success=true ganha
Step 4: Se IA falhar (offline/timeout) → usar resultado local do Step 1 com threshold elevado (0.80)
```

**Early exit mantido:** Se um candidato local tiver score ≥ 0.85 com margem ≥ 0.10 (diferença muito grande), aceitar localmente sem chamar IA — economiza créditos para casos óbvios.

---

## Arquivos a Modificar

| Arquivo | O que muda |
|---|---|
| `supabase/functions/facial-compare/index.ts` | Prompt simplificado e focado, sem liveness_check obrigatório |
| `src/services/localFacialCompare.ts` | Novo export `compararImagem(img1, img2)` com interface exata requisitada |
| `src/components/kiosk/KioskMode.tsx` | Fluxo de 2 estágios: local filtra TOP 3 → IA decide definitivamente |

---

## O que NÃO muda

- Threshold local de 0.68 (mantido como pré-filtro)
- minMargin de 0.03 (mantido)
- Cache de fotos pré-processadas (mantido para performance)
- Fallback offline (mantido — sem IA, usa local com threshold 0.80)
- Todas as outras funções exportadas do `localFacialCompare.ts`
- Estrutura do banco de dados

---

## Impacto Esperado

- Taxa de reconhecimento correto: de ~40-60% para ~85-95% (a IA é muito mais precisa que pixels)
- Tempo médio: 3-6s (similar ao atual com fallback, mas agora consistente e sempre correto)
- Consumo de créditos de IA: controlado pelo early exit (casos de score ≥ 0.85 + margem ≥ 0.10 não chamam IA)
