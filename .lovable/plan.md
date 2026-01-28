
# Plano: Simplificação da Tela Escala Mensal

## Objetivo
Simplificar o formulário "Novo Tipo de Dia" na tela de Escala Mensal, removendo todos os campos técnicos de horário e mantendo apenas Sigla, Nome, Cor e a flag "É Folga". A configuração detalhada de horários será centralizada no menu "Horários".

---

## Seção 1: Simplificar o Editor de Tipo de Dia

### Arquivo: `src/components/horarios/TipoDiaEditor.tsx`

Remover os seguintes elementos do formulário:

| Campo a Remover | Motivo |
|-----------------|--------|
| Horários (E1-S3) | Configuração feita no menu Horários |
| Tempo +/- | Configuração feita no menu Horários |
| Tol. Extra / Tol. Falta | Configuração feita no menu Horários |
| Fechamento / Carga | Calculado automaticamente pelo Horário |
| Almoço Livre | Configuração feita no menu Horários |
| Compensado | Configuração feita no menu Horários |
| Neutro | Configuração feita no menu Horários |
| Somar T | Configuração feita no menu Horários |
| É Hora Extra | Configuração feita no menu Horários |

Manter apenas:
- Sigla (obrigatório)
- Nome (obrigatório)
- Cor (seletor de cores)
- É Folga (checkbox)

---

## Seção 2: Simplificar a Tabela de Tipos de Dia

### Arquivo: `src/pages/movimentacoes/EscalaMensal.tsx`

A tabela inferior que lista os tipos de dia será simplificada para mostrar apenas:

| Coluna | Descrição |
|--------|-----------|
| Cor | Quadrado colorido |
| Sigla | Código curto (DIA, FGO, FER) |
| Nome | Descrição completa |
| É Folga | Indicador visual (Sim/Não) |

Remover todas as colunas de horários, tolerâncias e flags técnicas.

---

## Seção 3: Atualizar Tipo de Dados (Opcional)

### Arquivo: `src/types/index.ts`

Os campos técnicos podem ser mantidos na interface `TipoDia` para compatibilidade, mas serão preenchidos com valores padrão ao salvar:

```text
// Campos mantidos mas com valores padrão
entrada1: '' (vazio)
saida1: '' (vazio)
carga: '00:00'
tempo_mais_menos: ''
tolerancia_extra: 0
tolerancia_falta: 0
almoco_livre: false
compensado: false
neutro: false
fechamento: '0'
somar_t: false
is_extra: false
```

---

## Seção Técnica: Detalhes de Implementação

### Novo Formulário TipoDiaEditor (Simplificado)

```text
+----------------------------------+
|       Novo Tipo de Dia           |
+----------------------------------+
| Sigla *        Nome *            |
| [T1   ]        [Turno Manhã    ] |
+----------------------------------+
| Cor                              |
| [□][□][□][□][□][□][□][□][□][□]  |
+----------------------------------+
| [x] É Folga                      |
+----------------------------------+
|          [Cancelar] [Salvar]     |
+----------------------------------+
```

### Nova Tabela de Tipos (Simplificada)

```text
+-------+--------+------------------+---------+
| Cor   | Sigla  | Nome             | Folga   |
+-------+--------+------------------+---------+
| [██]  | DIA    | DIA DE TRABALHO  | Não     |
| [██]  | FGO    | FOLGA            | Sim     |
| [██]  | FER    | FÉRIAS           | Sim     |
| [██]  | ATE    | ATESTADO         | Sim     |
+-------+--------+------------------+---------+
```

---

## Arquivos a Modificar

| Arquivo | Alteração |
|---------|-----------|
| `src/components/horarios/TipoDiaEditor.tsx` | Remover campos técnicos, manter só Sigla/Nome/Cor/Folga |
| `src/pages/movimentacoes/EscalaMensal.tsx` | Simplificar tabela de tipos de dia |

---

## Fluxo de Uso Após a Mudança

1. **Cadastro de Horários** (menu Horários):
   - Define horários de trabalho detalhados
   - Configura tolerâncias, extras, carga horária

2. **Escala Mensal** (menu Movimentações):
   - Cria siglas simples (DIA = trabalho, FGO = folga)
   - Atribui cores para identificação visual
   - Pinta o calendário do funcionário com as siglas

3. **Sistema**:
   - Quando a sigla NÃO é folga, aplica as regras do Horário do funcionário
   - Quando a sigla É folga, considera o dia como não trabalhado

---

## Resumo das Entregas

1. Simplificar formulário TipoDiaEditor para 4 campos apenas
2. Remover tabela complexa de tipos e substituir por versão compacta
3. Manter campos técnicos com valores padrão para compatibilidade
4. Lógica: "É Folga" determina se o sistema aplica ou não as regras do Horário
