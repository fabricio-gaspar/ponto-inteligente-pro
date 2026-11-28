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
- Quando houver saída de referência no S3, validar também a leitura do objeto privado pelo papel usado na comparação, com acesso limitado ao prefixo configurado.
- Rejeição por biometria, falta de localização e perímetro quando exigidos.
- Marcação antes e depois da janela diurna e noturna. Conferir o horário original no comprovante e o aviso na tela de batidas do RH.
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
