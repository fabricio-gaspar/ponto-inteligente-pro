# Relatório de execução do roteiro comercial

Data: 11/12/2026. Produto preservado; nenhum projeto recriado e nenhum histórico apagado.

## A. Diagnóstico e alcance

A revisão de código confirmou problemas em consumo biométrico, vínculos de terminal, rejeição por janela operacional, fechamento dependente de totais do navegador, mês/fuso, conversão noturna, truncamento de consultas, reconciliação offline, leitura de dados pessoais por operadores e limites comerciais. A análise aprofundada executada sobre o commit anterior às correções retornou dez achados (um crítico e nove alertas); os resultados não representam um novo scan do código corrigido.

Prioridade crítica: exposição do cadastro completo a operadores e integridade/autorização da evidência de ponto. Prioridade alta: cálculo autoritativo do fechamento, prova biométrica reutilizável e conversão de minutos noturnos. Prioridade média: competências inválidas, exportação incompleta, perda de metadados na sincronização e configuração biométrica inconsistente. Prioridade baixa: avisos de tamanho de pacote e nomenclaturas herdadas.

Esta entrega não comprova todos os critérios do roteiro. A navegação sem falhas não é teste de criação, edição, apuração e fechamento de cada módulo.

## B. Correções executadas

1. Trechos compatíveis do PR #3 reaproveitados, sem merge automático: prova vinculada ao terminal, imagem de referência AWS em bytes/S3, limites compartilhados, marcações fora da janela preservadas e sinalizadas.
2. Migração atômica: consumo da prova e gravação da marcação na mesma transação; tentativas idempotentes não duplicam registros.
3. Fechamento recalculado no servidor com o motor puro já utilizado no painel; totais enviados pelo navegador ignorados. Consultas paginadas, vínculos de horário e escala considerados.
4. Consulta de marcações inclui dias de fronteira; agrupamento operacional decide a competência. Fim de fevereiro, meses de 30 dias e bissextos corrigidos nas exportações.
5. Hora noturna reduzida converte minutos reais pelo fator 60/52,5. Teste de 22h–5h resulta em oito horas na unidade reduzida; isso não homologa todas as convenções coletivas.
6. Edições de pares visíveis preservam trabalho posterior à sexta marcação. Feriado de outra empresa não altera o cartão. Ocorrência pendente não concede abono.
7. Sincronização mantém chave e horário originais e substitui o registro local pela identidade, NSR e hash retornados pelo servidor.
8. Exportação administrativa paginada e identificada como parcial, não backup restaurável. Downloads aguardam consumo do arquivo antes de liberar a URL.
9. Cadastro completo de funcionários restrito à gestão; quiosque consulta diretório mínimo autorizado, sem CPF, contatos, credenciais ou fotos de referência.
10. Limite vigente de funcionários aplicado por gatilho. Gestores não editam seu próprio cartão, afastamento ou abono; outro gestor faz a revisão.
11. Revogação do consentimento invalida sessões pendentes e aprovadas; resultado biométrico reconsulta cadastro ativo e consentimento antes da comparação.
12. Validação dos pedidos preserva GUIDs legados existentes, sem exigir versão RFC de UUID. Isso eliminou erros 400 em dispositivos e usuários.
13. Atualização de dependências vulneráveis; validação automática alinhada ao Bun e TypeScript nativo. Nenhuma vulnerabilidade conhecida encontrada nas 51 dependências de produção verificadas.
14. Registro de service worker bloqueado em previews e páginas incorporadas; limpeza limitada ao worker do aplicativo. Recuperação de inicialização e Error Boundary preservados.
15. PR #4: formatadores puros experimentais e testes reaproveitados; sem endpoint fiscal, sem habilitar emissão oficial, sem fabricar certificado ou dados do desenvolvedor.

Migrações aplicadas: 0003_atomic_verified_punch_and_operation_window; 0004_minimize_employee_read_and_enforce_plan_capacity; 0005_independent_employee_time_adjustments.

Serviços implantados: access-admin, employee-portal, biometric-session, record-punch, close-period e kiosk-directory.

## C. Validação e evidências

- Testes de unidade e regressão: 113 testes aprovados em 20 arquivos, com no máximo dois trabalhadores.
- Banco PostgreSQL descartável: reprodução das migrations legadas e Drizzle, RLS entre duas organizações, grants, assinaturas, capacidade, prova atômica e revisão independente. Passou; não é teste de instalação limpa das migrations antigas sem baseline.
- TypeScript, lint sem avisos e build: executados. Aviso não bloqueante de pacote maior que 500 kB.
- Deno: sete entradas de funções verificadas. Não equivale a teste real com AWS.
- Navegador: login em 1280×1800 e 390×844; 28 telas administrativas autenticadas abertas em modo leitura. Após corrigir GUIDs, nenhuma exceção de página ou erro de consulta observado nessa navegação.
- Recuperação: inicialização propositalmente interrompida exibiu “A atualização não foi carregada” e botão de recuperação.
- Download: arquivo real baixado contendo 1.001 funcionários sintéticos, em páginas; plano e respostas simulados apenas no teste de navegador, sem alterar dados ou plano reais.
- Chamadas com token inválido a record-punch, kiosk-directory e close-period: 401; nenhum registro criado.
- Verificação básica de segurança: sem achados. Scan aprofundado examinou o estado anterior às correções, não foi usado para declarar o sistema limpo.

## D. Pendências e classificação

