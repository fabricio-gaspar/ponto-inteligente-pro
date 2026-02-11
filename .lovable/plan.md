
# Reconhecimento Facial Local (Sem IA) -- Algoritmo de Comparacao por Pontos de Referencia

## Problema Atual
A comparacao facial depende de uma Edge Function que chama a API do Gemini (IA). Isso causa:
- Erros 400/500 frequentes por formatos de imagem invalidos
- Custo de creditos de IA por cada batida
- Dependencia de internet para funcionar
- Latencia de 2-5 segundos por requisicao

## Solucao Proposta
Criar um **algoritmo de comparacao facial 100% client-side** (roda no navegador) usando Canvas API pura, sem bibliotecas externas. O algoritmo extrai "fingerprints" visuais de ambas as imagens e as compara por similaridade.

## Tecnicas Combinadas (Multiplas Camadas de Verificacao)

O algoritmo combina **5 tecnicas** para maximizar a precisao sem IA:

### 1. Histograma de Cores (Estrutura Geral)
- Converte a imagem para escala de cinza
- Gera histograma de 64 bins de luminosidade
- Compara distribuicao de tons entre as duas fotos
- Detecta se as imagens tem composicao de cores semelhante

### 2. Perceptual Hash (pHash) -- Assinatura Visual
- Redimensiona a imagem para 32x32 pixels
- Aplica media de luminosidade como threshold
- Gera um hash binario de 1024 bits
- Compara via distancia de Hamming (quanto menor, mais parecido)
- Muito resistente a mudancas de iluminacao e pequenas rotacoes

### 3. Divisao em Zonas Faciais (Grid de Regioes)
- Divide a imagem em grid 4x4 (16 zonas)
- Calcula luminosidade media de cada zona
- Cria um "mapa de intensidade" do rosto
- Compara zonas correspondentes entre as imagens
- Captura a geometria geral do rosto (testa mais clara, olhos mais escuros, etc.)

### 4. Deteccao de Bordas (Contornos Faciais)
- Aplica filtro Sobel simplificado para detectar bordas
- Extrai contornos do rosto (queixo, sobrancelhas, nariz)
- Compara densidade e distribuicao de bordas por zona
- Identifica estrutura ossea e formato do rosto

### 5. Verificacao de Proporcoes (Anti-Fraude Basica)
- Verifica se a imagem tem proporcoes razoaveis de rosto (area central mais escura = olhos)
- Checa se ha variacao suficiente (nao e uma foto toda preta/branca)
- Valida que existe conteudo facial na imagem

## Score Final
Cada tecnica gera um score de 0.0 a 1.0. O score final e a media ponderada:

```text
Score = (Histograma x 0.15) + (pHash x 0.35) + (Zonas x 0.25) + (Bordas x 0.20) + (Proporcoes x 0.05)
```

- **Aprovado**: score >= 0.62 (threshold ajustavel)
- **Rejeitado**: score < 0.62

O pHash tem o maior peso por ser a tecnica mais confiavel para comparacao facial sem IA.

## Detalhes Tecnicos

### Novo arquivo: `src/services/localFacialCompare.ts`
- Funcao `compareImagesLocally(capturedBase64, registeredBase64): Promise<FacialValidationResult>`
- Funcoes auxiliares: `imageToGrayscale`, `computeHistogram`, `computePHash`, `computeZoneMap`, `computeEdgeMap`, `hammingDistance`
- Todas as operacoes usam Canvas API nativa do navegador
- Nenhuma dependencia externa necessaria

### Arquivo modificado: `src/services/geminiService.ts`
- `compareFaces` passa a chamar `compareImagesLocally` em vez da Edge Function
- `analyzeFacialImage` passa a fazer validacao local basica (verifica variancia da imagem)
- Funcoes de camera (`captureFrame`, `requestCameraPermission`, `checkCameraAvailability`) permanecem iguais

### Arquivo: `src/components/kiosk/KioskMode.tsx`
- Nenhuma alteracao necessaria -- a interface `FacialValidationResult` e mantida identica
- O fluxo continua exatamente o mesmo (matricula -> camera -> captura -> resultado)

### Vantagens
- **Zero custo**: nao consome creditos de IA
- **Offline**: funciona sem internet
- **Rapido**: comparacao em menos de 500ms
- **Sem erros de API**: elimina todos os erros 400/500 da Edge Function
- **Privacidade**: imagens nunca saem do dispositivo

### Limitacoes (Transparencia)
- Menos preciso que IA em condicoes adversas (iluminacao muito diferente entre cadastro e captura)
- Pode ser enganado por fotos impressas (sem liveness detection real)
- Funciona melhor quando a foto de cadastro e a captura tem condicoes semelhantes
- Threshold pode precisar de ajuste fino apos testes reais

## Arquivos a criar/modificar
1. **Criar** `src/services/localFacialCompare.ts` -- algoritmo completo de comparacao
2. **Modificar** `src/services/geminiService.ts` -- redirecionar para comparacao local
