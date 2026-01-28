

# Plano: Configurações de Horas Extras no Menu Horário

## Resumo

Implementar um diálogo modal completo de "Configurações de Horas Extras" no formulário de Horários, ativado pelo terceiro ícone (Grid3X3) no cabeçalho do formulário. Este recurso replica fielmente a interface do Secullum mostrada nas imagens, com uma navegação lateral por abas e configurações detalhadas por tipo de dia.

## Arquitetura Proposta

A configuração de horas extras será **vinculada a cada horário individualmente** em vez de ser global. Isto é mais adequado porque:
- Diferentes turnos podem ter regras diferentes de extras
- Permite personalização por empresa/setor
- Mantém a fidelidade ao sistema Secullum original

## Mudanças Necessárias

### 1. Atualização de Tipos (`src/types/index.ts`)

Adicionar uma nova interface `HorasExtrasConfig` com todas as configurações mostradas nas imagens:

```text
HorasExtrasConfig
├── gerais (configurações gerais)
│   ├── acumular: 'independentes' | 'diario' | 'semanal'
│   ├── descontar_faltas_extras: boolean
│   ├── tipo_desconto: 'mais_significativas' | 'menos_significativas'
│   ├── descontar_extras_noturnas: boolean
│   ├── interjornada_menor_que: { ativo: boolean, horas: number }
│   ├── calcular_coluna_separada: boolean
│   ├── enviar_banco_horas: boolean
│   ├── separar_noturnas_normais: boolean
│   ├── separar_intervalos: boolean
│   ├── multiplicar_percentual: boolean
│   ├── habilitar_multiplicador_banco: boolean
│   ├── multiplicar_saldo_positivo: boolean
│   ├── agrupar_mesma_porcentagem: boolean
│   └── usar_grupo_extras: boolean
└── tipos_dia (configuração por tipo de dia)
    ├── dias_uteis
    ├── sabados
    ├── domingos
    ├── feriados
    ├── folgas
    ├── dia_especial
    ├── noturnas_dias_uteis
    ├── noturnas_sabados
    ├── noturnas_domingos
    ├── noturnas_feriados
    ├── noturnas_folgas
    ├── intervalo_dias_uteis
    ├── intervalo_sabados
    ├── intervalo_domingos
    ├── intervalo_feriados
    ├── intervalo_folgas
    ├── extras_autorizadas
    └── divisoes_noturnas
```

Cada tipo de dia terá:
- `controle_horas`: 'diario' | 'semanal' | 'mensal'
- `numero_faixas`: number (1-5)
- `faixas`: Array de { acima_de: number, coluna: number }

### 2. Novo Componente de Diálogo (`src/components/horarios/HorasExtrasConfigDialog.tsx`)

Criar um componente de diálogo modal que replica a interface Secullum:

**Layout:**
- Painel esquerdo: Lista navegável de categorias (Gerais, Dias Úteis, Sábados, etc.)
- Painel direito: Formulário específico para a categoria selecionada
- Rodapé: Botões "Concluir" e "Cancelar", seletor "Copiar do horário"

**Categorias (17 itens):**
1. Gerais
2. Dias Úteis
3. Sábados
4. Domingos
5. Feriados
6. Folgas
7. Dia Especial
8. Noturnas - Dias Úteis
9. Noturnas - Sábados
10. Noturnas - Domingos
11. Noturnas - Feriados
12. Noturnas - Folgas
13. Intervalo - Dias Úteis
14. Intervalo - Sábados
15. Intervalo - Domingos
16. Intervalo - Feriados
17. Intervalo - Folgas
18. Extras Autorizadas
19. Divisões Noturnas

### 3. Atualização do Formulário de Horário (`src/pages/cadastros/HorarioForm.tsx`)

- Adicionar estado para controlar a abertura do diálogo
- Vincular o terceiro botão (Grid3X3) para abrir o diálogo
- Armazenar a configuração de extras dentro do objeto Schedule

### 4. Atualização do Tipo Schedule

Adicionar campo `horas_extras_config` ao tipo `Schedule` para persistir as configurações vinculadas ao horário.

## Componentes de Interface

### Aba "Gerais"
Contém todos os checkboxes e selects globais mostrados na primeira imagem:
- Dropdown "Acumular" (Independentes/Diário/Semanal)
- Checkbox "Descontar faltas das extras" + dropdown tipo
- Checkbox "Descontar também das extras noturnas"
- Checkbox "Interjornada menor que" + input horas
- Checkbox "Calcular em coluna separada"
- Checkbox "Enviar horas para o banco de horas"
- Checkbox "Separar Extras Noturnas de Extras Normais"
- Checkbox "Separar Extras Intervalos..."
- Checkbox "Multiplicar extras pelo percentual"
- Checkbox "Habilitar multiplicador de faixas em banco de horas"
- Checkbox "Multiplicar somente se saldo for positivo"
- Checkbox "Agrupar extras de mesma porcentagem" (checked by default)
- Checkbox "Usar horas somente a partir do grupo de extras"

### Abas de Tipos de Dia
Cada aba de tipo de dia contém:
- Dropdown "Controle de horas" (Diário/Semanal/Mensal)
- Input numérico "Número de faixas" (1-5)
- Tabela dinâmica de faixas:
  | | Horas | Coluna |
  |---|---|---|
  | Acima de | 0 | 50 |
  | Acima de | 2 | 70 |

### Rodapé do Diálogo
- Botão "Concluir" (azul/cyan)
- Botão "Cancelar"
- Dropdown "Copiar do horário" (lista de horários existentes)

## Arquivos a Serem Modificados

| Arquivo | Ação |
|---------|------|
| `src/types/index.ts` | Adicionar interface HorasExtrasConfig |
| `src/components/horarios/HorasExtrasConfigDialog.tsx` | **CRIAR** - Componente principal do diálogo |
| `src/components/horarios/index.ts` | Exportar o novo componente |
| `src/pages/cadastros/HorarioForm.tsx` | Integrar o diálogo ao botão Grid3X3 |

## Fluxo de Dados

```text
1. Usuário clica no 3º ícone (Grid3X3) no header do HorarioForm
2. Dialog HorasExtrasConfigDialog abre com configurações atuais
3. Usuário navega pelas abas e configura parâmetros
4. Ao clicar "Concluir", as configurações são salvas no estado do formulário
5. Ao salvar o Horário, as configurações são persistidas junto com o Schedule
```

## Detalhes Técnicos

### Estado do Diálogo
```typescript
const [activeTab, setActiveTab] = useState('gerais');
const [config, setConfig] = useState<HorasExtrasConfig>(defaultHorasExtrasConfig);
```

### Estrutura de Faixas por Tipo de Dia
```typescript
interface FaixaExtra {
  acima_de: number;  // Horas (0, 2, 4, etc.)
  coluna: number;    // Percentual (50, 70, 100)
}

interface TipoDiaExtrasConfig {
  controle_horas: 'diario' | 'semanal' | 'mensal';
  numero_faixas: number;
  faixas: FaixaExtra[];
}
```

## Benefícios da Abordagem

1. **Configuração por Horário**: Cada turno pode ter suas próprias regras de extras
2. **Fidelidade ao Secullum**: Interface replica exatamente o sistema de referência
3. **Flexibilidade**: Suporta faixas múltiplas com diferentes percentuais
4. **Reaproveitamento**: Opção "Copiar do horário" permite duplicar configurações
5. **Integração**: Calcula automaticamente no motor de cálculo existente

