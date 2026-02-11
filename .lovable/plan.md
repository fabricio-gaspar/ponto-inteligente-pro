
## Construir a Tabela Completa do Cartao Ponto (Clone Secullum)

### Situacao Atual

O arquivo `CartaoPonto.tsx` possui toda a logica de negocios (calculo de horas, edicoes manuais, flags, justificativas), mas a tabela **nao esta renderizada**. No lugar, ha apenas um texto placeholder: "Tabela de cartao ponto carregada com X dias."

### O que sera construido

Uma tabela de alta densidade fiel ao screenshot do Secullum, com todas as colunas e funcionalidades interativas.

### Colunas da Tabela (conforme imagem)

| Coluna | Tipo | Funcionalidade |
|--------|------|---------------|
| Data | Texto | DD/MM/YYYY - DDD (Domingos em vermelho) |
| Entrada 1 | Horario editavel | Click abre dialog de edicao, checkbox ao lado |
| Saida 1 | Horario editavel | Idem |
| Entrada 2 | Horario editavel | Idem |
| Saida 2 | Horario editavel | Idem |
| Entrada 3 | Horario editavel | Idem |
| Saida 3 | Horario editavel | Idem |
| Ajuste | Texto | Mostra ajustes manuais |
| Abono 2 | Texto | Campo de abono |
| Abono 3 | Texto | Campo de abono |
| Abono 4 | Texto | Campo de abono |
| Observacoes | Texto | Notas do dia |
| Almoco Livre | Checkbox | Flag dinamica com override |
| Compensado | Checkbox | Flag dinamica com override |
| Neutro | Checkbox | Flag dinamica com override |
| Folga | Checkbox | Flag dinamica com override |
| Refeicao | Checkbox | Flag dinamica com override |

### Regras Visuais (conforme imagem)

- **Domingos**: texto da data em vermelho (ex: "01/02/2026 - Dom" em vermelho)
- **Sabados**: texto normal, fundo levemente diferente
- **Dias uteis**: fundo branco
- **Horarios editados manualmente**: indicador visual (fundo amarelo claro)
- **Checkboxes de flags**: checked em azul (conforme imagem), interativos

### Funcionalidades Interativas

1. **Click em celula de horario**: abre dialog de edicao (ja implementado no codigo)
2. **Checkbox ao lado do horario**: seleciona o ponto para acoes em lote
3. **Checkboxes de flags**: toggle direto que persiste via `setFlagOverride`
4. **Menu de contexto (right-click)**: editar, excluir horario, adicionar justificativa
5. **Botao Salvar**: persiste todas as alteracoes no banco

### Arquivo a Modificar

**1 arquivo**: `src/pages/CartaoPonto.tsx`

### Secao Tecnica

Substituir o placeholder (linhas 347-350) pela tabela completa:

```text
<table> com:
  - <thead> fixo (sticky) com nomes das colunas
  - <tbody> iterando gridRows
    - Cada linha renderiza:
      - Data formatada DD/MM/YYYY - DDD
      - 6 celulas de horario (e1, s1, e2, s2, e3, s3)
        - Valor via getTimeValue() para aplicar edits manuais
        - Checkbox ao lado de cada horario
        - onClick -> openEditDialog()
        - ContextMenu com opcoes Editar/Excluir
      - Colunas Ajuste, Abono 2-4, Observacoes (vazias por agora)
      - 5 checkboxes de flags usando getFlagValue/setFlagOverride
```

A logica de dados ja existe no componente:
- `gridRows` contem todos os dias calculados
- `getTimeValue()` aplica edicoes manuais sobre batidas originais
- `isManuallyEdited()` detecta celulas editadas
- `getFlagValue()` / `setFlagOverride()` gerenciam flags com overrides
- `openEditDialog()` / `saveManualEdit()` gerenciam edicao inline
- `handleSave()` persiste tudo no banco via `saveTimecardEdits()`

Estilos das linhas:
- Domingo (dayOfWeek === 0): `text-red-500` na data
- Sabado (dayOfWeek === 6): fundo `bg-slate-50`
- Feriado: fundo `bg-red-50`
- Dia normal: fundo `bg-white`
