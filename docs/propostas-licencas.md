# Propostas de licenças pré-pagas

Esta primeira etapa registra propostas isoladas; não cria faturas, cobranças, contratos, assinaturas ou direitos de uso. O aceite representa apenas a concordância com os dados da proposta, não a assinatura de um contrato. Não existe envio de e-mail nem interface de painel para esta etapa.

Após aplicação da migração, uma sessão autenticada de proprietário ou administrador ativo de uma organização ativa pode chamar a função RPC `license_proposals`. A autorização não é transferida a administradores de plataforma sem vínculo com a organização. Os parâmetros são:

| Parâmetro | Uso |
| --- | --- |
| `p_action` | `create`, `list`, `accept` ou `cancel` |
| `p_organization_id` | Organização do usuário |
| `p_request_id` | UUID estável para repetição de `create` |
| `p_quantity` | Quantidade inteira para `create`, de 1 a 1.000.000 |
| `p_proposal_id` | Identificador para `accept` ou `cancel` |

Os demais parâmetros opcionais devem ser omitidos ou nulos. A quantidade máxima é um limite técnico de validação, não uma mensalidade mínima. O servidor armazena R$ 6,99 por licença por mês e o total em centavos no momento da criação. Repetir a mesma chave e quantidade retorna a mesma proposta; reutilizar a chave com outra quantidade retorna erro. A listagem retorna as 100 mais recentes. Aceitar ou cancelar novamente a mesma proposta é idempotente; estados finais não podem ser alterados. Criação e aceite não ativam licenças.

Para concluir o produto é necessário definir e integrar o contrato e sua versão, distribuição pelo painel e por e-mail, confirmação confiável de pagamento, período de cobertura e renovação, regras para mudança de quantidade e cancelamento, e ativação que preserve assinaturas anteriores. Até lá, não se deve apresentar a proposta como contrato assinado, pagamento confirmado ou licença ativa.
