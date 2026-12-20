# Propostas de licenças pré-pagas

Esta etapa registra propostas e permite associá-las a uma fatura e a uma versão contratual existentes. Ela não cria faturas, cobranças, contratos, assinaturas ou direitos de uso. O aceite da proposta representa apenas a concordância com seus dados, não a assinatura de um contrato. Não existe envio de e-mail nem interface de painel para esta etapa.

Após aplicação da migração, uma sessão autenticada de proprietário ou administrador ativo de uma organização ativa pode chamar a função RPC `license_proposals`. A autorização não é transferida a administradores de plataforma sem vínculo com a organização. Os parâmetros são:

| Parâmetro | Uso |
| --- | --- |
| `p_action` | `create`, `list`, `accept` ou `cancel` |
| `p_organization_id` | Organização do usuário |
| `p_request_id` | UUID estável para repetição de `create` |
| `p_quantity` | Quantidade inteira para `create`, de 1 a 1.000.000 |
| `p_proposal_id` | Identificador para `accept` ou `cancel` |

Os demais parâmetros opcionais devem ser omitidos ou nulos. A quantidade máxima é um limite técnico de validação, não uma mensalidade mínima. O servidor armazena R$ 6,99 por licença por mês e o total em centavos no momento da criação. Repetir a mesma chave e quantidade retorna a mesma proposta; reutilizar a chave com outra quantidade retorna erro. A listagem retorna as 100 mais recentes. Aceitar ou cancelar novamente a mesma proposta é idempotente; estados finais não podem ser alterados. Criação e aceite não ativam licenças.

## Evidências de contrato e pagamento

`prepaid_contract_link('get', proposta, null)` exige as permissões Master `contracts.read` e `billing.read` e retorna o bloco comercial exato para inclusão no texto contratual. `prepaid_contract_link('link', proposta, versao)` exige `contracts.write`: a proposta deve estar aceita e a versão deve ser um rascunho da mesma organização, conter esse bloco e ter hash válido. O vínculo ocorre antes da oferta, é único e não altera o texto. O fluxo normal de oferta e aceite permanece responsável por apresentar o documento e registrar o consentimento do cliente.

Após o vínculo, `get` reúne a versão, o aceite registrado para ela e os dados retornados por `prepaid_invoice_link`. A leitura exibe somente lançamentos Asaas existentes, identificando o ambiente e eventuais ajustes. A inclusão do bloco não prova que o restante do contrato seja adequado ou livre de cláusulas contraditórias. O resultado é evidência para revisão, não uma decisão de elegibilidade para ativação.

## Estimativas de ciclo

`prepaid_cycle_estimate` é uma consulta para proprietário ou administrador ativo da organização da proposta. Os parâmetros são organização, proposta, início do ciclo, tipo (`monthly` ou `additional`), quantidade adicional, data hipotética do acréscimo e data hipotética original de contratação. A data original é obrigatória, mesmo nas consultas de ciclos posteriores. O tipo mensal exige quantidade adicional e data do acréscimo nulas, enquanto o tipo adicional exige ambas. O servidor rejeita um início que não corresponda a um ciclo da âncora original. A consulta não confirma preço contratado, período pago ou disponibilidade de licenças, nem cria registros ou altera capacidade.

O ciclo começa no dia da contratação e termina no mesmo dia do mês seguinte, com início incluído e fim excluído. Quando o mês não possui esse dia, usa-se seu último dia, preservando a âncora original para os meses seguintes. Por exemplo, uma contratação em 31 de janeiro de 2027 produz os limites 31/01, 28/02, 31/03 e 30/04. O dia do acréscimo é incluído nos dias restantes. O total proporcional é calculado em inteiros como `quantidade × 699 × dias restantes / dias do ciclo`, arredondado uma única vez sobre o total para o centavo mais próximo, com meio centavo arredondado para cima. Em um ciclo de 28 dias, uma licença por 14 dias custa R$ 3,50 e duas custam R$ 6,99 na estimativa. O cálculo ainda não foi incorporado a um contrato aceito ou a uma fatura.

O resultado também mostra um cenário de renovação após 12 meses e aviso por e-mail 30 dias antes, baseado na data hipotética de contratação. Uma data de 29 de fevereiro é ajustada para 28 de fevereiro em ano não bissexto. Nenhum aviso é agendado ou enviado. O ciclo e a data contratual informados são hipotéticos e não são inferidos de pagamento ou aceite.

A aplicação do fluxo ainda depende de contrato integralmente validado, período de cobertura vinculado a cada pagamento, definição contratual do arredondamento, implementação do aviso, renovação e cancelamento, bem como de um modelo de ativação que preserve assinaturas anteriores. Até que essas dependências sejam resolvidas e testadas, nenhum vínculo ou estimativa ativa licenças ou altera a capacidade. As migrações dos vínculos dependem das tabelas privadas do painel Master e não fazem parte do instalador PostgreSQL público.

O teste `scripts/test-prepaid-contract-postgres.mjs` executa as migrações e usa usuários, permissões, contratos e eventos sintéticos em um banco PostgreSQL vazio e descartável, sem acesso ao Asaas. Requer `PREPAID_TEST_DATABASE_URL` e `PREPAID_TEST_CONFIRM=disposable`.
