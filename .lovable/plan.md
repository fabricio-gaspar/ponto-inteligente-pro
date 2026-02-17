

## Otimizacao de Performance da Biometria Facial

### Problemas Identificados

1. **Tempo de leitura lento**: O sistema processa cada funcionario sequencialmente, carregando imagens do banco a cada identificacao. Nao ha controle sobre resolucao/tamanho da captura.
2. **Sem cache no navegador**: As fotos dos funcionarios sao buscadas do servidor a cada 60 segundos (TTL curto), e nao ficam persistidas de forma otimizada para comparacao rapida.
3. **Botao Salvar**: Funciona mas nao trata erros — o toast de sucesso aparece mesmo se o update falhar. Tambem ha um warning de ref no componente Badge.

### Solucao Proposta

#### 1. Novos parametros de performance na tela de Biometria

Adicionar um novo card **"Performance da Captura"** com:

| Parametro | Tipo | Default | Descricao |
|-----------|------|---------|-----------|
| `biometryCaptureResolution` | number | `480` | Resolucao da captura em pixels (320, 480, 640, 720) — menor = mais rapido |
| `biometryComparisonSize` | number | `32` | Tamanho do processamento interno (16, 32, 64) — menor = mais rapido, menos preciso |
| `biometryPreloadPhotos` | boolean | `true` | Pre-carregar fotos dos funcionarios no navegador ao iniciar o quiosque |
| `biometryCacheTTL` | number | `300` | Tempo de cache das fotos em segundos (60-600) |

#### 2. Pre-carregamento e cache de fotos no navegador

- Ao iniciar o quiosque, carregar todas as fotos dos funcionarios com biometria ativa e mante-las em memoria (ja pre-processadas como grayscale)
- Armazenar os dados pre-processados (grayscale 32x32 e 64x64) para evitar reprocessamento a cada comparacao
- Aumentar o TTL do cache de 60s para o valor configurado (default 300s / 5 minutos)
- Usar IndexedDB para persistir as fotos pre-processadas entre sessoes

#### 3. Correcao do botao Salvar

- Verificar o retorno do `update` do banco e exibir erro se falhar
- Adicionar estado de loading no botao durante o salvamento

### Alteracoes por Arquivo

**1. `src/pages/config/BiometriaConfig.tsx`**

- Adicionar card "Performance da Captura" com controles de resolucao, tamanho de processamento, pre-carregamento e TTL
- Corrigir `handleSave` para verificar erros e exibir feedback adequado
- Adicionar estado de loading no botao Salvar

**2. `src/components/kiosk/KioskMode.tsx`**

- Usar `biometryCaptureResolution` ao capturar o frame (redimensionar canvas)
- Aumentar CACHE_TTL para usar valor configurado em `biometryCacheTTL`
- Implementar pre-processamento: ao carregar fotos dos funcionarios, ja gerar e cachear os dados grayscale (32x32 e 64x64)
- Carregar novos parametros em `loadFacialConfig`

**3. `src/services/localFacialCompare.ts`**

- Exportar funcao `preProcessImage` que recebe base64 e retorna os dados grayscale pre-processados
- Criar variante `compareWithPreProcessed` que aceita dados ja processados (evita reprocessar a foto cadastrada a cada comparacao)
- Usar `biometryComparisonSize` em vez de constantes fixas

### Fluxo Otimizado

```text
Quiosque Inicia
    |
    v
Carrega config (resolucao, TTL, tamanhos)
    |
    v
Pre-carrega fotos → Gera grayscale 32x32 + 64x64 → Cacheia em memoria
    |
    v
Captura com resolucao configurada (ex: 480p em vez de 720p)
    |
    v
Compara com dados PRE-PROCESSADOS (pula loadImage + grayscale da foto cadastrada)
    |
    v
Resultado mais rapido
```

### Impacto Estimado

- Reduzir resolucao de 720 para 480: ~40% menos pixels para processar
- Pre-processamento: elimina ~50% do tempo de comparacao por funcionario (nao precisa recarregar/converter a foto cadastrada)
- Cache de 5 min: menos requisicoes ao banco

| Arquivo | Acao |
|---------|------|
| `src/pages/config/BiometriaConfig.tsx` | Adicionar card Performance + corrigir Salvar |
| `src/components/kiosk/KioskMode.tsx` | Usar resolucao configuravel + pre-processamento + cache TTL |
| `src/services/localFacialCompare.ts` | Exportar pre-processamento e comparacao otimizada |

