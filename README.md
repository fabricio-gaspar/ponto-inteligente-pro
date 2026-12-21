# Ponto Inteligente Pro

Plataforma multiempresa de gestão de jornada com quiosque, prova de vida facial,
ocorrências, apuração, fechamento imutável, portal do funcionário e trilha de
auditoria.

## Desenvolvimento local

Requisitos: Node.js 22 e npm.

```bash
cp .env.example .env
npm ci
npm run dev
```

Validação completa:

```bash
npm run validate
```

O CI audita os lockfiles do Bun, npm e Deno a partir de gravidade moderada.
O override de `esbuild` é restrito ao carregador legado usado pelo Drizzle;
ao atualizar o Drizzle, reavalie se ele ainda é necessário e execute os testes
de compatibilidade das ferramentas.

O frontend usa React, TypeScript, Vite e Supabase. Banco, RLS e funções estão em
`supabase/`.

## Planejamento de jornada

Em **Movimentações → Planejamento de Jornada**, o RH pode:

- comparar o horário vigente com uma proposta antes de aplicá-la;
- definir horários diferentes por funcionário e por período de vigência;
- registrar uma troca de horário ou folga excepcional em uma data;
- consultar e cancelar versões sem apagar o histórico;
- revisar alertas de carga semanal, dias consecutivos e descanso entre jornadas.

O cartão-ponto e o fechamento usam a mesma resolução de vigências e exceções do
simulador. O campo `employees.horario_id` continua apenas como horário inicial e
fallback para registros antigos.

## Fluxo de publicação

O branch `main` é a fonte oficial:

```text
ChatGPT/Codex -> GitHub main -> Lovable
Lovable -> GitHub main -> ChatGPT/Codex
```

Antes de desenvolver, atualize a cópia local a partir de `main`. Evite editar os
mesmos arquivos simultaneamente no Lovable e localmente.

## Implantação Supabase

Exemplo usando a CLI:

```bash
supabase link --project-ref <project-ref>
supabase db push
supabase functions deploy access-admin
supabase functions deploy biometric-session
supabase functions deploy close-period
supabase functions deploy commercial-status
supabase functions deploy employee-portal
supabase functions deploy record-punch
```

Segredos obrigatórios:

- `PUBLIC_APP_URL`
- `RECEIPT_SIGNING_SECRET`
- `PORTAL_SIGNATURE_SECRET`
- `AWS_REGION`
- `AWS_ACCESS_KEY_ID`
- `AWS_SECRET_ACCESS_KEY`
- `AWS_LIVENESS_CLIENT_ROLE_ARN`
- `AWS_SESSION_TOKEN` quando aplicável
- `AWS_LIVENESS_AUDIT_BUCKET` opcional

Nunca grave segredos de backend em variáveis `VITE_*`; elas são públicas no
bundle do navegador.

## Limites comerciais

O produto implementa gestão de jornada e controles técnicos importantes, mas
não deve ser anunciado como REP-P certificado sem auditoria independente,
processo jurídico, requisitos formais e geração homologada dos artefatos
regulamentares.

Consulte [o checklist de produção](docs/PRODUCTION_CHECKLIST.md) e
[as decisões de segurança](docs/SECURITY.md).
