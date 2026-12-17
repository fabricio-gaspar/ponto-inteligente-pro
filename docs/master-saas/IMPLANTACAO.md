# Implantação e recuperação

Não aplicar esta versão na VPS automaticamente. A branch `codex/painel-master-saas` parte da versão usada pela instalação ativa e inclui alterações locais anteriores. A `main` remota diverge e apresenta conflitos, inclusive em biometria e fechamento. Antes de implantar, reconciliar as linhas e revisar cada mudança herdada; não executar migrations pendentes indiscriminadamente.

Em ambiente descartável, aplicar as migrations Master em ordem, testar os perfis e o quiosque, conferir permissões e gatilhos e executar regressões e concorrência PostgreSQL. Validar backup e retorno de banco e frontend antes de qualquer promoção. As integrações externas permanecem desativadas até configuração e homologação.

Os modelos em `deploy/master/` precisam de confirmação do caminho, conta de serviço, permissões do arquivo de ambiente e URL HTTPS da instalação correta. O processo Python recebe `MASTER_FUNCTIONS_BASE_URL`, `MASTER_WORKER_TOKEN` e, quando necessário, `MASTER_PUBLIC_API_KEY` por arquivo de ambiente protegido. `MASTER_RUN_AUTOMATIONS=true` chama as tarefas comerciais diariamente e `MASTER_RUN_ASAAS=true` chama o conciliador a cada cinco minutos; `MASTER_AUTOMATIONS_ENABLED=true` e `ASAAS_RECONCILIATION_ENABLED=true` são configurações separadas do servidor de funções. Cada agenda de cliente continua desabilitada até configuração explícita. Não aplicar as opções de liquidação de Sandbox em banco real.

Depois que a conta do proprietário existir e a migration estiver aplicada no ambiente correto, um administrador de banco pode executar o bootstrap uma única vez com `psql -v master_email='<email-da-conta>' -v master_name='<nome>' -f scripts/bootstrap-master-owner.sql`. O comando não recebe senha. Confirmar a conta e o destino antes de executá-lo.

Para reverter o frontend, retomar a versão anterior do release. Reversão de schema e dados comerciais deve ser planejada e validada antes da promoção; não apagar faturas, pagamentos ou auditoria para facilitar rollback.
