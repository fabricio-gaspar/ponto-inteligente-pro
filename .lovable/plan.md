

## Restaurar Algoritmo Facial que Funcionava

### Diagnóstico

O sistema de biometria funcionava com o algoritmo original simples. As duas tentativas de "melhorar" (DCT e depois crop facial) quebraram o funcionamento. O problema original era apenas que dois funcionários específicos eram confundidos -- algo que o fallback de IA já resolve.

### Solução: Voltar ao Original + Ajuste Fino

Restaurar o algoritmo original que funcionava, com um único ajuste: aumentar a margem mínima entre candidatos para forçar o uso da IA quando houver dúvida.

### Mudanças no arquivo `src/services/localFacialCompare.ts`

1. **Remover** `cropFaceRegion` -- o recorte está cortando informação útil
2. **Remover** `computeGradientProfile` e `compareGradientProfiles` -- métrica nova que pode estar gerando scores inconsistentes
3. **Remover** campos `croppedGray32`, `croppedGray64`, `pHashDCT`, `gradientProfile` do `PreProcessedData`
4. **Restaurar** o pHash simples aplicado na imagem INTEIRA (como era antes)
5. **Restaurar pesos originais**:
   - Histograma: 10%
   - pHash simples: 45%
   - Zone Map: 20%
   - Edge Detection: 15%
   - Proporções: 10%
6. **Aumentar margem mínima padrão** de 0.05 para 0.08 no `identifyByFace` -- isso faz o sistema usar a IA com mais frequência quando dois candidatos têm scores próximos, eliminando confusões

### Por que isso resolve

- O algoritmo original **já funcionava** para identificar pessoas
- O único problema era confundir pessoas parecidas, e isso é resolvido pelo **fallback de IA** (Gemini) que já existe no código do KioskMode
- Aumentar a margem mínima faz o sistema ser mais cauteloso e usar a IA sempre que houver dúvida
- Sem crop e sem gradient = menos processamento = mais rápido e confiável

### Resultado Esperado

- Biometria volta a funcionar imediatamente
- Pessoas parecidas serão diferenciadas pela IA automaticamente
- Performance rápida (milissegundos por comparação)

