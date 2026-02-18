
# Diagnóstico Completo — Reconhecimento Facial Retornando Sempre Negativo

## Causa Raiz Identificada (Confirmada por Evidências)

Foram encontrados **dois problemas encadeados** que juntos causam o reconhecimento falhar 100% das vezes:

### Problema 1 — Mismatch de Enquadramento: Captura vs. Registro (CRÍTICO)

A câmera do Quiosque captura frames com **crop facial automático** (`captureFrame(..., facialCrop=true)`), que recorta:
- 60% da largura central
- 70% da altura, com 15% de offset superior (foca no rosto)

Porém, as **fotos cadastradas no banco** (`foto_base64` na tabela `employees`) são fotos **originais sem esse recorte** — fotos de documentos, fotos do corpo inteiro, ou enquadramentos diferentes.

Quando a IA compara:
- **Imagem 1 (captura):** rosto em close, recortado, bem centrado
- **Imagem 2 (registro):** foto inteira original, sem crop

A IA vê duas imagens com enquadramentos completamente diferentes e retorna: `"clearly different person"` com `match_score: 0`.

**Evidência direta nos logs de rede:**
```
Response: {"success":false,"confidence":0,"message":"The individual in the captured image is clearly different from the individual in the registered image...","match_score":0}
```

### Problema 2 — Prompt da IA exige 90%+ de confiança (AGRAVANTE)

O prompt do `facial-compare` diz explicitamente:
```
"Be strict: 90%+ confidence required to confirm same person."
```

Mesmo que a IA reconheça a mesma pessoa com 85-89% de confiança, ela retorna `same_person: false`. Para reconhecimento facial em quiosque (não em sistema de segurança de alta restrição), 70-75% de confiança já é suficiente e compatível com a Portaria 671.

### Problema 3 — Foto minúscula de Jessica (15KB vs 90-230KB das outras) (SECUNDÁRIO)

A funcionária JESSICA SILVA DE MENEZES tem `foto_base64` de apenas 15.547 bytes — uma imagem muito pequena/de baixa qualidade que prejudica toda a comparação.

---

## Solução Proposta

### Correção 1 — Normalizar fotos do banco com o mesmo crop facial da captura

**Arquivo:** `src/components/kiosk/KioskMode.tsx`

A função `preloadAndProcessPhotos()` já pré-processa as fotos para comparação local — mas a **foto crua** (`emp.foto_base64`) ainda é enviada para a IA sem crop.

Solução: antes de enviar para `compareFacesWithAI`, aplicar o mesmo crop facial na foto registrada usando `captureFrame`-equivalente via Canvas. Criar uma função `normalizeFotoParaIA(base64)` que:
1. Carrega a imagem em um `<canvas>`
2. Aplica o crop 60%×70% (mesmo parâmetros do `captureFrame`)
3. Retorna a imagem como `data:image/jpeg;base64,...`

Isso garante que **ambas as imagens enviadas à IA tenham o mesmo enquadramento**.

### Correção 2 — Reduzir o limiar de confiança da IA de 90% para 70%

**Arquivo:** `supabase/functions/facial-compare/index.ts`

Alterar o prompt de:
```
Be strict: 90%+ confidence required to confirm same person.
```
Para:
```
Be balanced: 70%+ confidence is sufficient to confirm same person.
This is a workplace attendance system, not a high-security application.
Err on the side of acceptance if facial structure matches.
```

E ajustar o threshold de aceitação no retorno:
```ts
// ANTES:
success: result.same_person && result.confidence > 0.65,

// DEPOIS (já estava em 0.65, mas o prompt gerava same_person=false mesmo com match):
// Manter 0.65 mas corrigir o prompt
```

### Correção 3 — Fallback local mais agressivo quando IA falha

**Arquivo:** `src/components/kiosk/KioskMode.tsx`

No `runFacialComparison`, quando a IA retorna `success: false` para **todos** os top 3 candidatos, o sistema cai no fallback local com threshold de `0.68`. Mas dado o mismatch de enquadramento, os scores locais também ficam baixos.

Solução: quando o score local do melhor candidato estiver entre `0.55` e `0.68`, e a IA falhar por timeout/erro (não por "pessoa diferente"), tentar **uma segunda captura com enquadramento diferente** (sem crop, imagem completa) antes de rejeitar.

Alternativamente: **rebaixar o threshold local para `0.60`** temporariamente como medida de alívio, até que as fotos do banco sejam normalizadas.

### Correção 4 — Ferramenta admin: Re-normalizar fotos do banco (RECOMENDADO)

**Arquivo:** `src/pages/config/BiometriaConfig.tsx`

Adicionar botão **"Normalizar Fotos para Biometria"** que:
1. Busca todos funcionários com `facial_enabled = true`
2. Para cada um, carrega `foto_base64`, aplica o crop facial via Canvas
3. Salva a imagem normalizada de volta no banco (`UPDATE employees SET foto_base64 = ?`)
4. Exibe progresso (ex: "Normalizando 12/31...")

Isso resolve permanentemente o mismatch histórico entre fotos antigas e capturas novas.

---

## Ordem de Implementação

| Prioridade | Ação | Arquivo | Impacto |
|---|---|---|---|
| 1 - URGENTE | Reduzir limiar IA de 90% para 70% no prompt | `supabase/functions/facial-compare/index.ts` | Imediato |
| 2 - URGENTE | Normalizar foto do banco antes de enviar à IA | `src/components/kiosk/KioskMode.tsx` | Imediato |
| 3 - MÉDIO | Botão admin para re-normalizar todas as fotos | `src/pages/config/BiometriaConfig.tsx` | Permanente |
| 4 - BAIXO | Ajustar fallback local (threshold 0.60 temporário) | `src/components/kiosk/KioskMode.tsx` | Segurança extra |

---

## O que NÃO será alterado

- Lógica de qualidade da captura (blur, lighting, framing)
- Estrutura de tabelas e RLS
- Fluxo de autenticação e consentimento biométrico
- Edge function em si — apenas o prompt e o threshold interno
