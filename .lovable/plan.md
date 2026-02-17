

## Simplificar Algoritmo de Reconhecimento Facial

### Problema

O algoritmo DCT (Transformada de Cosseno Discreto) adicionado recentemente tem complexidade O(n^4) -- para uma imagem 32x32, sao ~1 milhao de operacoes matematicas **por imagem**. Isso e executado para cada funcionario na comparacao, tornando o sistema lento demais para funcionar na pratica.

### Solucao

Substituir o algoritmo complexo por um mais simples e rapido, mantendo boa capacidade de diferenciar rostos:

1. **Remover o DCT** -- e computacionalmente inviavel no navegador para uso em tempo real
2. **Usar pHash simples melhorado** -- comparar cada pixel com a media (rapido, O(n^2)) mas aplicado na regiao facial recortada (60% central), o que ja melhora muito a precisao
3. **Manter o Gradient Profile** -- e rapido (O(n^2)) e bom para diferenciar rostos
4. **Manter o Face Crop** -- isolar a regiao central e essencial

### Novo Algoritmo (rapido e eficaz)

| Metrica | Peso | Complexidade |
|---------|------|-------------|
| pHash simples (na regiao facial) | 40% | O(n^2) - rapido |
| Gradient Profile (H/V) | 25% | O(n^2) - rapido |
| Zone Map (na regiao facial) | 15% | O(n^2) - rapido |
| Edge Detection | 10% | O(n^2) - rapido |
| Histograma | 10% | O(n) - muito rapido |

### Detalhe Tecnico

**Arquivo:** `src/services/localFacialCompare.ts`

1. **Remover** `computeDCT` e `computePHashDCT` (as funcoes DCT lentas)
2. **Adicionar** `computeSimplePHash` -- hash perceptual simples baseado na media, aplicado na imagem facial recortada
3. **Atualizar** `preProcessImage` para usar o pHash simples em vez do DCT
4. **Atualizar** `compareWithPreProcessed` com os novos pesos
5. **Manter** `cropFaceRegion`, `computeGradientProfile`, e todas as outras funcoes que ja sao rapidas

A diferenca chave vs o algoritmo original: agora o pHash simples e calculado sobre a **regiao facial recortada** (60% central), nao sobre a imagem inteira. Isso elimina interferencia de fundo/roupas e melhora a discriminacao entre pessoas diferentes.

### Resultado Esperado

- Comparacao instantanea (milissegundos por funcionario em vez de segundos)
- O crop facial + gradient profile mantem boa diferenciacao entre rostos
- Sistema funcional novamente no quiosque

