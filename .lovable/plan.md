

# Corrigir Dialogs de Afastamentos e Arquivos Fechando Imediatamente

## Problema

Os botoes "Novo Afastamento" e "Adicionar Documento" estao dentro de um `<form>` no FuncionarioForm. Como os `<Button>` nao possuem `type="button"`, o comportamento padrao do HTML e `type="submit"`, o que dispara o `handleSubmit` do formulario principal, salvando e redirecionando para a lista de funcionarios.

## Solucao

Adicionar `type="button"` em todos os botoes interativos dos componentes TabAfastamentos e TabArquivos que nao devem submeter o formulario pai.

## Mudancas

### 1. `src/components/funcionario/TabAfastamentos.tsx`

Adicionar `type="button"` nos seguintes botoes:
- Botao "Novo Afastamento" (linha 156)
- Botoes de editar e excluir na tabela (linhas 169, 171)
- Botoes "Cancelar" e "Salvar" no DialogFooter (linhas 196, 197)

### 2. `src/components/funcionario/TabArquivos.tsx`

Adicionar `type="button"` nos seguintes botoes:
- Botao "Adicionar Documento" (linha 193)
- Botoes de download e excluir na tabela (linhas 235, 241)
- Botoes "Cancelar" e "Salvar" no DialogFooter (linhas 288, 289)

### 3. `src/components/funcionario/TabDadosAdicionais.tsx` (preventivo)

Verificar e adicionar `type="button"` em qualquer botao que nao deva submeter o formulario.

## Detalhes Tecnicos

O problema ocorre porque no HTML, um `<button>` dentro de um `<form>` tem `type="submit"` por padrao. Quando o usuario clica em "Novo Afastamento", o click handler abre o dialog, mas o evento tambem faz submit do form pai, que chama `handleSubmit` e executa `navigate('/cadastros/funcionarios')`, fechando tudo.

A correcao e simples: adicionar `type="button"` para que esses botoes nao acionem o submit do formulario.
