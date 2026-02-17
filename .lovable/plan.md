

## Adicionar Link do Portal do Funcionario no Menu Lateral

O Portal do Funcionario ja existe no sistema (rota `#/portal`), mas nao tem um link no menu lateral para acessa-lo facilmente. Vou adicionar.

### Alteracao

**`src/components/layout/AppSidebar.tsx`**

- Adicionar um novo item no array `menuItems`, logo abaixo de "Quiosque":
  - Titulo: "Portal Funcionario"
  - Icone: `UserCircle` (do lucide-react)
  - Link: `/portal`
- Como o portal abre em layout proprio (sem o sidebar do admin), o link vai funcionar como navegacao normal — ao clicar, o usuario sera levado a tela de login do portal.

### Resultado

O menu lateral passara a ter:

```text
Pagina Inicial
Quiosque
Portal Funcionario   <-- NOVO
Cadastros
  ...
```

Nenhuma outra alteracao necessaria. O portal ja funciona de forma independente.
