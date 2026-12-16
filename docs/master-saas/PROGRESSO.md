# Painel Master SaaS — continuidade

## Objetivo e ambiente

Construir a administração comercial da WF Digital sem alterar os dados ou o funcionamento do ponto. A conta indicada para proprietária já existe, mas não foi habilitada como Master no ambiente real. O usuário decidiu não exigir verificação em duas etapas por enquanto. Não registrar senhas em código, documentação ou mensagens.

Trabalho isolado na branch `codex/painel-master-saas`, com commits separados para o Painel Master e o código de UniFace/quiosque. A cópia original e outras worktrees preservam alterações locais anteriores; não descartá-las. A `main` remota diverge e tem conflitos com a instalação ativa. Não fazer merge automático ou publicar antes de reconciliar as linhas e validar a recuperação.

A prévia local em `http://127.0.0.1:4177/output/master-preview/index.html#/master` depende de processos locais e contém somente dados fictícios, reiniciados ao reiniciar o servidor. Nenhuma migration ou função Master foi aplicada à VPS nesta etapa.

## Entregas e pendências

| Área | Situação e evidências | Falta para a especificação completa |
|---|---|---|
| Acesso, equipe e auditoria | Papéis Master independentes, autorização no banco, trilha das operações e testes de negação; cliente não ganha acesso Master. | Reautenticação de ações críticas, convites e limites de aprovação; revisão de segurança e validação integrada no destino. |
| Clientes | Cadastro inicial de organização, empresa e administrador existente; leitura comercial e área do cliente isolada por organização. | Convites, cadastro/implantação completos e compatibilização simulada dos clientes existentes. |
| Planos e limites | Versões preservadas mesmo após troca de cliente; limites explícitos para funcionários ativos, empresas, membros, quiosques e locais ativos. Aplicação opt-in; bloqueio transacional de novas inclusões e teste de concorrência no PostgreSQL real. Limite nulo representa ilimitado. | Recursos e franquias adicionais, armazenamento/consumo biométrico, exceções contratuais, adicionais, histórico de consumo, migração agendada e simulador de proporcionalidade. |
| Faturamento | Faturas internas, pagamentos parciais, reembolsos registrados, cancelamento, e geração mensal opcional com registro de execução, bloqueio e retentativas. Testes de concorrência e idempotência locais. | Ciclos além do mensal, proporcionalidade, juros, negociação, documentos fiscais e confirmação de todas as regras do negócio. O agendador ainda não foi instalado. |
| Asaas | Emissão e consulta preparadas, recuperação por referência, webhook autenticado, fila e conciliação idempotente. Produção externa desativada por padrão. Cenários locais usam respostas simuladas. | Não há conta Sandbox; falta homologação com o provedor. Cadastro automático de clientes, cancelamento externo, estorno/chargeback automático e processos de revisão financeira continuam pendentes. Não ativar cobrança real. |
| Cupons | Percentual ou valor fixo, vigência, usos totais e por organização, plano elegível, simulação e confirmação, cortesia integral e controle de concorrência. | Campanhas com modalidades adicionais, duração por ciclos e regras comerciais não implementadas. |
| Parceiros | Cadastro, indicação, vínculo, comissões fixas/percentuais, únicas/recorrentes sobre pagamentos registrados, ajustes de reembolso, aprovação e registro manual de pagamento; sem transferência automática. | Portal próprio e regras adicionais de parceria; conciliação de ajustes externos depende da integração financeira. |
| Automações e alertas | Geração mensal interna e alertas de capacidade, avaliação e fatura vencida, com execução independente de navegador, registro, idempotência e limites de retentativa. Modelos systemd fornecidos sem instalar. | Renovação/suspensão, alterações futuras, comunicações, consolidação e monitoramento completos. Nenhum envio automático externo. |
| Comercial, contratos e suporte | Oportunidades, versões e aceites de contrato, chamados públicos/internos, registro de custos e relatórios CSV básicos. | Propostas, SLA, anexos, documentos/PDF, mais relatórios e medição de custos. |
| Quiosques e atendimento ao cliente | Consulta administrativa de dispositivos, capacidade e solicitações no portal; ponto e biometria herdados não são alterados pela entrega Master. | Ações administrativas e homologação de regressão no ambiente reconciliado. |
| Publicação | Prévia isolada e validação local. | Reconciliar branches/alterações herdadas, cópia de recuperação e rollback, homologar em ambiente equivalente e fazer publicação autorizada com testes de saúde e regressão. |

## Verificação e próximo passo

`npm run validate`, `node scripts/test-master-saas.mjs` e `scripts/test-master-postgres-concurrency.mjs` verificam camadas diferentes; o último exige banco PostgreSQL vazio e descartável, socket local e confirmação explícita. Os testes automatizados não substituem testes com o Asaas nem uma homologação no ambiente da VPS. A prévia de navegador usa usuários, organizações, valores e respostas fictícios.

Em 16/12/2026, uma cópia limpa com o Master, biometria e quiosque passou na instalação e verificação completa com Node 22: 110 testes, tipos, lint, migrations e compilação. A identificação facial também passou em 34 testes Python com dados sintéticos. Foram executados testes comerciais PGlite e de concorrência PostgreSQL 17; no navegador, foram exercitadas a aplicação de cupom fictício e a leitura de planos, parceiros e automações. As funções passaram na verificação de formato e tipos do Deno. A auditoria não encontrou vulnerabilidades nas dependências de produção; três alertas permanecem nas ferramentas de desenvolvimento. O teste fiscal CAdES não pôde ser executado neste Mac com LibreSSL: requer OpenSSL 3. Ainda não houve homologação externa ou em produção.

O usuário informou que ainda não tem conta Asaas. Para avançar na homologação externa, será necessária uma conta Sandbox independente e credenciais configuradas somente no servidor de testes. Depois, executar os cenários de criação, recebimento, webhook, reenvio, divergência e recuperação, completar os fluxos financeiros pendentes e somente então avaliar produção.
