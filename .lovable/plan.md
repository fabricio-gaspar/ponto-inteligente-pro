
# Plano: Melhorias na Escala Mensal

## Objetivo
Implementar melhorias na tela de Escala Mensal para permitir múltiplos tipos de dia (paleta de cores), adicionar guia de uso, botão salvar e sistema de distribuição inteligente de funcionários.

---

## Seção 1: Sistema Atual - Análise

O sistema **já permite** criar múltiplos tipos de dia (cores diferentes), mas faltam:
1. **Guia visual** explicando como aplicar as cores no calendário
2. **Botão Salvar explícito** para dar feedback ao usuário
3. **Sistema de distribuição inteligente** para otimizar folgas

---

## Seção 2: Melhorias a Implementar

### 2.1 Guia de Uso (Help Card)
Adicionar um card colapsável com instruções visuais:

| Ação | Como Fazer |
|------|-----------|
| Criar tipo de dia | Clique no botão "+" na tabela inferior |
| Editar tipo | Dê duplo clique na linha ou selecione e clique no lápis |
| Aplicar cor no calendário | Clique na célula do dia desejado e escolha o tipo |
| Seleção múltipla | Use Shift+Click para selecionar vários dias seguidos |
| Remover tipo | Selecione a linha e clique no botão "-" |

### 2.2 Botão Salvar com Feedback
Adicionar um botão "Salvar Tudo" no header que:
- Salva todas as escalas modificadas de uma vez
- Exibe toast de confirmação
- Indica visualmente quando há alterações não salvas

### 2.3 Sistema de Distribuição Inteligente
Implementar algoritmo que analisa as escalas e sugere redistribuição:
- Identifica dias com muitos funcionários folgando
- Sugere trocas para equilibrar a cobertura
- Exibe alertas visuais nos dias problemáticos

---

## Seção 3: Arquivos a Modificar

| Arquivo | Alteração |
|---------|-----------|
| `src/pages/movimentacoes/EscalaMensal.tsx` | Adicionar guia, botão salvar, e lógica de distribuição |
| `src/components/horarios/DistribuicaoHelper.tsx` | Novo componente com análise de distribuição |

---

## Seção Técnica: Detalhes de Implementação

### Interface do Guia de Uso (Card Colapsável)

```text
+-----------------------------------------------------------+
| 📖 COMO USAR A ESCALA MENSAL                    [Expandir] |
+-----------------------------------------------------------+
| Se expandido:                                              |
| +---------------------------------------------------------+|
| | 1. CRIAR TIPOS DE DIA                                   ||
| |    - Clique no botão [+] na seção "Tipos de Dia"        ||
| |    - Defina Sigla (ex: DIA, FGO), Nome e Cor            ||
| |    - Marque "É Folga" se for dia não trabalhado         ||
| +---------------------------------------------------------+|
| | 2. PINTAR O CALENDÁRIO                                  ||
| |    - Clique em qualquer célula do grid do funcionário   ||
| |    - Escolha o tipo de dia no menu que aparece          ||
| |    - Use Shift+Click para selecionar vários dias        ||
| +---------------------------------------------------------+|
| | 3. SALVAR                                               ||
| |    - As alterações são salvas automaticamente           ||
| |    - Clique em "Salvar" para confirmar todas de uma vez ||
| +---------------------------------------------------------+|
+-----------------------------------------------------------+
```

### Algoritmo de Distribuição Inteligente

```typescript
interface DistribuicaoAnalise {
  dia: number;
  folgando: string[]; // IDs dos funcionários folgando
  trabalhando: string[]; // IDs dos funcionários trabalhando
  alerta: 'ok' | 'warning' | 'critical';
  mensagem: string;
}

const analisarDistribuicao = (
  employees: Employee[],
  escalas: Map<string, EscalaMensal>,
  tiposDia: TipoDia[],
  daysCount: number
): DistribuicaoAnalise[] => {
  const analise: DistribuicaoAnalise[] = [];
  const totalFuncionarios = employees.length;
  
  for (let dia = 0; dia < daysCount; dia++) {
    const folgando: string[] = [];
    const trabalhando: string[] = [];
    
    employees.forEach(emp => {
      const escala = escalas.get(emp.id);
      const tipoId = escala?.dias[dia] || '';
      const tipo = tiposDia.find(t => t.id === tipoId);
      
      if (tipo?.is_folga) {
        folgando.push(emp.id);
      } else {
        trabalhando.push(emp.id);
      }
    });
    
    const percentFolgando = (folgando.length / totalFuncionarios) * 100;
    
    let alerta: 'ok' | 'warning' | 'critical' = 'ok';
    let mensagem = '';
    
    if (percentFolgando > 50) {
      alerta = 'critical';
      mensagem = `${folgando.length}/${totalFuncionarios} funcionários folgando (${percentFolgando.toFixed(0)}%)`;
    } else if (percentFolgando > 30) {
      alerta = 'warning';
      mensagem = `${folgando.length} funcionários folgando`;
    }
    
    analise.push({ dia, folgando, trabalhando, alerta, mensagem });
  }
  
  return analise;
};
```

### Indicador Visual no Grid

Os dias com alertas terão indicadores visuais:
- **Warning (30-50% folgando):** Borda amarela no cabeçalho do dia
- **Critical (>50% folgando):** Borda vermelha + ícone de alerta

### Botão Salvar no Header

```text
+-----------------------------------------------------------+
| 📅 ESCALAS MENSAIS                    [Salvar] [📋] [🖨️] |
+-----------------------------------------------------------+
```

O botão "Salvar":
- Fica verde quando não há alterações pendentes
- Fica laranja quando há alterações não salvas
- Exibe toast "Escalas salvas com sucesso!" ao clicar

### Painel de Distribuição (Opcional)

Adicionar um painel lateral ou inferior mostrando resumo:

```text
+----------------------------------+
| ANÁLISE DE COBERTURA            |
+----------------------------------+
| Dia 15 ⚠️ 4/10 folgando (40%)   |
| Dia 22 ❌ 6/10 folgando (60%)   |
| Dia 23 ❌ 5/10 folgando (50%)   |
+----------------------------------+
| 💡 Sugestão: Redistribuir folgas|
|    dos dias 22 e 23 para dias   |
|    com melhor cobertura.        |
+----------------------------------+
```

---

## Resumo das Entregas

1. Card colapsável com guia "Como Usar a Escala Mensal"
2. Botão "Salvar" no header com indicador de alterações pendentes
3. Análise automática de distribuição de funcionários por dia
4. Indicadores visuais de alerta nos dias com pouca cobertura
5. Painel de sugestões para otimizar a escala

---

## Fluxo de Uso Após Implementação

1. Usuário acessa **Movimentações > Escalas Mensais**
2. Lê o guia de uso (se precisar)
3. Cria tipos de dia com cores diferentes (DIA = verde, FGO = rosa)
4. Clica nas células do calendário para atribuir os tipos
5. Sistema analisa e mostra alertas nos dias problemáticos
6. Usuário ajusta a escala baseado nas sugestões
7. Clica em "Salvar" para confirmar todas as alterações
