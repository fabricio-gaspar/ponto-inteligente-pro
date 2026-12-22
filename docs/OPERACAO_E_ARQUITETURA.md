# Arquitetura e operação do WF Ponto

## Organização

A aplicação permanece modular no mesmo repositório e no banco compartilhado com isolamento por organização. A separação acompanha responsabilidades existentes.

| Área | Interface | Regras e execução |
| --- | --- | --- |
| Master | `src/pages/master`, `src/services/master` | `master-*`, tarefas comerciais e cobrança Asaas |
| Empresa | `src/pages/cadastros`, `config`, `movimentacoes`, `relatorios` | `access-admin`, serviços de organização e migrações |
| Quiosque | `src/components/kiosk` | `kiosk-directory`, `kiosk-terminal`, `record-punch` |
| Jornada | `src/services` e relatórios | Regras compartilhadas em `supabase/functions/_shared` |
| Biometria | Cadastro e quiosque | `biometric-session`, motor em `services/uniface*` |
| Portal do empregado | `src/pages/portal` | `employee-portal`, sessão própria |
| Dados | Serviços de acesso existentes | Migrações Supabase e instalador PostgreSQL em `database/postgresql` |

Preservar as fronteiras de sessão, autorização e regras de cálculo descritas em `AGENTS.md`. O isolamento exige validação no servidor e políticas do banco. A organização dos diretórios sozinha não garante isolamento.

## Fonte e pacote central

O repositório GitHub é a origem oficial de aplicação, funções, banco, motor facial e operações. O pacote central reúne o arquivo de origem do commit e uma cópia derivada das funções, com manifesto de integridade. Os arquivos instalados na VPS continuam necessários para executar os serviços. Eles devem ser atualizados a partir da origem versionada mediante validação.

```bash
node scripts/platform-release.mjs build /caminho/pasta-nova
node scripts/platform-release.mjs verify /caminho/pasta-nova
```

O pacote exige checkout limpo. O workflow gera o artefato após aprovação das verificações na branch principal. Não contém credenciais locais não versionadas. O arquivo de origem inclui os componentes rastreados pelo Git. A aplicação web deve ser construída com a configuração pública do ambiente correto.

## Pacote de funções

O fluxo de qualidade gera um artefato do commit aprovado na branch principal, com hashes SHA-256, código e arquivos de dependências versionados. Testes não entram no pacote. A geração exige que os arquivos de origem estejam limpos no Git.

```bash
node scripts/edge-release.mjs build /caminho/pasta-nova
node scripts/edge-release.mjs verify /caminho/pasta-nova
```

O manifesto detecta mudanças, arquivos ausentes e extras. Ele verifica integridade, sem autenticar sozinho a origem. Use o artefato do workflow aprovado e confira o commit. Os módulos `main`, `hello` e a configuração do runtime Supabase são preservados no host. Nunca substitua a árvore ativa inteira pelo pacote.

A publicação em produção continua controlada. Antes de promover um pacote, validar o runtime Deno e suas versões em homologação, comparar a árvore ativa, preservar configurações do runtime, fazer backup e preparar reversão. A comparação pode ser feita com `scripts/compare-edge-functions.mjs`. Diferenças de formatação e da ordem de avaliação em CORS foram documentadas em `CONSOLIDACAO_DEPENDENCIAS.md`. Ainda falta homologar a implantação integral de um pacote novo no runtime de produção. O workflow não publica automaticamente na VPS.

## Recuperação

A rotina instalada gera dump PostgreSQL e arquivo de configuração/armazenamento em `/root/ponto-sistema-wfd-backups`, com checksum e permissões restritas. Esses arquivos contêm dados pessoais e segredos. Mantenha-os fora do Git e restrinja o acesso. O arquivo de configuração não cobre sozinho toda a VPS, incluindo certificados e configurações externas.

Para verificar um dump em contêiner descartável, use a imagem PostgreSQL local compatível com a produção. O teste usa rede desabilitada, montagem do dump somente para leitura e banco temporário em memória. O arquivo de papéis é gerado em sessão administrativa autorizada usando `scripts/backup-restore-roles.sql`. Não contém senhas. Guarde-o temporariamente com permissão 0600 e remova-o após o teste.

```bash
bash scripts/verify-postgres-backup.sh backup.dump backup.dump.sha256 imagem-local roles.sql
```

Em 22/12/2026 foi restaurado o dump `ponto_lovable-20261222T061851Z.dump` da VPS com proprietários e permissões. O ambiente descartável apresentou 164 tabelas, 51 tabelas públicas com RLS, 86 políticas e 111 funções públicas. O checksum foi validado. O teste não restaura arquivos do storage, certificados, autenticação externa ou a aplicação completa. Uma recuperação integral exige testar também esses componentes em homologação. Ainda é necessário verificar uma cópia externa independente da VPS.

## Monitoramento

Os arquivos de `deploy/operations` versionam o backup, as unidades systemd e o monitoramento. O timer HTTPS consulta a lista `/etc/wfponto/health-targets`. Inclua novos endereços nessa lista ao cadastrar clientes. A verificação cobre resposta HTTP e TLS, sem simular login ou registro de ponto.

