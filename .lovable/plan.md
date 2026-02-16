

## Calibracao de Biometria Facial nas Configuracoes REP-P

### Objetivo
Adicionar controles deslizantes (sliders) na pagina de Configuracao REP-P para permitir ajustar a sensibilidade da validacao facial, incluindo o limiar de aceitacao (threshold) e a margem minima entre candidatos.

### O que muda para o usuario
Na secao "Biometria Facial" das configuracoes REP-P, aparecerao dois novos controles:

- **Sensibilidade da Validacao** - Um slider de 50% a 90%, com valor padrao de 68%. Valores mais altos exigem maior semelhanca (mais seguro, porem mais rejeicoes). Valores mais baixos aceitam mais facilmente (menos seguro).
- **Margem Minima de Diferenciacao** - Um slider de 0% a 10%, com valor padrao de 1%. Controla quanto o melhor resultado precisa ser superior ao segundo melhor para evitar identificacoes ambiguas.

Cada slider mostra o valor atual em porcentagem e uma descricao explicativa do impacto.

### Detalhes Tecnicos

**1. Adicionar campos ao RepConfigData (`src/pages/config/RepConfig.tsx`)**
- Novos campos: `facialThreshold` (padrao 0.68) e `facialMinMargin` (padrao 0.01)
- Adicionar componentes Slider na secao "Biometria Facial" com labels, valores percentuais e descricoes
- Importar o componente Slider de `@/components/ui/slider`

**2. Ler configuracao no Kiosk (`src/components/kiosk/KioskMode.tsx`)**
- Ao iniciar, carregar `rep_config` da tabela `companies` e extrair `facialThreshold` e `facialMinMargin`
- Passar o threshold para `compareImagesLocally` como parametro opcional
- Usar o `facialMinMargin` carregado em vez da constante `MIN_MARGIN` fixa

**3. Tornar threshold parametrizavel (`src/services/localFacialCompare.ts`)**
- Adicionar parametro opcional `threshold` na funcao `compareImagesLocally` com valor padrao de 0.68
- Usar esse parametro em vez da constante fixa `THRESHOLD` para decidir aprovacao

### Arquivos modificados
- `src/pages/config/RepConfig.tsx` - UI dos sliders + novos campos de config
- `src/components/kiosk/KioskMode.tsx` - Leitura dinamica do threshold e margem
- `src/services/localFacialCompare.ts` - Threshold como parametro da funcao

