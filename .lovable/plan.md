
Objetivo
- Parar a confusão “Espelho não puxa corretamente” quando o dia é FOLGA (ex.: 01 e 02/01 do Ademir).
- Garantir que o Espelho mostre claramente quando um dia é “Folga” (e opcionalmente qual “Tipo de Dia” da Escala Mensal foi aplicado), em vez de apenas “-”.

O que está acontecendo (análise)
1) O Cartão Ponto e o Espelho usam fontes diferentes de “como renderizar” um dia sem marcação:
   - Cartão Ponto (src/pages/CartaoPonto.tsx) tem uma regra visual explícita: quando o dia é folga, ele imprime “Folga” dentro das células de horários (renderTimeCell retorna uma célula com texto “Folga” e fundo verde-oliva).
   - Espelho (src/pages/relatorios/Espelho.tsx) NÃO tem essa regra visual. Ele renderiza as células assim:
     - `{row.e1 || '-'}` (e similares)
     - Se não há batida, aparece “-”, mesmo quando o dia é folga pela Escala Mensal.
2) Isso faz parecer que o Espelho “não está puxando a escala”, mas na prática ele está:
   - O Espelho chama `generateTimecard()` (src/services/timecardService.ts).
   - `generateTimecard()` para horário mensal usa `getEscalaMensal()` e determina `isFolga` por `tipoDia?.is_folga` (e também `holiday` atualmente).
   - Só que o Espelho não “imprime a palavra Folga” na UI, então folga vira “-”.

Por que você tem razão sobre 01 e 02
- Se 01 e 02 estão como Folga na Escala Mensal, então o correto é o Espelho evidenciar isso.
- Hoje, ele pode estar “correto nos dados”, mas “ruim na apresentação”.

Mudanças propostas (o que vou implementar)
A) Melhorar a UI do Espelho para exibir Folga claramente
Arquivo: src/pages/relatorios/Espelho.tsx

1) Adicionar uma função helper para renderizar célula de horário no Espelho:
   - Se `row.folga === true`: mostrar “Folga” (em vez de “-”) nas colunas E1/S1/E2/S2/E3/S3.
   - Se `row.holiday` e você quiser: pode mostrar “Feriado” (ou “Feriado: {descricao}”) — isso é opcional; o essencial é “Folga”.
   - Caso contrário: manter `{hora || '-'}`.

2) Ajustar o estilo das linhas:
   - Se `row.folga`: aplicar um background parecido com o Cartão Ponto (ex.: verde-oliva suave) para bater o visual e reduzir confusão.
   - Manter diferenciação de domingo/feriado como já existe, mas dar prioridade visual para folga (porque folga é o “estado do dia” na escala).

Resultado esperado:
- No Espelho, 01 e 02/01 do Ademir vão aparecer claramente como “Folga” (não só “-”).
- Visualmente fica alinhado com o Cartão Ponto.

B) (Opcional, mas recomendado) Mostrar o “Tipo de Dia” no Espelho
Arquivo: src/pages/relatorios/Espelho.tsx

1) Inserir uma coluna “Tipo” (ou “Escala”) na tabela:
   - Mostrar `row.tipoDia?.sigla` quando existir (para mensal) — ex.: “F” ou “D”.
   - Isso explica rapidamente se o dia veio da escala mensal, sem o usuário precisar inferir por marcações.

2) Export CSV:
   - Atualizar `handleExportCSV()` para incluir `tipoDia`/`tipoExtra` (se você usa esse CSV para conferência).

C) Verificações rápidas para garantir que não há “leitura errada”
Sem mudar regra de negócio (apenas confirmar):
1) Confirmar no Espelho que o filtro está em:
   - Funcionário: Ademir
   - Mês/Ano: 01/2026
2) Confirmar no timecardService que para mensal:
   - `tipoId` vem de `escalaMensal.dias[index]`
   - `tipoDia` é encontrado em `monthlyConfig.tipos_dia`
3) Se em algum ambiente existir o caso “dia deveria ser folga mas row.folga vem false”:
   - Aí o problema seria dado (ID de tipoDia não batendo), e eu ajusto no seed/garantias para manter consistência.
   - Mas pelo código atual, o sintoma mais consistente com o que você descreve é “UI do Espelho não mostra Folga, só ‘-’”.

Arquivos envolvidos
- src/pages/relatorios/Espelho.tsx (principal: renderização e/ou nova coluna)
- (Opcional) src/services/exportService.ts ou ajuste no export no próprio Espelho.tsx (se formos incluir “Tipo” no CSV)

Critérios de aceite (como você valida)
1) Abrir Espelho de Ponto → selecionar Ademir → Janeiro/2026
2) Verificar dias 01 e 02:
   - Colunas E1/S1/E2/S2: devem exibir “Folga” (e não “-”)
   - Linha com destaque visual de folga
3) Verificar um dia de trabalho (ex.: 03/01):
   - Deve mostrar os horários normalmente (08:00, 12:00, 13:00, 17:48 etc.)
4) (Se adicionarmos coluna Tipo):
   - 01 e 02 devem mostrar “F”
   - 03-08 devem mostrar “D”

Riscos e cuidados
- O Espelho é um relatório “oficial”; a mudança proposta é somente de apresentação (trocar “-” por “Folga” em dias de folga) e não altera cálculos.
- Não mexeremos na lógica central do timecardService a menos que seja detectado que `row.folga` está vindo errado (o que seria um problema de dados/IDs).

Próximo passo
- Implementar A (e opcionalmente B) e validar visualmente no Espelho de Ponto do Ademir em 01/2026, comparando com o Cartão Ponto (sua imagem).
