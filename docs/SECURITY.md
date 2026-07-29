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

## Exceção de dependência conhecida

Em 29/07/2026, `npm audit` reporta o aviso `GHSA-qwww-vcr4-c8h2` no React Router,
sem versão corrigida disponível. O aviso afeta ações no modo React Server
Components. Este projeto é uma SPA cliente com `HashRouter` e não habilita RSC
nem server actions. O aviso permanece registrado e deve ser reavaliado quando
uma versão corrigida for publicada.
