

## Zoom Facial na Captura do Quiosque

### O que muda

Ao capturar o frame da camera, em vez de enviar a imagem inteira (que inclui fundo, ombros, roupas), o sistema vai recortar automaticamente a regiao central da imagem -- onde o rosto normalmente esta posicionado. Isso melhora a comparacao porque elimina ruido visual.

### Como funciona

A funcao `captureFrame` em `src/services/geminiService.ts` sera modificada para aceitar um parametro opcional de "zoom facial". Quando ativado, ela recorta os **60% centrais** do frame da camera antes de redimensionar e exportar.

### Detalhes Tecnicos

**Arquivo:** `src/services/geminiService.ts`

- Adicionar parametro opcional `facialCrop?: boolean` na funcao `captureFrame`
- Quando `facialCrop = true`, calcular a regiao central (60% largura x 70% altura, levemente acima do centro para capturar o rosto)
- Usar `ctx.drawImage(video, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height)` para desenhar apenas a regiao recortada

**Arquivo:** `src/components/kiosk/KioskMode.tsx`

- Na chamada de `captureFrame` dentro de `handleCapture`, passar `true` para o novo parametro de crop facial
- Isso faz com que apenas a regiao do rosto seja enviada para comparacao

### Regiao de Recorte

```text
+---------------------------+
|                           |
|    +---(60%)---+          |
|    |           |          |
|    |   ROSTO   | (70%)    |
|    |           |          |
|    +-----------+          |
|                           |
+---------------------------+
```

O recorte e centralizado horizontalmente e levemente deslocado para cima verticalmente (30% do topo em vez de 50%), pois o rosto geralmente fica na metade superior do enquadramento.

### Resultado Esperado

- Imagem capturada contem principalmente o rosto, sem fundo ou roupas
- Algoritmo de comparacao recebe imagens mais focadas e relevantes
- Melhora na taxa de acerto sem alterar o algoritmo em si

