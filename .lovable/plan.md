

# Sidebar - Estilo Secullum PontoWeb

## Analise da Imagem de Referencia

O menu do Secullum possui as seguintes caracteristicas visuais:

1. **Fundo branco/claro** (nao escuro como o atual)
2. **Itens de nivel superior**: icone cinza + texto escuro + seta chevron a direita
3. **Sub-itens**: indentados, com seta ">" como prefixo, texto em cor teal/link
4. **Sem bordas arredondadas** nos hovers - estilo flat e limpo
5. **Separacao visual** entre grupos de menu (linhas sutis)
6. **Fonte**: peso normal (~13-14px), Open Sans
7. **Item ativo**: indicador sutil (ponto colorido ou destaque de texto)
8. **Rodape**: "Ajuda" com chevron expansivel

## Mudancas Necessarias

### 1. `src/index.css` - Trocar sidebar para fundo claro
- `--sidebar-background`: branco (`0 0% 100%`)
- `--sidebar-foreground`: cinza escuro (`220 15% 40%`)
- `--sidebar-primary`: turquesa Secullum (manter)
- `--sidebar-accent`: cinza muito claro para hover (`210 14% 96%`)
- `--sidebar-border`: cinza claro (`220 13% 90%`)
- Manter dark mode com sidebar escuro

### 2. `src/components/layout/AppSidebar.tsx` - Reestilizar completamente

**Header/Logo:**
- Fundo branco, borda inferior cinza clara
- Logo + titulo em cor escura (nao branco)

**Itens de nivel superior (com filhos):**
- Icone cinza (`text-gray-500`) + texto escuro (`text-gray-700`) + chevron a direita
- Hover: fundo cinza muito sutil, sem border-radius
- Sem font-bold, usar font-normal ou font-medium

**Sub-itens:**
- Prefixo visual ">" (ChevronRight pequeno) antes do texto
- Texto em cor teal/link (`text-primary`)
- Hover: underline ou cor mais escura
- Item ativo: texto em negrito ou com indicador lateral

**Itens simples (Dashboard, Quiosque, Cartao Ponto):**
- Mesmo estilo dos itens de nivel superior
- Item ativo: indicador colorido (bolinha ou barra lateral)

**Rodape:**
- "Ajuda" com chevron expansivel (mesmo estilo dos grupos)
- "Sair" discreto
- Versao em texto pequeno

### 3. Espacamento e densidade
- Padding vertical reduzido nos itens (~6-8px)
- Sub-itens com padding-left maior para indentacao clara
- Sem `space-y-1` entre itens - usar border-bottom sutil entre grupos

## Resumo Visual

```text
+---------------------------+
| [Logo] PontoWeb Pro       |
|   REP-P Digital           |
+---------------------------+
| 🏠 Página Inicial     ●  |
|                           |
| 📋 Cadastros           ▼ |
|   › Empresas              |
|   › Funcionários          |
|   › Func. Demitidos       |
|   › Horários              |
|   › Departamentos         |
|   › Funções               |
|   › Feriados              |
|                           |
| ⏰ Movimentações        ▼ |
|   › Justificativas        |
|   › Abonos                |
|   › Escala Mensal         |
|                           |
| 📅 Cartão Ponto           |
|                           |
| 📊 Relatórios           ▼ |
| ⚙ Configurações         ▼ |
|                           |
+---------------------------+
| ❓ Ajuda                ▼ |
|                           |
| v2.0                      |
+---------------------------+
```

### Arquivos modificados:
1. `src/index.css` - Variaveis de cor do sidebar (light mode)
2. `src/components/layout/AppSidebar.tsx` - Layout, cores, espacamento, prefixos nos sub-itens

