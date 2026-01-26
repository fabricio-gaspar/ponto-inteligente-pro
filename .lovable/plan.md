
## Plano: Sistema de Horário Mensal com Cores e Siglas

### Objetivo
Implementar o sistema de configuração de horário MENSAL como mostrado na imagem do Secullum, incluindo:
- Grid visual de 31 dias
- Sistema de "Tipos de Dia" com cores e siglas
- Lógica para atribuir funcionários a escalas mensais

---

### 1. Novos Tipos de Dados

Atualizar `src/types/index.ts` para suportar o sistema mensal:

```text
// Tipo de Dia (para criar paleta de turnos)
TipoDia {
  id: string
  sigla: string (ex: "T1", "FO", "N1")
  nome: string (ex: "Turno Manhã", "Folga")
  cor: string (hex, ex: "#4CAF50")
  entrada1: string
  saida1: string
  entrada2: string
  saida2: string
  entrada3: string
  saida3: string
  carga: string
  is_folga: boolean
  is_extra: boolean
}

// Configuração Mensal do Horário
ScheduleMonthlyConfig {
  tipos_dia: TipoDia[]
  escala_padrao: string[] (31 posições com IDs de TipoDia)
}

// Escala Mensal Individual do Funcionário
EscalaMensal {
  id: string
  employee_id: string
  horario_id: string
  ano: number
  mes: number (1-12)
  dias: string[] (31 posições com IDs de TipoDia)
  created_at: string
  updated_at: string
}
```

Atualizar interface `Schedule`:
```text
Schedule {
  ...campos existentes
  config: ScheduleWeekConfig | ScheduleMonthlyConfig
}
```

---

### 2. Estrutura da Interface (HorarioForm.tsx)

Quando `tipo === 'MENSAL'`, mostrar:

```text
┌─────────────────────────────────────────────────────────────────────────────┐
│ [⏰] HORÁRIO                                                                 │
├─────────────────────────────────────────────────────────────────────────────┤
│ Número *        [1___]                                                       │
│ Descrição *     [ESCALA MENSAL 12x36______________]                         │
│ Tipo de Horário [Mensal ▼]                                                  │
│ [  ] Horário desativado                                                     │
├─────────────────────────────────────────────────────────────────────────────┤
│ TIPOS DE DIA (Paleta de Cores)                                   [+ Novo]  │
├─────────────────────────────────────────────────────────────────────────────┤
│ ┌─────┬──────────────────┬───────┬───────────────────────────────┬───────┐ │
│ │Sigla│ Nome             │ Cor   │ Horários                      │ Carga │ │
│ ├─────┼──────────────────┼───────┼───────────────────────────────┼───────┤ │
│ │ T1  │ Turno Manhã      │ [███] │ 06:00-12:00 / 13:00-15:00     │ 08:00 │ │
│ │ T2  │ Turno Tarde      │ [███] │ 14:00-18:00 / 19:00-23:00     │ 08:00 │ │
│ │ N1  │ Turno Noite      │ [███] │ 22:00-06:00                   │ 08:00 │ │
│ │ FO  │ Folga            │ [███] │ -                             │ 00:00 │ │
│ │ FE  │ Férias           │ [███] │ -                             │ 00:00 │ │
│ │ DS  │ DSR              │ [███] │ -                             │ 00:00 │ │
│ └─────┴──────────────────┴───────┴───────────────────────────────┴───────┘ │
├─────────────────────────────────────────────────────────────────────────────┤
│ ESCALA PADRÃO MENSAL (clique para atribuir tipo de dia)                     │
├─────────────────────────────────────────────────────────────────────────────┤
│   1    2    3    4    5    6    7    8    9   10   11   12   ...   31      │
│ ┌────┬────┬────┬────┬────┬────┬────┬────┬────┬────┬────┬────┬───────────┐  │
│ │ T1 │ T1 │ T1 │ T1 │ T1 │ FO │ DS │ T1 │ T1 │ T1 │ T1 │ T1 │    ...    │  │
│ │ 🟢 │ 🟢 │ 🟢 │ 🟢 │ 🟢 │ 🟡 │ 🔴 │ 🟢 │ 🟢 │ 🟢 │ 🟢 │ 🟢 │           │  │
│ └────┴────┴────┴────┴────┴────┴────┴────┴────┴────┴────┴────┴───────────┘  │
├─────────────────────────────────────────────────────────────────────────────┤
│ * Preenchimento obrigatório                        [Salvar]  [Cancelar]     │
└─────────────────────────────────────────────────────────────────────────────┘
```

---

### 3. Componentes a Criar

#### 3.1 TipoDiaEditor (Modal/Dialog)
Dialog para criar/editar um tipo de dia:
- Campo Sigla (max 3 caracteres)
- Campo Nome
- Seletor de Cor (paleta pré-definida ou color picker)
- 6 campos de horário (entrada1/saida1, entrada2/saida2, entrada3/saida3)
- Checkbox "É folga"
- Checkbox "É hora extra"
- Cálculo automático de carga

