# Arquitetura — Painel Master

O painel usa o mesmo provedor de autenticação do sistema de ponto e uma autorização independente para a plataforma. O login de uma empresa não implica acesso Master. As rotas `#/master` e `#/master/login` não substituem os fluxos existentes do cliente, do quiosque ou do colaborador.

A interface chama `public.master_saas`, que encaminha para uma função no schema não exposto `master_private`. Cada operação confere identidade e permissão no banco. Tabelas Master não concedem acesso direto a papéis públicos; as consultas consolidadas não retornam dados faciais, marcações individuais, localização ou documentos de funcionários.

As condições comerciais estendem a assinatura existente por organização. Nesta versão seu registro **não altera** os direitos ou limites operacionais da assinatura e não aciona cobranças. Clientes recém-criados iniciam com implantação pendente até haver empresa e administrador vinculados.

Administradores de clientes acessam a própria área de assinatura, contratos e chamados por uma RPC que confere o vínculo e o papel na organização em todas as ações. Uma resposta classificada como interna não é retornada aos clientes. O aceite registra identidade, data e hash do conteúdo, mas não afirma certificação ou validade jurídica automática.

A integração Asaas implementada nesta etapa cobre consulta de status do sandbox e recepção autenticada e idempotente de eventos em fila. Geração de cobranças e conciliação automática permanecem pendentes, bem como os outros módulos indicados no progresso. Eventos recebidos não marcam uma fatura como paga automaticamente.
