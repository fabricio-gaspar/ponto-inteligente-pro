

# Menu Lateral - Elegante e Moderno

## Conceito

Trocar o visual cinza/flat atual por um sidebar escuro e sofisticado, com fundo em tom dark navy, texto branco, e acentos na cor primaria (laranja/teal). Isso cria contraste elegante com o conteudo claro da pagina.

## Mudancas

### 1. `src/index.css` - Variaveis do sidebar (light mode)

Substituir as variaveis do sidebar para um visual dark elegante:

```text
--sidebar-background: 220 20% 16%    (dark navy, quase preto azulado)
--sidebar-foreground: 220 10% 85%    (cinza claro/branco suave)
--sidebar-primary: 20 90% 48%        (manter laranja primario)
--sidebar-primary-foreground: 0 0% 100%
--sidebar-accent: 220 20% 22%        (navy levemente mais claro para hover)
--sidebar-accent-foreground: 0 0% 98%
--sidebar-border: 220 15% 24%        (borda sutil, quase invisivel)
```

### 2. `src/components/layout/AppSidebar.tsx` - Reestilizar

**Header/Logo:**
- Texto do titulo em branco (`text-white`)
- Subtitulo em tom claro com opacidade (`text-white/50`)

**Itens de menu:**
- Icones e texto em branco/cinza claro (`text-white/70`)
- Hover: fundo levemente mais claro (`bg-white/5`) com transicao suave
- Item ativo: fundo com acento primario sutil (`bg-primary/15`) + texto primario + barra lateral colorida
- Remover `border-b` dos itens para visual mais limpo

**Sub-itens:**
- Fundo levemente mais escuro na area expandida (`bg-black/10`)
- ChevronRight em cor primaria para o item ativo
- Hover suave com `bg-white/5`

**Rodape:**
- "Ajuda" e "Sair" em tons claros
- Versao em branco com opacidade baixa

### Arquivos modificados:
1. `src/index.css` - Variaveis de cor do sidebar
2. `src/components/layout/AppSidebar.tsx` - Classes de estilo dos itens

