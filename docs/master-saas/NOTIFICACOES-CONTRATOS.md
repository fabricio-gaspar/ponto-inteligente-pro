# Notificações de contratos

As migrations preparam a fila privada e uma função de processamento SMTP. Não há produtor de evento, agendamento, publicação, credenciais nem habilitação automática nesta entrega. O serviço SMTP usado pela autenticação pode ser diferente: ele não configura esta função. A leitura continua na página autenticada Minha assinatura e na RPC `client_subscription`, que confere sessão, organização e papel; o link não contém contrato, identificadores ou credenciais. O destinatário precisa selecionar a organização correta. O e-mail não contém anexo nem conteúdo contratual.

## Proteções e estados

A fila guarda identificadores de evento, organização, versão e usuário, sem endereço ou conteúdo. O UUID do evento deve ser estável e único por notificação e destinatário; repetir os mesmos dados retorna o mesmo registro e reutilizar a chave com dados diferentes falha. A inclusão exige versão oferecida/aceita e membro owner/admin ativo. Antes de iniciar, o worker novamente confere contrato, organização, vínculo e e-mail confirmado da conta. A confirmação de endereço depende do estado de `auth.users`; alterações ou revogações após a última checagem e antes da entrega exigem política operacional apropriada.

A aquisição usa `FOR UPDATE SKIP LOCKED` e reserva com prazo. Uma reserva expirada sem iniciar envio pode ser retomada. Após a transição para `sending`, erro, resposta desconhecida, perda de conexão ou expiração tornam o resultado `uncertain`, sem repetição automática. `smtp_accepted` significa somente que o servidor SMTP aceitou o destinatário; não comprova entrega, leitura ou ausência de bounce. Se o processo cair após o SMTP aceitar e antes de registrar o resultado, a reserva expira para `uncertain` na próxima aquisição. O identificador Message-ID é estável para investigação, mas SMTP não oferece garantia de deduplicação ou entrega exatamente uma vez. Uma decisão de reenviar exige investigação, autorização e procedimento explícito futuro; não existe função de reenvio nesta entrega. O processador simulado anterior permanece separado e não envia.

As RPCs de reserva, início e conclusão só concedem execução a `service_role`; o endpoint também exige token interno próprio, e a verificação JWT padrão da plataforma permanece habilitada. Os dois segredos não devem ser compartilhados com clientes. Não registrar endereços, conteúdo, credenciais ou respostas brutas SMTP em logs. O worker processa no máximo um item por chamada; o corpo da chamada não escolhe destinatário, contrato ou conteúdo.

## Configuração futura, ainda não ativada

Somente após revisão e autorização de implantação, configurar o ambiente da função separadamente da autenticação:

- `CONTRACT_WORKER_TOKEN`: segredo exclusivo aleatório de pelo menos 32 caracteres, sem espaços; enviado no cabeçalho `x-contract-worker-token` por chamador interno autorizado, além da autorização JWT exigida pela plataforma.
- `CONTRACT_SMTP_ENABLED=true`: habilitação explícita; ausente ou diferente de `true` desativa o processamento.
- `CONTRACT_SMTP_HOST`, `CONTRACT_SMTP_PORT`, `CONTRACT_SMTP_TLS` (`implicit` ou `starttls`), `CONTRACT_SMTP_USER`, `CONTRACT_SMTP_PASSWORD` e `CONTRACT_SMTP_FROM`: valores exclusivos e aprovados para o serviço. TLS e validação de certificado são obrigatórios. Disponibilidade da porta SMTP depende do ambiente.
- `CONTRACT_APP_ORIGIN`: origem HTTPS aprovada da aplicação, sem caminho, parâmetros ou fragmento. A função acrescenta `/#/config/minha-assinatura`.
- `SUPABASE_URL` e `SUPABASE_SERVICE_ROLE_KEY`: credenciais de serviço disponibilizadas apenas no ambiente interno da função.

Não publicar ou configurar essas variáveis apenas para executar os testes. Validar dependência Nodemailer e compatibilidade do runtime/porta em ambiente de homologação autorizado com servidor SMTP capturador e destinatários sintéticos. Rever retenção, segregação de permissões, proteção dos segredos, limites, observabilidade sem dados pessoais, rotação e reconciliação de resultados incertos antes de qualquer disparo real.

## Integrações pendentes

1. Revisar o contrato final e integrar evento de compra confiável, persistido e idempotente. A função interna `master_private.enqueue_contract_notification(evento, organização, versão, destinatário)` deve ser chamada na mesma transação que registra o evento e somente após determinar versão e destinatário autorizados. A fila existente não comprova que houve uma compra e o frontend não deve fornecer esses dados como prova.
2. O usuário confirmou renovação automática após 12 meses, aviso de renovação por e-mail **30 dias antes** e adição proporcional de licenças no ciclo. Ainda faltam os eventos confiáveis, cálculo dos marcos e valores, fuso, política de cancelamento, modelo específico do aviso, agendamento e testes. Nenhum aviso de renovação está funcional ou programado.
3. Definir conciliação com evidências do provedor e tratamento de bounce. O Message-ID não é chave de idempotência SMTP; a garantia ponta a ponta depende de um provedor com deduplicação comprovada ou de processo de revisão dos casos incertos. Não repetir cegamente.
4. O instalador limpo de PostgreSQL não contém as tabelas privadas Master e não incorpora estas migrations. Adequá-lo quando o módulo Master fizer parte desse pacote e validar a instalação completa. As migrations desta entrega não foram aplicadas em produção.

O teste `node scripts/test-contract-notification-queue.mjs` usa banco em memória e contas sintéticas. `bash scripts/test-contract-notification-postgres.sh` usa PostgreSQL 17 descartável e verifica o bloqueio concorrente da reserva. Os testes do worker usam transporte simulado. Eles não comprovam compatibilidade SMTP do runtime, evento de compra, agendamento, envio ou entrega.
