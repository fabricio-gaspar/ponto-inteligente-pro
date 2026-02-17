

## Melhorar Algoritmo de Reconhecimento Facial para Eliminar Falsos Positivos

### Problema Raiz

O algoritmo atual de comparacao facial local usa metricas **genericas de imagem** (histograma de brilho, hash perceptual simples, mapa de zonas) que **nao sao especificas para rostos**. Isso significa que duas pessoas diferentes com tom de pele, iluminacao ou fundo similares podem ter scores muito proximos, causando troca de identidade (Fabricio identificado como Adjania).

O pHash atual e extremamente basico: apenas compara cada pixel com a media global. Isso nao captura **estrutura facial** real.

### Solucao: 3 Melhorias Complementares

#### 1. DCT-pHash (Hash Perceptual com Transformada de Cosseno Discreto)

Substituir o pHash simples (media global) por um baseado em DCT, que e o padrao da industria para hashing perceptual. O DCT captura **frequencias estruturais** da imagem, nao apenas brilho medio, tornando-o muito mais discriminativo entre rostos diferentes.

**Arquivo:** `src/services/localFacialCompare.ts`

- Implementar funcao `computeDCT` (Transformada de Cosseno Discreto 2D)
- Novo `computePHashDCT` que usa os coeficientes de baixa frequencia do DCT
- Isso transforma o hash de "pixel acima/abaixo da media" para "padrao estrutural da imagem"

#### 2. Foco na Regiao Facial (Face Crop)

Adicionar uma funcao que recorta o centro da imagem (60% central) antes de processar. Isso reduz drasticamente a influencia do fundo e roupas no score.

**Arquivo:** `src/services/localFacialCompare.ts`

- Nova funcao `cropFaceRegion` que extrai os 60% centrais da imagem em grayscale
- Aplicar o crop antes de calcular pHash e zone map
- O histograma e edge map continuam usando a imagem completa para contexto

#### 3. Gradiente Horizontal/Vertical (Structural Signature)

Adicionar uma nova metrica que calcula o perfil medio de gradientes horizontais e verticais. Isso captura a **silhueta facial unica** de cada pessoa (formato do rosto, posicao dos olhos/nariz/boca).

**Arquivo:** `src/services/localFacialCompare.ts`

- Nova funcao `computeGradientProfile` que gera assinatura de gradiente H/V
- Nova funcao `compareGradientProfiles` para comparar assinaturas
- Adicionar ao PreProcessedData e aos pesos finais

### Novos Pesos da Comparacao

| Metrica | Peso Atual | Peso Novo | Motivo |
|---------|-----------|-----------|--------|
| Histograma | 10% | 5% | Menos relevante (muito generico) |
| pHash (DCT) | 45% | 35% | Mais preciso com DCT, mas reduzido para equilibrar |
| Zone Map (face crop) | 20% | 15% | Foco no rosto melhora qualidade |
| Edge Detection | 15% | 15% | Mantem |
| Proporcoes | 10% | 5% | Menos relevante |
| **Gradiente (NOVO)** | -- | **25%** | Alta discriminacao facial |

### Arquivos Modificados

1. **`src/services/localFacialCompare.ts`**
   - Adicionar `computeDCT`, `computePHashDCT`
   - Adicionar `cropFaceRegion`
   - Adicionar `computeGradientProfile`, `compareGradientProfiles`
   - Atualizar `PreProcessedData` com novos campos (`pHashDCT`, `gradientProfile`, `croppedGray`)
   - Atualizar `preProcessImage` para calcular os novos dados
   - Atualizar `compareWithPreProcessed` com novos pesos
   - Atualizar `compareImagesLocally` igualmente

2. **`src/components/kiosk/KioskMode.tsx`**
   - Nenhuma alteracao necessaria (usa `preProcessImage` e `compareWithPreProcessed` que serao atualizados internamente)

### Resultado Esperado

- Pessoas com tons de pele ou backgrounds similares terao scores **muito mais distintos**
- O DCT-pHash captura estrutura real do rosto, nao apenas brilho
- O gradient profile cria uma "assinatura" unica por formato facial
- O face crop elimina interferencia de roupas, cabelo e fundo
- Fabricio e Adjania terao scores claramente separados

