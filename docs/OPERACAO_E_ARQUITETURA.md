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

A instalação inicial do monitoramento exige o estado anterior conhecido e salva uma cópia da verificação existente em `/opt/ponto-sistema-wfd/deployments`. Se a validação falhar, o instalador restaura a versão anterior. Não execute novamente sem revisar o estado do host.