Na VPS, `/usr/local/sbin/wfponto-status` reúne estado dos serviços, timers, contêineres, checksum e idade do backup e respostas HTTPS. A instalação foi validada na VPS em 22/12/2026. A cópia anterior do monitoramento foi preservada em `/opt/ponto-sistema-wfd/deployments/monitoramento-WTSFg4H2`. As falhas do timer podem ser consultadas pelo journal do serviço. O painel é uma verificação operacional por comando. Alertas externos e um painel gráfico ainda não foram implantados.

## Motor facial

O Dockerfile da extensão usa o desafio e seus testes da origem `services/uniface`. As cópias antigas foram preservadas por compatibilidade histórica e podem ser avaliadas para limpeza mediante autorização. Em 22/12/2026, o build da extensão e seus testes passaram sem rede em uma imagem descartável baseada na imagem ativa. Isso não substitui uma reconstrução completa da imagem base e não alterou a imagem em produção.

## Publicação controlada

O coordenador `deploy/operations/promote-platform.py` verifica a base ativa, publica funções e frontend e reverte as funções se a publicação do frontend falhar. Os promotores preservam os arquivos anteriores e validam a resposta HTTPS. As operações exigem administrador na VPS e pacotes do mesmo commit aprovado. Os testes de reversão são executados em diretórios temporários na CI.

O fingerprint de esquema compara os arquivos versionados em `supabase/migrations` e `database/postgresql` com a base aprovada em `/etc/wfponto/schema-source.sha256`. Mudanças de esquema exigem migração e homologação próprias antes de atualizar essa base. O fingerprint não demonstra que o banco em execução coincide integralmente com o código. O coordenador não aplica SQL automaticamente.

1. Gere o pacote central de um checkout limpo do commit aprovado.
2. Construa o frontend com a URL e a chave pública do ambiente correto. Nunca inclua a chave de serviço no build.
3. Gere o pacote com `scripts/frontend-bundle.py` e confira o SHA-256.
4. Transfira por SSH o pacote de funções, o frontend e os três promotores para uma pasta temporária privada na VPS.
5. Execute o coordenador com `check` e os parâmetros `--edge`, `--frontend`, `--frontend-sha256`, `--commit` e `--schema-sha256`. Depois execute com `apply`.
6. Confira os registros de reversão em `/opt/ponto-sistema-wfd/deployments`. Os promotores individuais aceitam `rollback REGISTRO` e recusam alterações posteriores incompatíveis.

O processo não publica automaticamente em cada push. A CI produz o pacote aprovado. A promoção em produção exige execução explícita e preservação dos backups. A validação HTTP confirma os endpoints verificados, sem comprovar todos os fluxos autenticados.

## Cópia externa e alertas

O Mac mantém cópias criptografadas e autenticadas em `~/Library/Application Support/WF Ponto/backups`. A tarefa `com.wfponto.offsite-backup` roda às 07h do horário local, quando o Mac e o Chaveiro estão disponíveis. A chave de criptografia permanece no Chaveiro. A chave SSH dedicada só aceita leitura dos backups autorizados pelo comando forçado na VPS. Não inclua o Chaveiro ou a chave privada SSH no Git.

O comando `python3 scripts/offsite-backup.py verify ARQUIVO` verifica autenticação e conteúdo. `stream ARQUIVO` entrega o conteúdo descriptografado ao processo de restauração por um pipe. Redirecionar essa saída para um arquivo cria dados sensíveis em claro. Em 22/12/2026, o dump externo foi restaurado em PostgreSQL descartável no Mac e os 69 arquivos do pacote foram extraídos em contêiner isolado.

O terceiro pacote, `ponto_operacao-<data>.tar.gz`, inclui a versão ativa da interface, a configuração Nginx específica do WF Ponto, serviços e temporizadores, rotinas operacionais, certificados e configuração de renovação. A cópia externa é criptografada. Em 22/12/2026, sua extração e os arquivos essenciais foram conferidos em contêiner isolado. O pacote inclui a lista de imagens em uso, sem exportar as imagens Docker. Para recuperação integral, é preciso disponibilizar essas imagens, a infraestrutura e a chave de recuperação. A extração não comprova uma reconstrução completa em outra VPS.

Ainda é necessário manter uma cópia independente da chave de recuperação em local seguro e validar a execução periódica quando o Mac estiver desligado ou bloqueado. A rotina não apaga backups antigos automaticamente. O workflow externo `Disponibilidade WF Ponto` verifica os endereços HTTPS a cada hora e falha no GitHub quando há erro. A entrega de notificações depende das preferências da conta GitHub. Agendamentos do GitHub podem sofrer atrasos.

A instalação inicial do monitoramento exige o estado anterior conhecido e salva uma cópia da verificação existente em `/opt/ponto-sistema-wfd/deployments`. Se a validação falhar, o instalador restaura a versão anterior. Não execute novamente sem revisar o estado do host.