**NÃO APTO — PENDÊNCIAS BLOQUEANTES.** Não foi ativado um “modo segurança” ou feito bloqueio geral do login/painel.

Pendências externas: teste com funcionário consentindo e assinatura paga real; câmera/terminal e AWS configurados; certificado válido, dados reais do desenvolvedor e registro INPI; validação independente dos leiautes AFD/AEJ; revisão jurídica do consentimento; fontes privadas dos documentos antigos; ambiente gerenciado isolado para restauração e aceite destrutivo.

Pendências de implementação/aceite não concluídas: geração comercial integral de relatórios no servidor; validação completa de tolerâncias, faixas de extras, DSR e convenções coletivas; marca compartilhada por organização; revisão exaustiva de formulários móveis, impressão e todos os fluxos de criação/edição. Cobrança recorrente não foi acrescentada. O preenchimento Java/Contmatic e migrations fiscais do PR #4 não foram integrados.

Dados já entregues ao navegador continuam copiáveis. Arquivos baixados não podem ser revogados. Links antigos mantêm seu prazo original. Não se trata de homologação legal ou fiscal.

## E. GitHub e arquivos

Repositório solicitado: fabricio-gaspar/ponto-inteligente-pro. Branch local: main. O remoto do sandbox é gerenciado pelo Lovable; não foi executado push direto nem merge.

Main consultada no GitHub: a2360cd8f4fe985b90dc2e4b25fb5769ca40a80f. PR #3 e PR #4 continuam abertos, não mesclados. Últimas execuções consultadas: 46167459594, 46164692382 e 46154287138, todas concluídas com sucesso para seus próprios SHAs; não validam este novo commit.

Código das correções salvo no commit 6828fe12a1598854dec66936b23079978cc467ef (gerado pela plataforma). Link candidato, não confirmação de envio: https://github.com/fabricio-gaspar/ponto-inteligente-pro/commit/6828fe12a1598854dec66936b23079978cc467ef . O commit final de documentação é informado na entrega; não foi criado PR novo e o push ao GitHub não está confirmado.

A lista exata de arquivos consta no diff entre fd5bff4 e 6828fe1 e no anexo de inventário. Regras puras foram movidas para functions/_shared com reexports nos caminhos originais; os módulos não foram recriados.
.github/workflows/quality.yml
AGENTS.md
bun.lock
docs/PRODUCTION_CHECKLIST.md
docs/SECURITY.md
drizzle/migrations/0003_atomic_verified_punch_and_operation_window.sql
drizzle/migrations/0004_minimize_employee_read_and_enforce_plan_capacity.sql
drizzle/migrations/0005_independent_employee_time_adjustments.sql
drizzle/migrations/meta/0003_snapshot.json
drizzle/migrations/meta/0004_snapshot.json
drizzle/migrations/meta/0005_snapshot.json
drizzle/migrations/meta/_journal.json
package.json
roadmap.md
scripts/test-punch-rules.sql
scripts/validate-migrations.mjs
src/components/kiosk/KioskHistory.tsx
src/components/kiosk/KioskMode.tsx
src/integrations/supabase/types.ts
src/lib/commercial.ts
src/pages/config/BackupConfig.tsx
src/pages/config/BiometriaConfig.tsx
src/pages/config/RepConfig.tsx
src/pages/movimentacoes/Batidas.tsx
src/pages/relatorios/Extras.tsx
src/pages/relatorios/Resumo.tsx
src/pages/relatorios/ResumoEscritorio.tsx
src/services/attendanceOccurrenceService.ts
src/services/calculationEngine.ts
src/services/databaseService.ts
src/services/downloadBlob.ts
src/services/exportService.ts
src/services/kioskDirectoryService.ts
src/services/offlineStorage.ts
src/services/paginatedRead.ts
src/services/periodBounds.ts
src/services/periodClosureService.ts
src/services/scheduleCalendar.ts
src/services/serviceWorker.ts
src/services/serviceWorkerPolicy.ts
src/services/syncService.ts
src/services/timecardService.ts
src/services/workdayService.ts
src/test/close-period-authority.test.js
src/test/commercial.test.ts
src/test/fiscal-exports.test.ts
src/test/kiosk-directory.test.ts
src/test/legacy-identifiers.test.ts
src/test/paginated-read.test.ts
src/test/period-boundaries.test.ts
src/test/punch-biometrics.test.ts
src/test/service-worker-policy.test.ts
src/test/sync-reconciliation.test.ts
src/test/timecard-evidence.test.ts
src/types/index.ts
supabase/functions/_shared/biometric-policy.ts
supabase/functions/_shared/calculation-engine.ts
supabase/functions/_shared/domain-types.ts
supabase/functions/_shared/fiscal-preview/formats.ts
supabase/functions/_shared/fiscal-preview/payroll.ts
supabase/functions/_shared/journey-days.ts
supabase/functions/_shared/paginated-read.ts
supabase/functions/_shared/period-bounds.ts
supabase/functions/_shared/schedule-calendar.ts
supabase/functions/_shared/timecard-calculation.ts
supabase/functions/_shared/workday.ts
supabase/functions/access-admin/index.ts
supabase/functions/biometric-session/index.ts
supabase/functions/biometric-session/reference-image.ts
supabase/functions/close-period/deno.json
supabase/functions/close-period/index.ts
supabase/functions/employee-portal/index.ts
supabase/functions/kiosk-directory/index.ts
supabase/functions/record-punch/index.ts
vitest.config.ts
