
# Correção Responsiva do Quiosque — Smartphone, Tablet e Computador

## Diagnóstico dos Problemas Encontrados

### Problema 1 — Header absoluto sobrepõe o conteúdo em smartphones (CRÍTICO)
O header (logo + título) usa `absolute top-4 left-4` e os badges usam `absolute top-4 right-4`. O container principal tem `p-4` de padding mas `justify-center` no eixo vertical. Em smartphones com tela de 375px de altura (como iPhone SE), o relógio de 48px + o card da ação + o botão do histórico `bottom-4` se somam e o conteúdo central fica exatamente embaixo do header, sem espaço reservado.

**Causa:** Não há `padding-top` dinâmico que compense a altura do header absoluto.

### Problema 2 — Badges de status ilegíveis em telas pequenas (ALTO)
Os badges "Online/Offline" e "X pendente(s)" têm texto visível em qualquer tamanho. Em smartphones, o espaço entre o logo (esquerda) e os badges (direita) é insuficiente e eles colidem quando há pendências.

**Causa:** Nenhum `hidden sm:flex` ou variante compacta para mobile.

### Problema 3 — Botão "Histórico do Dia" coberto pela barra do iOS/Android (ALTO)
O botão usa `bottom-4` fixo mas não conta com o `safe-area-inset-bottom` do iOS (barra de gestos) nem com a barra de navegação do Android. Em PWA standalone ou fullscreen no iOS, o conteúdo na parte de baixo é parcialmente coberto.

**Causa:** Falta de `pb-safe` / `env(safe-area-inset-bottom)`.

### Problema 4 — Relógio muito grande em telas intermediárias (MÉDIO)
O relógio usa `text-[48px] sm:text-[72px] md:text-[96px] lg:text-[128px]`. Em tablets de 768px no modo retrato, 96px de relógio consome ~1/6 da tela apenas para o horário, deixando espaço insuficiente para o card de ação abaixo.

**Causa:** A progressão de tamanhos está mal calibrada para portrait/landscape.

### Problema 5 — Card sem largura mínima em smartphones (MÉDIO)
O card usa `w-full max-w-md` mas o container pai não tem padding horizontal adequado. Em telas de 320-375px, o card ocupa quase toda a largura sem margem lateral, parecendo colado nas bordas.

### Problema 6 — Header colapsado não ocorre em tela muito pequena (MÉDIO)
Em smartphones, o título "REP-P Digital" abaixo do nome do sistema ocupa duas linhas e torna o header muito alto, competindo ainda mais com o conteúdo.

---

## Solução Completa — Arquivo por Arquivo

### `src/components/kiosk/KioskMode.tsx` — Refatoração responsiva completa

#### Estrutura do layout (linha 768)
Substituir o container de `flex flex-col items-center justify-center` por um layout com padding-top dinâmico que respeita o header:

```
ANTES:
<div className="kiosk-mode flex flex-col items-center justify-center p-4 sm:p-6 lg:p-8">

DEPOIS:
<div className="kiosk-mode flex flex-col items-center justify-start pt-20 sm:pt-24 lg:pt-28 px-4 sm:px-6 lg:px-8 pb-16 sm:pb-20 overflow-y-auto">
  {/* + justify-center somente quando há espaço, usando min-h */}
```

Isso garante que o conteúdo começa ABAIXO do header absoluto e termina ACIMA do botão de histórico absoluto.

#### Header (linha 770-782)
- Adicionar `hidden sm:block` no subtítulo "REP-P Digital" para não quebrar linha em smartphones
- Reduzir logo de `w-12 h-12` para `w-10 h-10 sm:w-12 sm:h-12`
- Adicionar `max-w-[40%]` no bloco do logo+título para não invadir área dos badges

#### Badges de status (linha 785-802)
- Adicionar versão compacta (só ícone) em mobile com `hidden sm:inline` no texto
- Badge "pendente(s)": mostrar só o número em mobile `<span className="sm:hidden">{pendingSyncs}</span><span className="hidden sm:inline">{pendingSyncs} pendente(s)</span>`
- Badge online/offline: manter ícone sempre visível, texto só em `sm:`

