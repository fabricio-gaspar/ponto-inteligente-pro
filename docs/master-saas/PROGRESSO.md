# Painel Master SaaS — continuidade

## Objetivo e limites

Construir o painel comercial da WF Digital, preservando o sistema de ponto e suas organizações. Não publicar nem executar cobranças, mensagens ou testes de ponto reais nesta etapa. O usuário indicou uma conta existente como proprietária e decidiu não exigir verificação em duas etapas por enquanto; nenhuma senha deve ser registrada no repositório.

## Base e ambiente

- Branch isolada: `codex/painel-master-saas`; HEAD de base `4c056cbe8467de6a9b686c9cacd3f32f65449f96`. A cópia inclui alterações locais anteriores, inclusive o UniFace e o quiosque publicados; não descartá-las nem incluí-las em commits do Master sem revisão.
- A `main` remota diverge e apresenta conflitos em biometria, quiosque e fechamento. Não fazer merge automático nem promover a produção sem reconciliar as linhas.
- Prévia em `http://127.0.0.1:4177/output/master-preview/index.html#/master`, com identidade fictícia e PostgreSQL em memória; Vite e serviço da prévia devem estar ativos. Os dados reiniciam ao reiniciar o serviço. A prévia não é o sistema real.
- A conta indicada pelo usuário foi localizada na autenticação existente da VPS por consulta somente de leitura. A senha não foi alterada; nenhum privilégio Master foi concedido em produção.

## Entregas e evidências

| Entrega | Situação | Evidência / limite |
|---|---|---|
| Autorização Master independente e auditoria | Implementado; validação local | Schema privado, RPCs com autorização por ação, papéis internos, ativação/revogação de equipe e testes de usuário comum sem acesso Master. A escrita direta na assinatura pelo administrador do cliente foi restringida na migration de teste. Falta reautenticação de ações críticas e auditoria de falhas. |
| Clientes e implantação inicial | Implementado parcialmente | Criar organização, adicionar empresa com CPF/CNPJ validado e vincular conta administradora existente. Falta convite para conta inexistente, cadastro completo, ações em lote e outras abas. |
| Planos e condições | Implementado parcialmente | Rascunhos, versões, ativação explícita e registro de condições associadas à assinatura existente. Não altera recursos ou limites operacionais. O código atual consulta limites, mas não foi encontrada imposição transacional completa do limite no cadastro. Falta motor completo, adicionais, imposição segura de limites, migrações agendadas e proporcionalidade. |
| Faturas, pagamentos e compensações | Implementado parcialmente | Faturas internas, pagamento parcial, reembolso manual e cancelamento com auditoria e idempotência, testados em PGlite. Não há cobrança externa, automação, conciliação ou testes de concorrência real em PostgreSQL. |
| Custos e margem | Implementado parcialmente | Lançamento manual de custos estimados/confirmados e margem parcial por cliente. Não há medição automática, rateio ou demonstração completa de rentabilidade. |
| Comercial e suporte | Implementado parcialmente | Oportunidades com etapas; chamados internos ou compartilhados, respostas públicas e observações privadas. Isolamento testado em PGlite. Faltam propostas, PDF, SLA, anexos e acesso assistido. |
| Contratos | Implementado parcialmente | Rascunhos, versões imutáveis, disponibilização ao cliente, aceite explícito e registro de identidade, data e hash; histórico e isolamento testados. Faltam modelos, variáveis, anexos, PDF, vigência, renovação e assinatura certificada. |
| Minha assinatura e solicitações | Implementado parcialmente | Área restrita a proprietário/administrador da organização, consulta de faturas, contratos e chamados e pedidos à equipe; teste de isolamento em PGlite. Faltam segunda via, comprovantes e autoatendimento comercial completo. |
| Quiosques | Implementado parcialmente | Lista de dispositivos e última comunicação real disponível; sem captura remota. Faltam heartbeat configurável e ações administrativas. |
| Relatórios | Implementado parcialmente | Consulta e CSV de clientes e faturas, com controle de permissão, limite informado de mil linhas, prevenção de fórmulas e auditoria. Faltam demais relatórios, PDF, XLSX e processamento assíncrono. |
| Asaas | Dependência externa / parcial | Consulta somente leitura de sandbox e recebimento autenticado, mínimo e idempotente de eventos em fila. Falta reconciliador e geração de cobrança; não ativar webhook nem declarar operacional. |
| Comunicação, cupons, parceiros e automações | Pendente | Não há envios, descontos, comissões ou cobrança automática ativos. |
| Publicação | Pendente | A prévia é isolada. Nenhuma migration ou função Master foi aplicada na VPS. |

Verificações recentes: 103 testes Vitest na árvore que também contém as alterações herdadas, typecheck, lint geral, compilação e testes PGlite de segurança, clientes, planos, pedidos de clientes, contratos, operações financeiras, custos, suporte, comercial e eventos. Uma cópia limpa da base mais as alterações Master passou em 78 testes, typecheck, compilação, teste de migrations e teste do Master; a diferença corresponde a arquivos e testes herdados ainda não commitados. Fluxo em navegador foi exercitado em prévia isolada para cliente, plano, fatura, pagamento parcial, oportunidade, contratos, suporte e auditoria. Não houve teste de concorrência em PostgreSQL real, integração externa ou homologação de produção. Reexecutar os testes após qualquer nova mudança.
