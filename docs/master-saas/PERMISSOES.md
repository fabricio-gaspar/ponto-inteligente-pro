# Permissões da plataforma

A tabela `master_private.staff` é independente dos papéis das organizações. O primeiro proprietário é vinculado apenas por um operador autorizado no banco, usando `scripts/bootstrap-master-owner.sql` e uma conta que já exista no provedor de autenticação. O procedimento não cria, armazena nem altera senhas.

- Proprietário: todas as ações implementadas, inclusive equipe.
- Administrador: clientes, planos, financeiro, custos, comercial, suporte, integrações e auditoria; sem gerenciamento da equipe.
- Financeiro: leitura de clientes e planos, condições comerciais, faturas, pagamentos, custos e leitura das integrações.
- Comercial: clientes, rascunhos de planos e oportunidades; não registra pagamentos nem ativa planos.
- Suporte e operações: leitura de clientes e quiosques e gestão de chamados internos e compartilhados.
- Auditor: leitura de clientes, planos, financeiro, custos, comercial, suporte, quiosques e auditoria.
- Somente leitura: visão geral e leitura de clientes e planos.

Os controles são aplicados no banco para cada ação, não apenas na navegação. O proprietário pode desativar ou reativar outro acesso Master; não pode desativar o próprio acesso nessa tela. A autenticação em duas etapas não é exigida por decisão explícita do proprietário nesta etapa. Reautenticação para ações críticas, convites da equipe e limites de aprovação ainda precisam ser implementados e validados.

A política anterior permitia ao administrador de cada organização escrever diretamente na assinatura. A migration restringe esse caminho ao administrador de plataforma legado, preservando a consulta do membro e os processos de serviço; operações comerciais novas devem passar por funções autorizadas. Validar integrações externas existentes antes de aplicar essa alteração em qualquer ambiente real.