#### Relógio (linha 806)
Calibrar a progressão para tablets em portrait:
```
ANTES: text-[48px] sm:text-[72px] md:text-[96px] lg:text-[128px]
DEPOIS: text-[40px] sm:text-[64px] md:text-[80px] lg:text-[112px] xl:text-[128px]
```
Reduzir a data de `text-base sm:text-lg md:text-2xl` para `text-sm sm:text-base md:text-xl`

#### Espaçamento do relógio (linha 805)
```
ANTES: mb-6 sm:mb-8 lg:mb-12
DEPOIS: mb-4 sm:mb-6 lg:mb-10
```

#### Card principal (linha 811)
```
ANTES: w-full
DEPOIS: w-full mx-auto (já existe via max-w)
```
Adicionar `px-0` explícito e garantir que em telas <375px haja margem lateral via o padding do pai.

#### Botão Histórico (linha 1044)
Adicionar suporte a safe area do iOS:
```
ANTES: bottom-4 sm:bottom-6 lg:bottom-8
DEPOIS: bottom-[calc(1rem+env(safe-area-inset-bottom,0px))] sm:bottom-6 lg:bottom-8
```

### `src/components/kiosk/KioskHistory.tsx` — Melhorias menores

O modal já está razoavelmente responsivo (`w-[95vw] max-w-[480px]`), mas precisa de:
- Altura máxima mais conservadora em smartphones: `max-h-[80vh] sm:max-h-[70vh]`
- Safe area no padding inferior do container

### `src/index.css` — Safe area para Kiosk

Adicionar suporte a safe area na classe `.kiosk-mode`:
```css
.kiosk-mode {
  @apply fixed inset-0 ...;
  padding-bottom: env(safe-area-inset-bottom, 0px);
}
```

---

## Comparação Visual — Antes e Depois

```text
SMARTPHONE (375px) — ANTES:          SMARTPHONE (375px) — DEPOIS:
┌─────────────────────────┐           ┌─────────────────────────┐
│[Logo][Título] [🔴 Offl] │           │[Logo][Título] [🔴][🔒] │
│         SOBREPOSIÇÃO    │           ├─────────────────────────┤
│         ══════════      │           │      14:35:22           │
│       ██RELÓGIO██       │           │   quarta-feira, 18...   │
│       ██14:35:22██      │           ├─────────────────────────┤
│ ┌─────────────────────┐ │           │ ┌──────────────────────┐│
│ │   ☝ Registrar Ponto │ │           │ │  ☝ Registrar Ponto   ││
│ │   [Identificar]     │ │           │ │  [Identificar]       ││
│ └─────────────────────┘ │           │ └──────────────────────┘│
│         [Histórico]     │           │       [Histórico]       │
│  ← iOS safe area →      │           │  ← iOS safe area →     │
└─────────────────────────┘           └─────────────────────────┘

TABLET (768px) — ANTES:               TABLET (768px) — DEPOIS:
┌────────────────────────────────────┐ ┌──────────────────────────────────┐
│[Logo][Título]    [Online][Pendente]│ │[Logo][Título]  [Online][Pendente]│
│                                    │ │                                  │
│           14:35:22                 │ │          14:35:22                │
│      (96px - muito grande)         │ │       (80px - proporcional)      │
│                                    │ │                                  │
│    ┌──────────────────────────┐    │ │   ┌────────────────────────┐    │
│    │    Registrar Ponto       │    │ │   │     Registrar Ponto    │    │
│    └──────────────────────────┘    │ │   └────────────────────────┘    │
└────────────────────────────────────┘ └──────────────────────────────────┘
```

---

## Arquivos Modificados

| Arquivo | Mudança | Complexidade |
|---|---|---|
| `src/components/kiosk/KioskMode.tsx` | Layout com padding-top dinâmico, badges compactos em mobile, relógio recalibrado, safe area no botão histórico | Média |
| `src/components/kiosk/KioskHistory.tsx` | Altura máxima adaptada por breakpoint | Baixa |
| `src/index.css` | Safe area padding no `.kiosk-mode` | Baixa |

---

## O que NÃO será alterado

- Lógica de negócio (câmera, biometria, matrícula, sync)
- Estrutura dos componentes filhos (cards de CAMERA, SUCCESS, ERROR, etc.)
- Animações existentes (scan-line, face-overlay, pulse-ring)
- Qualquer código de banco de dados ou edge functions
