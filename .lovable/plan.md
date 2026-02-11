
# Melhorias no Quiosque: Camera Maior, Auto-captura, Matricula Fallback e Historico

## Resumo

Quatro melhorias no modo Quiosque para otimizar a experiencia em tablets:

---

## 1. Tela de captura maior

**Problema:** O card da camera esta limitado a `max-w-md` (~448px) com aspect-ratio `4/3`, ficando pequeno em tablets.

**Solucao:**
- Aumentar o card da camera para `max-w-2xl` (~672px) quando no step `CAMERA`
- Mudar aspect-ratio do video para `aspect-[16/10]` para aproveitar melhor a tela landscape
- Manter `max-w-md` nos demais steps (IDENTIFY, SUCCESS, ERROR)

---

## 2. Auto-captura ao abrir camera

**Problema:** Apos digitar a matricula, o funcionario precisa clicar em "Bater Ponto" manualmente.

**Solucao:**
- Ao entrar no step `CAMERA`, iniciar um timer de 3 segundos para auto-captura
- Exibir contagem regressiva visual ("Capturando em 3... 2... 1...")
- Se o funcionario nao quiser esperar, pode clicar no botao "Bater Ponto" antes
- O botao "Cancelar" continua disponivel para interromper

---

## 3. Botao "Digitar Matricula" como fallback

**Problema:** Se a leitura facial falhar, nao ha alternativa rapida.

**Solucao:**
- Na tela de CAMERA e apos ERRO, adicionar botao pequeno na parte inferior: "Registrar por Matricula"
- Ao clicar, pula a validacao facial e registra o ponto diretamente (sem foto)
- Botao discreto (`text-xs text-white/40`) para nao incentivar o uso, mas disponivel quando necessario

---

## 4. Botao de Historico do dia

**Problema:** Funcionario nao consegue consultar seus registros do dia no quiosque.

**Solucao:**
- Adicionar botao "Historico" fixo na parte inferior da tela do quiosque (sempre visivel)
- Ao clicar, abre dialog pedindo a matricula
- Apos identificar, exibe lista dos registros do dia (horario + tipo: Entrada, Saida, etc.)
- Fecha automaticamente apos 10 segundos ou ao clicar "Fechar"

---

## Detalhes Tecnicos

### Arquivos modificados

**`src/components/kiosk/KioskMode.tsx`:**
- Estado `autoCapTimer` (ref) para controlar o timer de 3s
- Estado `autoCapCountdown` para exibir a contagem regressiva
- Funcao `handleFallbackPunch` para registro sem foto
- Estado `showHistory` e `historyMatricula` para o dialog de historico
- Estado `historyPunches` para armazenar os registros consultados
- Ajuste de classes CSS no card principal (largura condicional)
- Botao fixo "Historico" no canto inferior

**`src/types/index.ts`:**
- Nenhuma alteracao necessaria (KioskState ja suporta os steps existentes)

### Fluxo da auto-captura

```text
Matricula digitada
  |
  v
Camera abre + timer 3s inicia
  |
  +-- Countdown: 3... 2... 1...
  |
  v
Auto-captura (mesmo que handleCapture)
  |
  +-- Sucesso -> Ponto registrado
  +-- Falha -> Erro + botao "Registrar por Matricula"
```

### Layout do historico

```text
+----------------------------------+
| Historico do Dia                 |
| Matricula: [________] [Buscar]  |
|                                  |
| Joao Silva                       |
| 08:02  ENTRADA                   |
| 12:01  INICIO_INTERVALO          |
| 13:00  FIM_INTERVALO             |
| 17:35  SAIDA                     |
|                                  |
| [Fechar]                         |
+----------------------------------+
```