#### 3.2 PaletaTiposDia
Lista visual dos tipos de dia cadastrados:
- Cards coloridos com sigla e nome
- Botões de editar/excluir
- Botão "Adicionar novo tipo"

#### 3.3 GridEscalaMensal
Grid interativo de 31 dias:
- Ao clicar em uma célula, abre popover com paleta de tipos
- Célula mostra sigla e cor de fundo do tipo selecionado
- Suporte a seleção múltipla (arrastar ou Shift+click)

---

### 4. Cores Pré-definidas

Paleta de cores sugeridas para turnos:
```text
Verde claro    #4CAF50  - Trabalho normal
Verde escuro   #2E7D32  - Turno matutino
Azul           #2196F3  - Turno vespertino
Roxo           #9C27B0  - Turno noturno
Amarelo        #FFEB3B  - Folga
Laranja        #FF9800  - Compensação
Vermelho claro #EF5350  - DSR/Domingo
Vermelho       #F44336  - Feriado
Cinza          #9E9E9E  - Afastamento
Rosa           #E91E63  - Férias
```

---

### 5. Lógica de Atribuição de Funcionários

#### 5.1 Fluxo de Atribuição

Quando funcionário é vinculado a um horário MENSAL:
1. Sistema cria automaticamente EscalaMensal para o mês atual
2. Copia a escala_padrao do horário para a escala individual
3. Gestor pode ajustar escala individual do funcionário

#### 5.2 Navegação para Escala do Funcionário

No formulário do funcionário (FuncionarioForm), quando horário selecionado for MENSAL:
- Mostrar botão "Configurar Escala Mensal"
- Abrir modal/página com grid de 31 dias
- Permitir customização individual

#### 5.3 Nova Página: Escala Mensal

Criar `src/pages/movimentacoes/EscalaMensal.tsx`:
- Seletor de mês/ano
- Lista de funcionários com horário mensal
- Grid visual por funcionário
- Cópia rápida de escalas entre funcionários
- Impressão/exportação

---

### 6. Atualização do DatabaseService

Adicionar funções:
```text
// Tipos de Dia
createTipoDia(data): TipoDia
updateTipoDia(id, data): TipoDia
deleteTipoDia(id): boolean

// Escalas Mensais
getEscalasMensais(ano, mes): EscalaMensal[]
getEscalaMensal(employeeId, ano, mes): EscalaMensal
createEscalaMensal(data): EscalaMensal
updateEscalaMensal(id, data): EscalaMensal
gerarEscalaMensalFromPadrao(employeeId, horarioId, ano, mes): EscalaMensal
```

---

### 7. Integração com Cartão Ponto

Atualizar `CartaoPonto.tsx` para:
- Detectar se funcionário usa horário MENSAL
- Buscar EscalaMensal do funcionário para o mês
- Para cada dia, buscar TipoDia correspondente
- Usar horários do TipoDia para cálculos

---

### Arquivos a Criar/Modificar

| Arquivo | Ação | Descrição |
|---------|------|-----------|
| `src/types/index.ts` | Modificar | Adicionar TipoDia, ScheduleMonthlyConfig, EscalaMensal |
| `src/pages/cadastros/HorarioForm.tsx` | Modificar | Adicionar seção MENSAL com paleta e grid |
| `src/components/horarios/TipoDiaEditor.tsx` | Criar | Dialog para criar/editar tipo de dia |
| `src/components/horarios/PaletaTiposDia.tsx` | Criar | Lista de tipos de dia |
| `src/components/horarios/GridEscalaMensal.tsx` | Criar | Grid interativo de 31 dias |
| `src/pages/movimentacoes/EscalaMensal.tsx` | Criar | Página de gestão de escalas mensais |
| `src/services/databaseService.ts` | Modificar | Funções de CRUD para tipos e escalas |
| `src/pages/CartaoPonto.tsx` | Modificar | Integrar cálculos com escala mensal |

---

### Fluxo de Uso

1. **Criar Horário Mensal**
   - Admin cria novo horário com tipo "Mensal"
   - Define tipos de dia (turnos, folgas, etc.) com cores e siglas
   - Configura escala padrão de 31 dias

2. **Atribuir Funcionário**
   - No cadastro do funcionário, seleciona horário mensal
   - Sistema gera automaticamente escala para o mês

3. **Ajustar Escala Individual**
   - Gestor acessa "Escala Mensal" em Movimentações
   - Ajusta dias específicos para cada funcionário
   - Sistema salva escala customizada

4. **Cálculos Automáticos**
   - Cartão Ponto usa escala mensal do funcionário
   - Para cada dia, busca horários do tipo de dia atribuído
   - Calcula normais, extras, faltas conforme regras
