

## Departamento como Combobox no Resumo Mensal

### O que muda

O campo "Departamento" nos filtros do Resumo Mensal sera trocado de um Select simples para um Combobox com busca, permitindo digitar para filtrar departamentos rapidamente.

### Detalhes Tecnicos

**Arquivo: `src/pages/relatorios/Resumo.tsx`**

1. Adicionar imports de `Popover`, `PopoverTrigger`, `PopoverContent` e `Command`, `CommandInput`, `CommandList`, `CommandEmpty`, `CommandGroup`, `CommandItem`
2. Adicionar import de `Check` e `ChevronsUpDown` do lucide-react
3. Substituir o bloco do Select de Departamento (atualmente usando `Select`/`SelectTrigger`/`SelectContent`/`SelectItem`) por um Popover+Command pattern:
   - Um botao trigger que mostra o departamento selecionado (ou "Todos" quando nenhum filtro)
   - Um popover com campo de busca (CommandInput)
   - Lista de departamentos filtravel por texto
   - Opcao "Todos" no topo da lista
   - Check icon no item selecionado
4. Adicionar um state `openDeptCombo` para controlar a abertura do popover

Nenhuma outra logica do relatorio sera alterada - apenas a interface do filtro de departamento.
