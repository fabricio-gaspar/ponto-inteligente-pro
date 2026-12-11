# Project architecture rules
- Preserve HashRouter URLs; auth and portal use distinct session providers because employees do not use app-owned administrative accounts.
- Paid entitlements come from organization_subscriptions and the shared paid policy; company configuration never overrides billing.
- Personal signatures, consent and occurrence acknowledgment are written only by employee-portal using the validated employee session; management approval remains separate.
- Deliver private files through session-checked handlers, not storage signed URLs, because logout must prevent new downloads.
- Keep server policy helpers under supabase/functions/_shared; test their pure rules in Vitest and database grants/triggers with db:test.
- The database regression fixture explicitly restores pre-Drizzle live-baseline functions and policy roles before replay; it validates this deployment, not clean installation from the archived legacy files alone.
