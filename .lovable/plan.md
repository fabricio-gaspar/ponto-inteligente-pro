
# Melhoria no Recurso de Ferias + Teste com Adriana de Jesus

## Situacao Atual
O recurso de **Ferias** ja existe no Cartao Ponto! Voce pode marcar ferias clicando com o **botao direito do mouse** em qualquer celula de horario (E1, S1, etc.) de um dia. No menu que aparece, ha a opcao "Ferias" (icone de aviao roxo). Porem, o recurso atual tem uma limitacao: voce precisa marcar **dia a dia**, o que e impratico para periodos longos como 30 dias de ferias.

## O Que Sera Feito

### 1. Botao "Registrar Ferias/Afastamento" no Cartao Ponto
- Adicionar um botao visivel na barra de acoes do Cartao Ponto (ao lado de Salvar)
- Ao clicar, abre um dialog com:
  - Tipo: Ferias, Atestado, Afastamento, Licenca, Folga
  - Data Inicio e Data Fim
  - Observacao (opcional)
- Ao confirmar, o sistema marca automaticamente **todos os dias do periodo** com a justificativa selecionada
- As celulas de horario desses dias exibirao "Ferias" (ou o tipo selecionado) com fundo roxo, igual ao comportamento atual mas aplicado em lote

### 2. Visualizacao no Cartao Ponto
- Dias com ferias continuam aparecendo com o badge "Ferias" na coluna de data (ja funciona)
- As celulas E1-S3 exibirao "Ferias" com fundo roxo em vez de "--:--" (ja funciona para dia individual, sera mantido)
- Edicao manual de horarios ficara desabilitada nos dias com justificativa (ja funciona)

### 3. Teste com Adriana de Jesus Soares dos Santos
- Apos implementar o botao, sera criado um registro de ferias de teste para a funcionaria **ADRIANA DE JESUS SOARES DOS SANTOS** (matricula 20) para o mes atual
- Periodo de exemplo: 01/02/2026 a 28/02/2026 (mes inteiro de ferias)

## Detalhes Tecnicos

### Arquivo modificado: `src/pages/CartaoPonto.tsx`
- Novo botao na toolbar: "Ferias/Afastamento" com icone Plane
- Novo dialog com formulario de periodo (data_inicio, data_fim, tipo, observacao)
- Funcao `addJustificativaPeriodo` que gera justificativas para cada dia do intervalo selecionado
- Reutiliza a logica existente de `addJustificativa` e `JUSTIFICATIVAS_CONFIG`
- Ao salvar, chama `saveTimecardEdits` automaticamente para persistir

### Fluxo do usuario
1. Selecionar o funcionario no Cartao Ponto
2. Clicar no botao "Ferias/Afastamento"
3. Escolher o tipo (Ferias), datas de inicio e fim
4. Confirmar — todos os dias do periodo serao marcados automaticamente
5. Salvar o cartao ponto para persistir
