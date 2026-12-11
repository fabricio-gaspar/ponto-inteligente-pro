# Segurança e isolamento

## Modelo multiempresa

O banco é compartilhado e cada dado operacional possui `organization_id`.
O isolamento é aplicado por RLS e reforçado por filtros explícitos no frontend e
nas Edge Functions. Usuários acessam organizações por
`organization_memberships`.

Esse modelo oferece isolamento lógico, não um PostgreSQL físico por cliente.
Clientes que exigirem isolamento físico devem usar um projeto Supabase dedicado.

## Biometria

A marcação biométrica usa sessão criada no backend, prova de vida do provedor,
comparação 1:1 e token temporário consumido na marcação. A aprovação informada
pelo navegador não é aceita.

Fotos de referência continuam sendo dados sensíveis. Em produção, recomenda-se
migrá-las para armazenamento privado criptografado ou para templates do provedor,
com prazo de retenção e exclusão documentados.

## Dispositivos

Cada terminal recebe identificador e segredo próprios. O segredo é armazenado
somente na sessão do navegador nesta implementação web. Terminais gerenciados
devem guardar a credencial em armazenamento seguro do sistema operacional.

## Verificação de dependências e limites atuais

Em 11/12/2026, a verificação das dependências de produção do bun.lock não encontrou vulnerabilidades conhecidas após as atualizações de React Router, ws e fast-xml-parser. Isso não substitui a revisão de código ou das dependências de execução Deno.

A análise aprofundada desta execução analisou o commit anterior às correções e apontou dez achados. Foram reforçados vínculo de terminal, revogação de consentimento, leitura mínima de funcionários e revisão independente de ponto/afastamento. Os resultados históricos do scanner não equivalem a um novo exame das correções.

Relatórios que já entregam os dados ao navegador não podem impedir sua cópia por um usuário técnico; a proteção completa da geração comercial requer mudar a entrega para o servidor. Convites externos confirmados explicitamente continuam permitidos: não foi inventada uma restrição de domínio.
