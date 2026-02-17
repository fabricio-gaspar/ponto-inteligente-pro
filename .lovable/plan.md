

## Melhoria do Logo e Nome da Empresa

### O que sera feito

Melhorar a disposicao e tamanho do logo no header do sistema, e adicionar o nome da empresa no quiosque, seguindo o estilo da referencia: logo a esquerda com nome da empresa em destaque e subtitulo "REP-P DIGITAL".

### Alteracoes

**1. AppHeader (`src/components/layout/AppHeader.tsx`)**

- Mover o logo do centro (onde esta junto ao relogio) para o lado esquerdo, ao lado do botao de menu
- Aumentar o tamanho do logo de `h-7 w-7` para `h-9 w-9`
- Adicionar o nome da empresa (vindo do `systemTitle` do config) ao lado do logo
- Adicionar subtitulo "REP-P Digital" abaixo do nome
- O relogio permanece centralizado, mas sem o logo ao lado

**2. KioskMode (`src/components/kiosk/KioskMode.tsx`)**

- Substituir o icone generico de relogio pelo logo real da empresa (quando disponivel)
- Substituir o texto fixo "PontoWeb Pro" pelo nome real da empresa (`systemTitle` do config)
- Manter o subtitulo "REP-P Digital"
- Usar o hook `useSystemConfig` para obter logo e nome

### Detalhes Tecnicos

**AppHeader** - Reorganizacao do layout:
- Bloco esquerdo: menu toggle + logo (img ou fallback) + nome empresa + subtitulo
- Bloco central: apenas relogio (sem logo)
- Bloco direito: status online, notificacoes, perfil (sem alteracao)

**KioskMode** - Header do quiosque:
- Importar `useSystemConfig` no componente
- Trocar o bloco fixo (Clock icon + "PontoWeb Pro") pelo logo real + nome dinamico
- Quando nao houver logo configurado, manter o fallback com icone Clock

| Arquivo | Mudanca |
|---------|---------|
| `src/components/layout/AppHeader.tsx` | Mover logo para esquerda, aumentar tamanho, adicionar nome empresa |
| `src/components/kiosk/KioskMode.tsx` | Usar logo e nome da empresa do config em vez de valores fixos |

