# Checklist de produção

Este documento separa o que está implementado no código do que depende da
infraestrutura e da operação do cliente.

## Antes da homologação

- Criar um projeto Supabase exclusivo para homologação.
- Aplicar todas as migrations em ordem e executar o lint do banco.
- Para a correção de biometria, aplicar primeiro a migração de marcação atômica, depois publicar `biometric-session` e `record-punch` e por último o frontend.
- Publicar as Edge Functions listadas em `supabase/config.toml`.
- Configurar `PUBLIC_APP_URL` com todas as origens permitidas, separadas por vírgula.
- Configurar segredos fortes e distintos para `RECEIPT_SIGNING_SECRET` e
  `PORTAL_SIGNATURE_SECRET`.
- Configurar AWS Rekognition/Face Liveness com credenciais de menor privilégio,
  região e `AWS_LIVENESS_CLIENT_ROLE_ARN`.
- Provisionar cada navegador/terminal na tela de dispositivos e revogar
  equipamentos descartados.
- Cadastrar ao menos um proprietário em cada organização e validar o isolamento
  com usuários de organizações diferentes.
- Validar envio de convite, recuperação de senha e troca obrigatória da senha
  inicial do portal.

A configuração e os critérios de aceite dos arquivos estão no [guia de exportações fiscais e Contmatic](EXPORTACOES.md).

## Testes de aceite obrigatórios

- Marcação online, repetida e offline com idempotência.
- Jornada noturna, múltiplos intervalos, feriado, férias, afastamento e abono.
- Em um terminal de homologação, testar o rosto cadastrado, uma tentativa com outra pessoa autorizada a participar e uma sessão expirada. Confirmar os limites de vivacidade e comparação do estabelecimento.
- Rejeição por biometria, falta de localização e perímetro quando exigidos.
- Marcação antes e depois da janela diurna e noturna. Conferir o horário original no comprovante e o aviso na tela de batidas do RH.
- Rejeição por biometria, falta de localização e perímetro quando exigidos; marcações fora da janela operacional são preservadas e sinalizadas, sem autorizar horas extras.
- Fechamento, bloqueio de alterações, reabertura justificada e novo fechamento.
- Espelho idêntico no RH e no portal; assinatura vinculada ao snapshot fechado.
- Restauração de backup gerenciado em um projeto descartável.
- Testes de carga, segurança, acessibilidade e compatibilidade nos terminais reais.

## Obrigações externas ao código

- Auditoria trabalhista e jurídica das convenções coletivas aplicáveis.
- Processo de adequação à LGPD para biometria: RIPD, base legal, retenção,
  alternativa não biométrica, atendimento de titulares e resposta a incidentes.
- Pentest independente e revisão de arquitetura/segredos.
- Registro e requisitos formais necessários antes de anunciar o produto como
  REP-P, incluindo os artefatos regulamentares aplicáveis.

O sistema não deve ser comercializado como REP-P certificado apenas porque o
build foi aprovado. A certificação depende do produto implantado, de processos,
documentação e validação externa.

## Evidência desta execução (11/12/2026)

- PR #3: trechos compatíveis reaproveitados; consumo atômico da prova e anotação de janela testados em PostgreSQL descartável.
- PR #4: formatadores puros de prévia reaproveitados e testados; endpoint fiscal, certificado, migrações fiscais e conector Java não habilitados.
- O fechamento recalcula os cartões usando o mesmo motor puro do painel, com evidência consultada pelo servidor. Totais enviados pelo navegador são ignorados.
- Limites de funcionários e revisão independente do próprio ponto/afastamento são protegidos por gatilhos testados.
- A exportação JSON administrativa é parcial e não constitui backup restaurável.
- Login e 28 páginas autenticadas abertos em navegação de leitura; isso não é validação de criação/edição/fechamento em cliente real.
- Testes reais de AWS, assinatura paga e restauração gerenciada ainda dependem de ambiente/dados autorizados.
- Convenções coletivas, DSR parcial, tolerâncias e faixas complexas de extras precisam de homologação independente.
