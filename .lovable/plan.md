
# Auditoria Completa: Botões, Ícones e Ações do Sistema

## Resumo da Análise

Após analisar todos os arquivos do sistema minuciosamente, identifiquei **botões que funcionam corretamente** e **botões/ações que estão desativados ou sem funcionalidade**.

---

## BOTÕES E AÇÕES FUNCIONANDO CORRETAMENTE

### 1. Cartão Ponto (`CartaoPonto.tsx`)
| Elemento | Status | Observação |
|----------|--------|------------|
| Botão Salvar (Save) | ATIVO | Implementado com `handleSave()` |
| Navegação funcionário (setas) | ATIVO | `goToPreviousEmployee()` / `goToNextEmployee()` |
| Seleção de funcionário | ATIVO | Select funcional |
| Edição de horários | ATIVO | Dialogs e células editáveis |
| Checkboxes de flags | ATIVO | `setFlagOverride()` |
| Menu de contexto (justificativas) | ATIVO | `addJustificativa()` |
| Exportar CSV | ATIVO | `handleExportCSV()` |
| Assinatura digital | ATIVO | `handleSign()` |

### 2. Espelho de Ponto (`Espelho.tsx`)
| Elemento | Status | Observação |
|----------|--------|------------|
| Botão Imprimir | ATIVO | `window.print()` |
| Botão Exportar CSV | ATIVO | `handleExportCSV()` |
| Botão Assinar | ATIVO | `handleSign()` |
| Filtros (funcionário/mês/ano) | ATIVO | States controlados |

### 3. Funcionários (`Funcionarios.tsx`)
| Elemento | Status | Observação |
|----------|--------|------------|
| Novo Funcionário | ATIVO | `navigate('/cadastros/funcionarios/novo')` |
| Editar (Pencil) | ATIVO | `navigate(/cadastros/funcionarios/${emp.id})` |
| Excluir (Trash2) | ATIVO | `handleDelete(id)` com confirmação |
| Importar Funcionários | ATIVO | `handleImportFuncionarios()` |

### 4. Empresas (`Empresas.tsx`)
| Elemento | Status | Observação |
|----------|--------|------------|
| Nova Empresa | ATIVO | `navigate('/cadastros/empresas/nova')` |
| Editar (Pencil) | ATIVO | `navigate(/cadastros/empresas/${company.id})` |

### 5. Horários (`Horarios.tsx`)
| Elemento | Status | Observação |
|----------|--------|------------|
| Novo Horário | ATIVO | `navigate('/cadastros/horarios/novo')` |
| Excluir selecionados | ATIVO | `handleDeleteSelected()` |
| Ordenação | ATIVO | `handleSort()` |
| Paginação | ATIVO | Todas as 4 direções funcionando |

### 6. Departamentos e Funções
| Elemento | Status | Observação |
|----------|--------|------------|
| Adicionar | ATIVO | `handleNew()` |
| Editar (duplo clique) | ATIVO | `handleEdit()` |
| Excluir | ATIVO | `handleDelete()` |
| Salvar formulário | ATIVO | `handleSave()` |
| Cancelar | ATIVO | `handleCancel()` |

### 7. Escala Mensal (`EscalaMensal.tsx`)
| Elemento | Status | Observação |
|----------|--------|------------|
| Adicionar Tipo de Dia | ATIVO | `handleAddTipoDia()` |
| Editar Tipo de Dia | ATIVO | `handleEditTipoDia()` |
| Excluir Tipo de Dia | ATIVO | `handleDeleteTipoDia()` |
| Pincel de pintura | ATIVO | Drag-to-paint funcional |
| Seleção múltipla (Ctrl+Click) | ATIVO | `handleCellCtrlClick()` |

### 8. Configuração de Extras (`ExtrasConfig.tsx`)
| Elemento | Status | Observação |
|----------|--------|------------|
| Salvar Configuração | ATIVO | `handleSave()` |
| Selects de coluna | ATIVO | `handleColunaChange()` |

---

## BOTÕES E AÇÕES DESATIVADOS/SEM FUNCIONALIDADE

### 1. Empresas (`Empresas.tsx`) - Linha 128
```typescript
<Button variant="ghost" size="icon" disabled>
  <Trash2 className="w-4 h-4 text-muted-foreground" />
</Button>
```
**Problema**: Botão de excluir empresa está explicitamente `disabled` sem handler.

### 2. Feriados (`Feriados.tsx`) - Linhas 216-224
```typescript
<Button variant="ghost" size="icon">
  <Pencil className="w-4 h-4" />
</Button>
<Button variant="ghost" size="icon">
  <Trash2 className="w-4 h-4 text-destructive" />
</Button>
```
**Problema**: Botões de editar e excluir feriados NÃO têm `onClick` handlers.

### 3. Abonos (`Abonos.tsx`) - Linha 142
```typescript
<Button>Salvar</Button>
```
**Problema**: Botão Salvar no dialog de novo abono NÃO tem `onClick`. Os dados NÃO são persistidos.

### 4. Justificativas (`Justificativas.tsx`) - Linha 219
```typescript
<Button>Salvar</Button>
```
**Problema**: Botão Salvar no dialog de nova justificativa NÃO tem `onClick`. Os dados NÃO são persistidos.

### 5. Batidas (`Batidas.tsx`) - Linhas 151-155
```typescript
<Button variant="outline">
  <Download className="w-4 h-4 mr-2" />
  Exportar
</Button>
```
**Problema**: Botão de exportar NÃO tem `onClick`.

