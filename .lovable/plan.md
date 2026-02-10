

# Correcao: Exclusao de Empresa Nao Funciona

## Problema Identificado

O componente `AlertDialog` do Radix UI fecha automaticamente o dialog quando o botao `AlertDialogAction` e clicado. Isso dispara o `onOpenChange`, que executa `setDeleteId(null)` **antes** de a funcao `handleDelete` conseguir usar o `deleteId`. Resultado: `deleteId` ja e `null` quando o `handleDelete` executa, e o `return` na primeira linha impede qualquer acao.

Alem disso, para empresas que possuem funcionarios vinculados (ANJOLAV INDUSTRIAL, ANJOVAL CLARIOS, ANJOLAV RESIDENCIAL), a exclusao e corretamente bloqueada pelo codigo. Porem, a mensagem de erro pode nao estar aparecendo devido ao mesmo problema de timing.

## Solucao

Corrigir o `AlertDialogAction` para prevenir o fechamento automatico e garantir que `deleteId` esteja disponivel durante a execucao assincrona.

## Detalhes Tecnicos

### Arquivo: `src/pages/cadastros/Empresas.tsx`

1. **Alterar o `AlertDialogAction`** para usar `event.preventDefault()` no `onClick`, impedindo o fechamento automatico do dialog antes de o handler async completar.

2. **Mover o `setDeleteId(null)`** para dentro do `handleDelete`, garantindo que so e chamado apos a conclusao da operacao.

Mudanca principal:

```tsx
// ANTES (bugado):
<AlertDialogAction onClick={handleDelete}>

// DEPOIS (corrigido):
<AlertDialogAction onClick={(e) => { e.preventDefault(); handleDelete(); }}>
```

A funcao `handleDelete` ja possui `setDeleteId(null)` no final, entao o dialog fechara corretamente apos a operacao concluir (tanto sucesso quanto erro).

