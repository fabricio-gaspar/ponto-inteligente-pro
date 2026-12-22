# Consolidação de dependências do WF Ponto

## Resultado da revisão de 22/12/2026

A raiz publicada pelo Nginx é `/var/www/wfponto/releases/ca2216e/dist`. O serviço de funções monta `/opt/ponto-sistema-wfd/volumes/functions` em `/home/deno/functions`. São cópias de execução que precisam permanecer até existir um processo de implantação validado para substituí-las.

O código-fonte do aplicativo está neste repositório. Os serviços de tarefas comerciais e de conciliação Asaas executam `/usr/local/libexec/wfdigital-ponto/run-master-workers.py`, cujo conteúdo coincide com `scripts/run-master-workers.py`. A instalação separada atende ao usuário de serviço. As variáveis em `/etc/wfdigital` permanecem fora do Git.

O motor facial ativo usa a imagem Docker `ponto-uniface-adaptive:20261215`, sem montagem de código do host. O código de construção está em `services/uniface` e `services/uniface-identity`. A construção da extensão usa `services/uniface/challenge.py` como origem única do desafio. A cópia antiga em `services/uniface-identity/challenge.py` tem o mesmo SHA-256 e foi preservada. O build completo exige a imagem base descrita no README, ausente neste Mac. O contexto de cópia foi validado isoladamente e os testes do desafio passaram com dados sintéticos. A imagem em produção não foi alterada.

## Dependências externas preservadas

| Origem na VPS | Consumidor e finalidade | Destino e decisão |
| --- | --- | --- |
| `/etc/nginx/conf.d/wfponto.conf` | Nginx, endereços e publicação | Configuração operacional ativa. Preservar junto aos certificados. |
| `/opt/ponto-sistema-wfd/volumes/functions` | Functions e Studio, execução e visualização | Código mantido em `supabase/functions`; cópia de execução necessária. |
| `/opt/ponto-sistema-wfd/volumes/db` | PostgreSQL, dados e scripts de inicialização | Migrações no repositório; manter dados e scripts instalados. |
| `/opt/ponto-sistema-wfd/volumes/storage` | Storage e imgproxy, arquivos de clientes | Dados persistentes. Preservar integralmente. |
| `/opt/ponto-sistema-wfd/volumes/api`, `volumes/pooler`, `volumes/realtime` e `volumes/snippets` | Gateway, pooler, realtime e Studio | Configurações montadas pelos serviços. Preservar. |
| `/root/ponto-postgres-backup-cZkGQwCx/database.backup` | Contêiner de backup, cópia montada | Preservar conforme a rotina de recuperação. |
| `/usr/local/libexec/wfdigital-ponto/run-master-workers.py` | Tarefas comerciais e conciliação Asaas | Origem em `scripts/run-master-workers.py`. Preservar instalação e permissões. |

Os timers de saúde, conciliação, tarefas comerciais e backup estavam presentes. As quatro unidades de serviço apresentaram resultado de última execução `success` e código zero. Isso confirma o estado informado pelo systemd, sem provar uma restauração de backup.

## Funções e configurações

Foram comparados os 53 arquivos TypeScript implantados com o código do repositório. Os resultados foram 21 idênticos, 26 com estrutura JavaScript normalizada semelhante, um com diferença estrutural e cinco presentes somente na VPS. A comparação normalizada remove tipos e comentários e simplifica alguns blocos e imports. Ela serve para triagem e não comprova equivalência de execução.

- `_shared/http.ts` usa uma expressão regular equivalente para o domínio e inverte a ordem da avaliação da origem configurada e do domínio. Em 48 comparações locais de respostas de origem e preflight, com ambiente simulado, não houve divergência. O comportamento com falhas de leitura do ambiente não foi homologado. Nenhuma versão foi sobrescrita.
- `main/` contém o despachante do runtime e seus módulos. `hello/index.ts` é um exemplo do runtime. Eles não foram incorporados ao código de negócio e devem ser preservados até validação do runtime.
- No repositório, `_shared/access_test.ts` e `master-customer-password/workflow_test.ts` são testes. `_shared/aws-face-match.ts` é utilizado por teste em `src/test`. A ausência desses três na cópia implantada não é falha de publicação.
- Os três `deno.json` implantados coincidem com os arquivos do repositório. `deno.jsonc` contém mapeamentos de imports do runtime e deve ser preservado. Os arquivos `deno.lock` do repositório não estavam na árvore implantada examinada. A reprodução exata da resolução de dependências em produção ainda precisa ser validada antes de mudar o processo de publicação.

