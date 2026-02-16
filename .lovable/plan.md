
# Corrigir Botoes e Elementos Sem Funcao

## Resumo

Analise completa do sistema identificou 4 areas com botoes/elementos interativos que estao sem funcao ou com funcionalidade incompleta.

## Problemas Encontrados

### 1. Pagina Ajuda - 3 Cards Sem Acao (src/pages/Ajuda.tsx)

Os cards "Documentacao", "Tutoriais em Video" e "Suporte" possuem `cursor-pointer` e efeito hover, mas nao tem nenhum `onClick`. Clicar neles nao faz nada.

**Correcao:** Adicionar acao adequada a cada card:
- **Documentacao**: Scroll para a secao de FAQ na mesma pagina
- **Tutoriais em Video**: Toast informando que tutoriais em video estarao disponiveis em breve
- **Suporte**: Abrir link mailto ou exibir dialog com informacoes de contato do suporte

### 2. HorasExtrasConfigDialog - Select "Copiar do horario" Sem Funcao (src/components/horarios/HorasExtrasConfigDialog.tsx)

O Select "Copiar do horario" no footer do dialog (linha 418) nao possui `onValueChange`. Selecionar um horario nao faz nada.

**Correcao:** Implementar a logica de copiar a configuracao de horas extras de outro horario quando selecionado. Ao selecionar um horario na lista, carregar o `horas_extras_config` desse horario do banco de dados e aplicar ao estado local do dialog.

### 3. ExtrasConfig - Campos "Regras Avancadas" Nao Salvam (src/pages/config/ExtrasConfig.tsx)

Os 4 campos da secao "Regras Avancadas" (Tolerancia Entrada, Tolerancia Saida, Adicional Noturno, Hora Noturna Reduzida) usam `defaultValue` em vez de estado controlado. Ao clicar em "Salvar Configuracao", essas informacoes sao perdidas e nao persistidas.

**Correcao:** Integrar esses campos ao estado `config` existente, usando valores controlados e salvando junto com as regras de distribuicao.

### 4. Integracoes - Status Incorreto e Botoes Enganosos (src/pages/config/Integracoes.tsx)

As integracoes "Lovable Cloud" e "Lovable AI (Gemini)" aparecem como "Nao configurado" quando na verdade ja estao ativas no projeto. O botao "Configurar" exibe toast dizendo para "solicitar ao desenvolvedor".

**Correcao:** Atualizar o status para refletir a realidade (Cloud esta conectado, AI esta disponivel). Mudar os botoes para mostrar "Conectado" com badge verde e remover mensagem de "solicitar ao desenvolvedor".

## Detalhes Tecnicos

### Arquivo: src/pages/Ajuda.tsx

- Adicionar `onClick` ao card Documentacao: scroll suave ate o Accordion de FAQ usando `document.getElementById`
- Adicionar `onClick` ao card Tutoriais: `toast({ title: 'Em breve', description: 'Tutoriais em video estarao disponiveis em breve.' })`
- Adicionar `onClick` ao card Suporte: `window.open('mailto:suporte@pontowebpro.com.br')` ou exibir dialog com email/telefone

### Arquivo: src/components/horarios/HorasExtrasConfigDialog.tsx

- Adicionar estado `const [copyFromId, setCopyFromId] = useState('')`
- Adicionar `onValueChange` ao Select que chama funcao para buscar config do horario selecionado via `supabase.from('schedules').select('horas_extras_config').eq('id', id)`
- Aplicar a config carregada ao `localConfig` do dialog

### Arquivo: src/pages/config/ExtrasConfig.tsx

- Expandir o tipo/estado `config` para incluir campos: `tolerancia_entrada`, `tolerancia_saida`, `adicional_noturno`, `hora_noturna_reduzida`
- Converter os inputs de `defaultValue` para `value` controlado com `onChange`
- Salvar esses campos junto com `saveExtraConfig`

### Arquivo: src/pages/config/Integracoes.tsx

- Atualizar o array `integracoes` para refletir status real: `supabase` com status `'conectado'`, `gemini` com status `'conectado'`
- Ajustar o texto e comportamento do botao "Configurar" para integracoes conectadas
- Mostrar informacoes uteis em vez de mensagem de "solicitar ao desenvolvedor"
