
# Quiosque - Sistema de Biometria Facial Profissional

## Problemas Identificados

### 1. Camera pode nao mostrar imagem
O countdown de auto-captura (3s) inicia imediatamente ao entrar no step CAMERA, mas o video pode nao estar pronto ainda. A funcao `captureFrame` verifica `video.videoWidth` e retorna string vazia se o video nao carregou, resultando em erro silencioso.

### 2. Tempo de captura muito curto
3 segundos e insuficiente para posicionar o rosto corretamente, especialmente em ambientes com iluminacao ruim.

### 3. Imagem do funcionario nao aparece na tela de sucesso
Ao validar a biometria, a tela SUCCESS mostra apenas texto (nome, CPF, horario). Nao exibe a foto do funcionario cadastrada nem a foto capturada.

### 4. Falta feedback visual profissional
Nao ha indicacao de qualidade da imagem, progresso da comparacao, ou animacoes de transicao entre estados.

---

## Solucao Proposta

### Mudancas no `src/types/index.ts`
- Adicionar campo `capturedImage?: string` ao `KioskState` para armazenar a foto capturada

### Mudancas no `src/components/kiosk/KioskMode.tsx`

**A. Corrigir camera nao pronta:**
- Aguardar o evento `loadeddata` do video ANTES de iniciar o countdown
- Adicionar estado `cameraReady` que so ativa quando `video.videoWidth > 0`
- O countdown so inicia apos camera pronta

**B. Aumentar tempo de captura:**
- Mudar countdown de 3 para 5 segundos
- Mostrar barra de progresso circular ao inves de apenas numero

**C. Melhorar tela CAMERA:**
- Adicionar indicadores de qualidade em tempo real (iluminacao, posicao)
- Manter botao "Cancelar" visivel e acessivel
- Adicionar botao "Capturar Agora" para captura manual antes do countdown
- Exibir guia visual mais profissional com moldura de rosto animada

**D. Tela de PROCESSING melhorada:**
- Mostrar a imagem capturada ao lado de um spinner
- Exibir progresso "Comparando 3/15 funcionarios..."
- Animacao de scanning sobre a foto capturada

**E. Tela de SUCCESS com foto do funcionario:**
- Exibir lado a lado: foto capturada + foto cadastrada do funcionario
- Mostrar score de confianca (ex: "Confianca: 87%")
- Badge com tipo de batida (ENTRADA, SAIDA, etc.)
- Animacao de check verde sobre as fotos
- Aumentar tempo de exibicao de 5s para 7s

**F. Tela de ERROR melhorada:**
- Mostrar a foto capturada que falhou
- Mensagem mais clara sobre o motivo da falha
- Botoes: "Tentar Novamente" (reabre camera) e "Digitar Matricula" (fallback)

### Mudancas no `src/index.css`
- Adicionar animacao de progresso circular para countdown
- Animacao de pulse para foto validada
- Transicoes suaves entre estados

---

## Detalhes Tecnicos

### Novo fluxo da camera:

```text
IDENTIFY -> clica "Identificar"
  |
  v
CAMERA (camera abrindo... aguardando stream)
  |-- video.onloadeddata -> cameraReady = true
  |-- Inicia countdown de 5 segundos
  |-- Usuario pode clicar "Capturar Agora" ou "Cancelar"
  |
  v
PROCESSING (mostra foto capturada + progresso)
  |-- "Analisando imagem..."
  |-- "Comparando com funcionarios (3/15)..."
  |
  v
SUCCESS (fotos lado a lado + comprovante)
  |-- Foto capturada | Foto cadastrada
  |-- Nome, CPF, Horario, Score
  |-- Auto-retorna em 7s
```

### Estado `capturedImage`:
- Armazenado no KioskState para persistir entre steps
- Exibido em PROCESSING, SUCCESS e ERROR
- Limpo ao voltar para IDENTIFY

### Progresso da comparacao facial:
- `identifyByFace` recebe callback `onProgress(current, total)`
- UI atualiza em tempo real: "Comparando 5/12 funcionarios..."

### Arquivos modificados:
1. `src/types/index.ts` - Adicionar `capturedImage` e `matchScore` ao KioskState
2. `src/components/kiosk/KioskMode.tsx` - Refatorar fluxo completo
3. `src/index.css` - Novas animacoes e estilos

### Resumo visual da tela SUCCESS:

```text
+------------------------------------------+
|        Ponto Registrado!                 |
|                                          |
|  [Foto Capturada]  [Foto Cadastrada]     |
|      Captura          Cadastro           |
|                                          |
|  Joao Silva da Costa                     |
|  ENTRADA - 08:02:15                      |
|  Confianca: 87%                          |
|                                          |
|  --- Comprovante ---                     |
|  NSR: 1234 | CPF: ***.***.***-**         |
|  Hash: a3f2b1...                         |
|  Localizacao registrada                  |
+------------------------------------------+
```