Para repetir a comparação em uma cópia autorizada da árvore implantada, execute `node scripts/compare-edge-functions.mjs supabase/functions CAMINHO_DA_COPIA`. O comando é somente leitura e lista caminhos, sem conteúdo dos arquivos. Ele rejeita links simbólicos e não compara arquivos que não sejam TypeScript.

## Candidatos à exclusão

Os tamanhos são blocos ocupados medidos com `du -sk` na VPS. A soma é estimativa, pois blocos compartilhados e o sistema de arquivos podem alterar o espaço recuperado. Não houve exclusão.

| Caminho | KiB | Uso anterior e destino atual | Recomendação |
| --- | ---: | --- | --- |
| `/opt/ponto-sistema-wfd/releases/20261214-build-393c663` | 4.280 | Build antigo do frontend. A versão atual está em `ca2216e/dist`. Contém também metadados AppleDouble. | Candidato de baixo risco operacional após confirmar a retenção histórica. |
| `/opt/ponto-sistema-wfd/releases/20261214-build-393c663-clean` | 3.596 | Build antigo do frontend. A versão atual está em `ca2216e/dist`. | Candidato de baixo risco operacional após confirmar a retenção histórica. |
| `/opt/ponto-sistema-wfd/releases/candidato-final-20261214` | 3.596 | Candidato antigo do frontend. A versão atual está em `ca2216e/dist`. | Candidato de baixo risco operacional após confirmar a retenção histórica. |
| `/opt/ponto-sistema-wfd/releases/candidato-seguranca-20261214` | 3.596 | Candidato antigo do frontend. A versão atual está em `ca2216e/dist`. | Candidato de baixo risco operacional após confirmar a retenção histórica. |
| `/opt/ponto-sistema-wfd/releases/funcoes-final-20261214` | 88 | Quatro arquivos antigos de funções. `portal-password.ts` coincide com a versão ativa. Os três índices diferem da versão ativa e do código atual. | Candidato de risco baixo para a execução atual, médio para recuperação histórica. Arquivar se essa versão precisar ser recuperável. |
| `/opt/ponto-sistema-wfd/volumes/functions/._asaas-sandbox-probe-7d38fc` | 163 bytes de conteúdo | Identificado pelo sistema como metadado AppleDouble. Não é fonte TypeScript. | Candidato pequeno, baixo risco. Remover somente com autorização específica. |

Os cinco diretórios antigos somam 15.156 KiB, cerca de 14,8 MiB. Foram conferidos os mounts dos contêineres ativos, a raiz Nginx, processos, unidades systemd, cron, links simbólicos e referências textuais nos scripts e históricos de implantação examinados. Não foram encontradas referências aos cinco candidatos nesses locais. Os três índices antigos de funções são versões históricas distintas, sem indicação de que a funcionalidade atual dependa delas. Os builds antigos contêm arquivos diferentes do frontend ativo e não foram tratados como cópias byte a byte. Não foi possível excluir dependências de rotinas externas ou procedimentos manuais de restauração.

## Preservar

- `/var/www/wfponto/releases/ca2216e` é a versão ativa. `4b6360c`, `b6d9c9e` e `0f406c8` são referenciadas por procedimentos de reversão. Preservar enquanto esses procedimentos forem necessários.
- As demais releases em `/var/www/wfponto/releases` têm referências em históricos de implantação examinados, inclusive inventários antigos. Não há recomendação de exclusão automática. A pasta `/opt/ponto-sistema-wfd/deployments` contém scripts, estados e cópias de reversão.
- Preservar volumes de PostgreSQL, armazenamento, gateway, funções ativas, imagem facial ativa, backups, certificados e arquivos de ambiente. O backup montado pelo serviço de PostgreSQL continua sendo necessário.
- Preservar a cópia antiga do desafio facial no repositório até validar construções e consumidores externos. Sua remoção não faz parte desta revisão.

## Verificação

A validação do projeto passou com typecheck, lint, 564 testes aprovados e quatro ignorados, validação das migrações e build. O teste automatizado do comparador passou. A comparação de funções é local e não substitui um teste integrado de publicação. Nenhum dado de cliente foi modificado e nenhuma função foi republicada nesta revisão. Antes da limpeza, confirmar retenção e recuperação dos candidatos e obter autorização para os caminhos específicos.
