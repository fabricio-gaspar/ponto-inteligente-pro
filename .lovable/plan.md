

## Filtro Inteligente de Funcionarios na Biometria Facial

### Ideia

Em vez de comparar a foto capturada com **todos** os funcionarios com biometria habilitada, o sistema vai filtrar por **dispositivo (local)**, **departamento** e **sexo**, reduzindo drasticamente o numero de comparacoes necessarias.

### Como funciona

O quiosque (tablet) ja gera um `device_id` unico. A ideia e:

1. **Associar departamentos ao dispositivo** -- na configuracao REP-P, o admin define quais departamentos estao vinculados a cada dispositivo/local (ex: "Tablet Recepcao" = departamentos "Administrativo" e "Financeiro")
2. **Filtrar por sexo** -- o campo `sexo` ja existe no banco de dados (`employees.sexo`). Precisa ser adicionado ao tipo TypeScript `Employee`
3. **Filtrar por historico do dispositivo** -- usar os registros anteriores de batidas (`punches.device_id`) para priorizar funcionarios que ja usaram aquele terminal

### Mudancas

**1. Tipo Employee (`src/types/index.ts`)**
- Adicionar campo `sexo?: string` ao interface Employee

**2. Configuracao REP-P (`src/pages/config/RepConfig.tsx`)**
- Adicionar secao "Filtros por Dispositivo" com:
  - Toggle "Filtrar por departamento do dispositivo" (on/off)
  - Lista de departamentos vinculados ao dispositivo atual
  - Toggle "Filtrar por sexo" (on/off) -- quando ativado, o admin seleciona qual sexo e esperado naquele terminal (ex: vestiario masculino)
  - Toggle "Priorizar historico do dispositivo" (on/off)
- Salvar no `rep_config` como `deviceFilters: { enabled, departamentos: string[], sexo: string | null, usarHistorico: boolean }`

**3. Filtro na busca de funcionarios (`src/components/kiosk/KioskMode.tsx`)**
- Modificar `fetchFacialEmployees()` para aceitar filtros opcionais
- Carregar configuracao de filtros do `rep_config` no `loadFacialConfig()`
- Aplicar filtros na query do Supabase:
  - `.in('departamento', departamentosFiltrados)` se departamentos configurados
  - `.eq('sexo', sexoFiltrado)` se sexo configurado
- Fallback: se nenhum match for encontrado com filtros, tentar novamente sem filtros (seguranca)

**4. Busca de funcionarios (`src/services/databaseService.ts` ou direto no KioskMode)**
- A query de `fetchFacialEmployees` ja seleciona `*`, entao o campo `sexo` ja vem do banco
- Adicionar os filtros `.in()` e `.eq()` condicionalmente

### Fluxo de Filtragem

```text
Todos os funcionarios com biometria (ex: 50)
          |
    Filtro por departamento (ex: 15 restam)
          |
    Filtro por sexo (ex: 8 restam)
          |
    Comparacao facial (8 em vez de 50 = 6x mais rapido)
          |
    Se nenhum match --> tenta sem filtros (fallback seguro)
```

### Resultado Esperado

- Se a empresa tem 50 funcionarios com biometria, mas o terminal do vestiario masculino do departamento "Producao" so precisa comparar com ~8 pessoas
- Tempo de identificacao cai proporcionalmente (6x mais rapido neste exemplo)
- Fallback sem filtros garante que ninguem fica sem registrar ponto

