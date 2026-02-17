
## Responsividade Completa do Sistema e Quiosque

### Problemas Identificados

**Quiosque (KioskMode.tsx) -- Problemas Criticos:**
- Relogio com tamanho fixo `128px` -- estoura em telas menores
- Padding fixo `p-8` sem adaptacao mobile
- Header e status badges com posicionamento absoluto fixo (`top-8 left-8`, `top-8 right-8`)
- Botao de historico com posicao absoluta fixa no fundo
- Cards com largura maxima fixa sem escala

**KioskHistory.tsx:**
- Modal com largura fixa `w-[480px]` -- corta em telas menores que 480px

**Dashboard.tsx:**
- Header com botao "Abrir Quiosque" nao empilha em mobile (fica apertado)

**CartaoPonto.tsx:**
- Barra de ferramentas com muitos elementos inline que nao quebram em mobile
- Seletores de periodo/funcionario muito compactados

### Mudancas Planejadas

**1. Quiosque -- KioskMode.tsx (maior impacto)**
- Padding: `p-8` para `p-4 sm:p-6 lg:p-8`
- Relogio: `text-[128px]` para `text-[48px] sm:text-[72px] md:text-[96px] lg:text-[128px]`
- Data: `text-2xl` para `text-base sm:text-lg md:text-2xl`
- Header (logo/titulo): `top-8 left-8` para `top-4 left-4 sm:top-6 sm:left-6 lg:top-8 lg:left-8`
- Status badges: `top-8 right-8` para `top-4 right-4 sm:top-6 sm:right-6 lg:top-8 lg:right-8`
- Margem inferior do relogio: `mb-12` para `mb-6 sm:mb-8 lg:mb-12`
- Botao historico: `bottom-8` para `bottom-4 sm:bottom-6 lg:bottom-8`
- Icone Fingerprint: `w-16 h-16` para `w-10 h-10 sm:w-14 sm:h-14 lg:w-16 lg:h-16`
- Camera aspect-ratio: manter `aspect-[16/10]` mas garantir `max-h-[50vh]`
- Success photos: `w-24 h-24` para `w-16 h-16 sm:w-20 sm:h-20 lg:w-24 lg:h-24`
- Comprovante de registro: texto e espacamento responsivos
- PIN dialog: `w-80` para `w-[90vw] max-w-80`

**2. KioskHistory.tsx**
- Modal: `w-[480px]` para `w-[95vw] max-w-[480px] sm:w-[480px]`

**3. Dashboard.tsx**
- Header: fazer botao "Abrir Quiosque" empilhar abaixo do titulo em mobile usando `flex-col sm:flex-row`
- Esconder texto do botao em mobile, mostrar so icone

**4. CartaoPonto.tsx**
- Barra de ferramentas: quebrar em linhas usando `flex-wrap gap-2`
- Seletor de funcionario: `flex-col sm:flex-row` para empilhar em mobile
- Navegacao de funcionarios: agrupar em linha separada em mobile

### Arquivos Modificados
1. `src/components/kiosk/KioskMode.tsx` -- responsividade completa do quiosque
2. `src/components/kiosk/KioskHistory.tsx` -- modal responsivo
3. `src/pages/Dashboard.tsx` -- header responsivo
4. `src/pages/CartaoPonto.tsx` -- toolbar responsiva