### 6. Relatório Resumo (`Resumo.tsx`) - Linha 127
```typescript
<Button variant="outline" onClick={handleExport}>
```
onde `handleExport` contém apenas:
```typescript
const handleExport = () => {
  // TODO: Implementar exportação Excel
  console.log('Exportando resumo...');
};
```
**Problema**: Exportação não implementada (apenas log).

### 7. Relatório Extras (`Extras.tsx`) - Linha 117
```typescript
<Button variant="outline">
  <Download className="w-4 h-4 mr-2" />
  Exportar
</Button>
```
**Problema**: Botão Exportar NÃO tem `onClick`.

### 8. Configuração REP (`RepConfig.tsx`) - Linha 21
```typescript
<Button>
  <Save className="w-4 h-4 mr-2" />
  Salvar
</Button>
```
**Problema**: Botão Salvar NÃO tem `onClick`. Configurações REP-P NÃO são persistidas.

### 9. Auditoria IA (`Auditoria.tsx`) - Linha 18
```typescript
<Button>
  <Play className="w-4 h-4 mr-2" />
  Executar Auditoria
</Button>
```
**Problema**: Botão "Executar Auditoria" NÃO tem `onClick`.

### 10. Integrações (`Integracoes.tsx`) - Linhas 70-77
```typescript
<Button variant="outline" size="sm">
  <Plug className="w-4 h-4 mr-2" />
  {int.status === 'conectado' ? 'Gerenciar' : 'Configurar'}
</Button>
<Button variant="ghost" size="sm">
  <ExternalLink className="w-4 h-4 mr-2" />
  Documentação
</Button>
```
**Problema**: Ambos os botões (Configurar/Gerenciar e Documentação) NÃO têm `onClick`.

### 11. Horários (`Horarios.tsx`) - Linha 146
```typescript
<Button variant="outline" size="icon" className="h-8 w-8 border-muted-foreground/30">
  <Filter className="w-4 h-4" />
</Button>
```
**Problema**: Botão de Filtro avançado NÃO tem `onClick`.

---

## Plano de Correção

### Etapa 1: Correções Críticas (Botões de Salvar)

**1.1 Abonos.tsx**
- Implementar `handleSaveAbono()` que persiste no localStorage
- Conectar ao botão Salvar

**1.2 Justificativas.tsx**
- Implementar `handleSaveJustificativa()` que persiste no localStorage
- Conectar ao botão Salvar

**1.3 RepConfig.tsx**
- Criar `handleSaveConfig()` que persiste configurações REP-P no localStorage
- Conectar ao botão Salvar

### Etapa 2: Correções de CRUD

**2.1 Feriados.tsx**
- Implementar `handleEditHoliday()` para edição
- Implementar `handleDeleteHoliday()` para exclusão
- Conectar aos botões Pencil e Trash2

**2.2 Empresas.tsx**
- Implementar `handleDeleteCompany()` com confirmação
- Remover `disabled` do botão de excluir

### Etapa 3: Correções de Exportação

**3.1 Batidas.tsx**
- Implementar `handleExport()` usando `exportEspelhoCSV` ou similar

**3.2 Resumo.tsx**
- Implementar `handleExport()` real para Excel/CSV

**3.3 Extras.tsx**
- Adicionar `onClick={handleExport}` e implementar função

### Etapa 4: Correções de Funcionalidades Secundárias

**4.1 Auditoria.tsx**
- Implementar `handleRunAudit()` que analisa inconsistências
- Exibir resultados em cards

**4.2 Integracoes.tsx**
- Botão Configurar: Implementar toast informando que requer Lovable Cloud
- Botão Documentação: Abrir link externo da documentação

**4.3 Horarios.tsx**
- Implementar dialog de filtros avançados ou remover ícone

---

## Arquivos a Modificar

| Arquivo | Alterações |
|---------|------------|
| `src/pages/cadastros/Feriados.tsx` | Adicionar handlers de edição/exclusão |
| `src/pages/cadastros/Empresas.tsx` | Ativar exclusão de empresas |
| `src/pages/movimentacoes/Abonos.tsx` | Implementar persistência de abonos |
| `src/pages/movimentacoes/Justificativas.tsx` | Implementar persistência de justificativas |
| `src/pages/movimentacoes/Batidas.tsx` | Implementar exportação |
| `src/pages/relatorios/Resumo.tsx` | Implementar exportação |
| `src/pages/relatorios/Extras.tsx` | Adicionar handler de exportação |
| `src/pages/relatorios/Auditoria.tsx` | Implementar execução de auditoria |
| `src/pages/config/RepConfig.tsx` | Implementar persistência de config |
| `src/pages/config/Integracoes.tsx` | Adicionar handlers nos botões |
| `src/pages/cadastros/Horarios.tsx` | Implementar filtro ou remover botão |
| `src/services/databaseService.ts` | Adicionar CRUD para abonos, justificativas, repConfig |

---

## Critérios de Aceite

1. Todos os botões de "Salvar" devem persistir dados no localStorage
2. Todos os botões de "Excluir" devem funcionar com confirmação
3. Todos os botões de "Editar" devem abrir o formulário/dialog correto
4. Todos os botões de "Exportar" devem gerar arquivo CSV
5. Nenhum botão visível deve estar sem funcionalidade
6. Toast de confirmação em todas as ações

---

## Impacto nos Usuários

- **Alto impacto**: Botões de Salvar que não salvam (Abonos, Justificativas, RepConfig)
- **Médio impacto**: Botões de Excluir/Editar desativados (Feriados, Empresas)
- **Baixo impacto**: Exportações não implementadas (podem usar prints temporariamente)
