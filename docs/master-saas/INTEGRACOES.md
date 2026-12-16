# Integrações

A função `master-integrations` pode consultar o estado cadastral de uma conta Asaas **sandbox** quando `ASAAS_SANDBOX_API_KEY` estiver configurada no servidor. Ela verifica o usuário e a permissão Master e não devolve a chave ao navegador. Uma chave identificada como de produção é rejeitada no teste sandbox.

`asaas-webhook` exige `ASAAS_WEBHOOK_AUTH_TOKEN` próprio, com 32 a 255 caracteres, e valida o cabeçalho do provedor antes de aceitar um evento. O evento é registrado uma vez, com dados mínimos; eventos duplicados idênticos não causam nova inserção. IDs repetidos com conteúdo distinto são rejeitados.

**Limite atual:** os eventos ficam pendentes. Ainda não existe reconciliador, geração de cobrança nem processamento de pagamento pelo gateway. Não ativar o webhook em produção antes de implementar e validar o tratamento de ordem, retentativas e recuperação. Não foram utilizadas credenciais de sandbox nem realizados pedidos ao provedor nesta implementação.

E-mail, WhatsApp, assinatura eletrônica, NFS-e e demais integrações ainda não foram implementadas para o Painel Master.
