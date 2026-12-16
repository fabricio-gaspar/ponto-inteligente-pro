# Painel Master SaaS — continuidade

## Objetivo e ambiente

Construir a administração comercial da WF Digital sem alterar os dados ou o funcionamento do ponto. A conta indicada para proprietária já existe, mas não foi habilitada como Master no ambiente real. O usuário decidiu não exigir verificação em duas etapas por enquanto. Não registrar senhas em código, documentação ou mensagens.

Trabalho isolado na branch `codex/painel-master-saas`, com commits separados para o Painel Master e o código de UniFace/quiosque. A cópia original e outras worktrees preservam alterações locais anteriores; não descartá-las. A `main` remota diverge e tem conflitos com a instalação ativa. Não fazer merge automático ou publicar antes de reconciliar as linhas e validar a recuperação.

A prévia local em `http://127.0.0.1:4177/output/master-preview/index.html#/master` depende de processos locais e contém somente dados fictícios, reiniciados ao reiniciar o servidor. Nenhuma migration ou função Master foi aplicada à VPS nesta etapa.

## Continuidade: planos e padrão cinza (16/12/2026)

Trabalho atual na branch `codex/master-cinza-planos`, criada a partir de `codex/painel-master-saas` em `37c9847`. A instalação ativa foi identificada, mas ainda não contém o esquema Master. A organização solicitada está em avaliação; não houve alteração na VPS nem vínculo real de plano. O usuário autorizou publicação após reconciliação e validação e pediu que não haja cobrança nem teste de batida real.

Implementados na cópia isolada: catálogo inicial Essencial, Profissional e Empresarial, sem valores ou limites inventados; ações de edição e duplicação independentes; vínculo de avaliação ao Profissional, sem alterar assinatura operacional ou criar cobrança; tons neutros no tema compartilhado, Painel Master e quiosque. Testes locais de permissão, idempotência, duplicação e preservação de avaliação passaram; a prévia usa dados fictícios. Revisar ações equivalentes nas demais telas e terminar a padronização visual, incluindo regressões de navegação e biometria.

A `origin/main` diverge da branch Master com conflitos em quiosque, consentimento biométrico, cálculo de ponto, fechamento de período e outros arquivos. Não escolher automaticamente um lado: integrar comportamento, tipos e segurança, testar as migrations contra uma cópia descartável equivalente ao destino e confirmar recuperação e rollback antes de publicar. Depois criar os planos na base real, conferir a identidade da organização e vincular o plano sem modificar as condições de avaliação, usuários, recursos ou limites. Não acionar faturamento externo. Atribuir o acesso Master à conta existente apenas após conferir a configuração no destino.

## Continuidade: integração da main e verificação do destino (16/12/2026)

A branch de integração `codex/integracao-master-main` combina o trabalho de `codex/master-cinza-planos` com `origin/main` (`f054bd0`). Mantém UniFace e os acessos comerciais vigentes; o cálculo do fechamento ocorre no servidor e inclui as revisões de jornada e a evidência fiscal. A reabertura formal voltou a funcionar sem permitir desbloqueio direto. Correções de senha do portal existentes no servidor foram preservadas no repositório. Foram adicionadas edição e duplicação de cupons e parceiros; as cópias não carregam histórico.

Em banco descartável com cópia somente da estrutura do destino, as migrations Master e fiscal passaram; uma organização fictícia permaneceu em avaliação e foi vinculada ao Profissional sem preço, e uma marcação biométrica sintética com prova foi registrada e revertida. Os testes de integração local, permissões, banco, tipos, lint e build passaram. A migração Drizzle antiga de batidas não deve ser reaplicada sobre a implementação mais recente, pois substituiria sua lógica e duplicaria uma coluna. A migração de compatibilidade da reabertura deve ser aplicada após as funções fiscais.

Até este checkpoint não houve publicação nem alteração do banco real. Antes de publicar: confirmar recuperação, aplicar as migrations em transação ao destino correto, criar os três rascunhos e vincular somente a organização identificada, preservar a assinatura operacional e os recursos, configurar o proprietário Master com a conta existente, promover o frontend e as funções compatíveis, e verificar saúde e fluxos reais sem criar marcação ou cobrança. Não informar conclusão sem teste do ambiente publicado.

## Publicação e correção da listagem (16/12/2026)

A versão integrada `8271137` foi publicada na VPS. As migrations foram executadas em uma única transação depois de um teste com estrutura equivalente e de uma cópia de recuperação. Os três planos estão em rascunho, sem preço; a organização solicitada foi vinculada ao Profissional sem alterar sua avaliação, recursos ou limite de 50 funcionários. A conta existente foi habilitada como proprietária Master. A interface real exibiu o plano na ficha da organização e o acesso autenticado funcionou. A política comercial publicada não bloqueia recursos durante avaliações.

A listagem do painel também deve mostrar o plano comercial em vez do código da assinatura operacional. A migration `20261217120000_master_customer_plan_names.sql` expõe somente os nomes dos planos para quem tem permissão de leitura de clientes; a aplicação deve consultá-la e manter o estado de avaliação separado. Validar navegador e publicar a atualização visual após os testes. Não há cobrança externa configurada ou teste com batida real nesta etapa.

## Verificação publicada e oportunidades (16/12/2026)

O frontend `9d42402` foi publicado e o navegador autenticado exibiu os três planos, a organização solicitada no Profissional e o quiosque existente, sem marcação real. As funções Master de integração, gateway, tarefas e webhook foram instaladas sem credenciais, agendamento ou cobrança externa; o painel informa que o Asaas não está configurado. O teste facial completo ainda depende de uma pessoa diante da câmera. A política comercial vigente libera os recursos nos planos, inclusive em avaliação; os preços e limites dos planos permanecem pendentes.

A edição de oportunidades preserva a etapa e registra auditoria; a duplicação cria um novo registro independente. A migration `20261217130000_master_lead_edit.sql` e o frontend `565a093` foram publicados após testes no banco e no navegador com dados fictícios. A área comercial e a listagem real da organização foram verificadas no navegador. Custos, chamados, contratos, dispositivos e outras áreas ainda exigem revisão das ações cabíveis e testes completos; não afirmar que todos os CRUDs ou a integração externa estão homologados.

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
