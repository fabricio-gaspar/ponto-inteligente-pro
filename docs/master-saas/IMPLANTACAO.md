# Implantação e recuperação

Não aplicar esta versão na VPS automaticamente. A branch `codex/painel-master-saas` parte da versão usada pela instalação ativa e inclui alterações locais anteriores. A `main` remota diverge e apresenta conflitos, inclusive em biometria e fechamento. Antes de implantar, reconciliar as linhas e revisar cada mudança herdada; não executar migrations pendentes indiscriminadamente.

Em ambiente descartável, aplicar a migration Master, testar os perfis e o quiosque, conferir as permissões dos schemas e executar regressões e testes de concorrência PostgreSQL. Validar backup e retorno de banco e frontend antes de qualquer promoção. As integrações externas permanecem desativadas até configuração e homologação.

Depois que a conta do proprietário existir e a migration estiver aplicada no ambiente correto, um administrador de banco pode executar o bootstrap uma única vez com `psql -v master_email='<email-da-conta>' -v master_name='<nome>' -f scripts/bootstrap-master-owner.sql`. O comando não recebe senha. Confirmar a conta e o destino antes de executá-lo.

Para reverter o frontend, retomar a versão anterior do release. Reversão de schema e dados comerciais deve ser planejada e validada antes da promoção; não apagar faturas, pagamentos ou auditoria para facilitar rollback.
