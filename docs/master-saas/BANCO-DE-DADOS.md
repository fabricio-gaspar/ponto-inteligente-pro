# Banco de dados

A migration de fundação cria `master_private` para equipe, auditoria, planos, condições, faturas, pagamentos, custos, comercial, suporte e contratos. As migrations posteriores acrescentam contadores de capacidade, limites por versão, cobrança e eventos do gateway, cupons, parcerias, agendas e alertas. Tabelas privadas têm RLS e não concedem escrita direta a usuários comuns; funções conferem a permissão por ação.

Limites usam contadores transacionais e gatilhos em funcionários ativos, empresas, vínculos administrativos ativos, dispositivos não revogados e locais ativos. A instalação apenas inicializa a contagem; bloqueios são aplicados explicitamente. Alteração para um limite abaixo do consumo é recusada sem apagar ou desativar registros. Versões já contratadas ficam protegidas, inclusive quando deixam de ter clientes ativos, com retropreenchimento pelas condições e auditoria existentes.

O gateway reserva a operação antes do pedido externo. Identificadores únicos, bloqueio de fatura, fila com reserva e consulta do provedor evitam lançamento duplicado em notificações repetidas. Sandbox não liquida a fatura por padrão. Cupons, comissões e ciclos recorrentes mantêm histórico e são processados sob bloqueio.

`node scripts/test-master-saas.mjs` cria banco PGlite descartável e exercita autorização, limites e fluxos comerciais. `scripts/test-master-postgres-concurrency.mjs` exige banco PostgreSQL vazio e descartável, conexão por socket local, `MASTER_TEST_DATABASE` com prefixo exigido e `MASTER_TEST_CONFIRM=disposable`; testa concorrência real. `npm run db:test` cobre migrations e verificações adicionais do sistema. Nenhum desses comandos deve apontar para banco de produção.

Antes de implantação, validar migração com dados representativos, conferir impacto de políticas e gatilhos, backups e recuperação. O `origin/main` e as alterações herdadas precisam ser reconciliados sem remover biometria, quiosques ou dados de ponto.
