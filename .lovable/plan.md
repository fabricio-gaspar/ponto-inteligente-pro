

## Auto-Crop Facial na Foto de Cadastro do Funcionario

### Por que melhora a validacao

Hoje a captura no quiosque ja recorta os 60% centrais do frame (zoom facial). Porem a foto de referencia (cadastro) pode ser uma foto de corpo inteiro, com fundo, roupas, etc. Isso cria uma assimetria: o algoritmo compara uma imagem "zoomed" com uma imagem "full body", prejudicando o score.

Ao aplicar o mesmo recorte facial na foto de cadastro, ambos os lados da comparacao ficam normalizados, melhorando significativamente a taxa de acerto.

### O que muda

Quando o usuario faz upload de uma foto no cadastro do funcionario, o sistema automaticamente:
1. Carrega a imagem em um Canvas
2. Recorta a regiao central (60% largura x 70% altura, offset para cima) -- mesma logica do quiosque
3. Redimensiona para um tamanho padrao (ex: 480x480)
4. Salva a versao recortada como `foto_base64`

O usuario ve a foto ja recortada no preview, focada no rosto.

### Detalhes Tecnicos

**Arquivo: `src/pages/cadastros/FuncionarioForm.tsx`**

- Modificar `handlePhotoUpload` para, apos carregar o arquivo:
  1. Criar um `Image` element com o resultado do FileReader
  2. No `onload` da imagem, usar um Canvas para aplicar o recorte facial central (mesmos parametros do `captureFrame`: 60% largura, 70% altura, 15% offset do topo)
  3. Exportar o Canvas como `dataURL` JPEG com qualidade 0.85
  4. Salvar essa versao processada no `formData.foto_base64`

**Funcao de crop (inline ou utilitaria):**

```text
function cropFacialRegion(img, maxSize = 480):
  cropW = img.width * 0.6
  cropH = img.height * 0.7
  sx = (img.width - cropW) / 2
  sy = img.height * 0.15
  canvas.width = maxSize
  canvas.height = maxSize
  ctx.drawImage(img, sx, sy, cropW, cropH, 0, 0, maxSize, maxSize)
  return canvas.toDataURL('image/jpeg', 0.85)
```

### Impacto na UI

- A area de preview da foto (130x160px) continua igual visualmente
- A foto exibida ja aparece "zoomed" no rosto
- Nenhum campo novo ou botao adicional necessario
- O processo e transparente para o usuario

### Resultado Esperado

- Foto de referencia e foto capturada ambas focadas no rosto
- Eliminacao de ruido (fundo, roupas, corpo) na foto de cadastro
- Melhora direta no score de comparacao do algoritmo (pHash, zonal, edge)
- Consistencia entre os dois lados da comparacao biometrica

