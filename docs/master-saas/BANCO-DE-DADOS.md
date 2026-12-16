# Banco de dados

A migration `20261216002159_master_saas_foundation.sql` acrescenta o schema privado, perfis de equipe, eventos de auditoria, perfis comerciais, catálogo versionado, condições associadas à assinatura existente, faturas internas, pagamentos, ajustes de pagamentos, custos, oportunidades, chamados, versões de contratos, aceites e fila de eventos externos. Ela não altera registros de ponto. A política de escrita em `organization_subscriptions` passa a exigir o administrador de plataforma legado; membros continuam podendo ler sua própria assinatura. A regra anterior também permitia que administradores das organizações alterassem diretamente o plano, limite e recursos.

Faturas e pagamentos usam valores inteiros em centavos. Pagamentos e reembolsos são validados sob bloqueio da fatura e possuem identificadores de operação exclusivos. O histórico não é apagado em cancelamentos; condições anteriores permanecem na auditoria. Custos sem informação não são exibidos como zero.

Os contratos preservam conteúdo e identificador criptográfico da versão aceita. Chamados compartilhados mostram aos clientes somente mensagens públicas; observações internas permanecem privadas. Ambos exigem autorização da organização e registram ações na auditoria.

`node scripts/test-master-saas.mjs` aplica as migrations em um banco descartável PGlite e exercita autorização, criação de clientes, planos, contratos, isolamento de chamados, pagamentos, reembolsos, custos e recebimento idempotente de eventos. `npm run db:test` cobre também o isolamento anterior, marcações e biometria. Testes adicionais de concorrência real em PostgreSQL e reconciliação externa ainda são necessários antes de produção.
