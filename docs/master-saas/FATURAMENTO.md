# Faturamento

As faturas são armazenadas em centavos. Pagamentos e compensações manuais registram fatos informados pelo operador e não movimentam dinheiro. Repetições são controladas por identificador e as operações financeiras bloqueiam a fatura durante a validação. Comissões de parceiros consideram pagamentos registrados e recebem ajustes proporcionais em reembolsos registrados.

Cupons percentuais ou de valor fixo são simulados antes da aplicação e têm regras de vigência, plano, utilização e valor mínimo. O desconto altera somente fatura aberta sem pagamento ou operação do provedor. Desconto integral gera cortesia, não um pagamento fictício. Aplicações simultâneas do último uso foram testadas em PostgreSQL.

Uma agenda opt-in gera fatura mensal interna a partir do preço negociado, sem emitir cobrança ou enviar mensagem. O dia de vencimento é ajustado quando o mês tem menos dias. Um ciclo por organização e mês, bloqueio e identificador garantem que execuções repetidas ou concorrentes não dupliquem a fatura. Não se geram dívidas retroativas para clientes atuais apenas pela instalação.

O Asaas pode emitir cobrança após configuração e homologação. Recebimento é confirmado pelo estado atual do provedor e registrado uma vez; estornos e chargebacks externos ainda exigem revisão. A integração não foi testada contra uma conta real ou Sandbox.

A receita mensal considera valores informados para assinaturas operacionais ativas; se houver valor desconhecido, não se presume zero. A margem subtrai apenas os custos atribuídos. Ainda faltam ciclos não mensais, proporcionalidade, juros, renegociação, documentos fiscais e demonstrações financeiras completas.
