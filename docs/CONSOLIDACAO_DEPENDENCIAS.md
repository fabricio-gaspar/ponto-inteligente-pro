# Dependências e limpeza do WF Ponto

## Inventário em 22/12/2026

O Nginx usa `/var/www/wfponto/releases/ca2216e/dist`. O serviço de funções monta `/opt/ponto-sistema-wfd/volumes/functions` em `/home/deno/functions`. Os arquivos implantados são cópias de execução de `supabase/functions`; diferenças de formatação não significam necessariamente diferenças de comportamento. A comparação de hashes encontrou divergências e não comprova equivalência integral. Não substituir a pasta ativa indiscriminadamente.

Os serviços de tarefas comerciais e conciliação Asaas executam `/usr/local/libexec/wfdigital-ponto/run-master-workers.py`. Seu hash coincide com `scripts/run-master-workers.py`. O arquivo de ambiente em `/etc/wfdigital` deve permanecer fora do repositório. Os serviços precisam da cópia instalada para executar com usuário próprio.

O motor facial ativo é uma imagem Docker independente, sem montagem de código do host. O código de construção está em `services/uniface` e `services/uniface-identity`. A construção da extensão agora usa `services/uniface/challenge.py` como fonte do desafio, compartilhada com a base. O verificador de imagem usa a mesma origem. O arquivo antigo da extensão permanece para compatibilidade com construções anteriores. A construção exige primeiro a imagem base local descrita no README.

## Candidatos para revisão, sem exclusão

Os tamanhos abaixo são blocos ocupados medidos com `du` na VPS em KiB, exceto quando indicado. Podem incluir blocos compartilhados. São estimativas de ocupação, não garantia de espaço recuperável.

| Caminho original | Uso e destino | Evidência e risco |
| --- | --- | --- |
| `services/uniface-identity/challenge.py` (Mac) | Desafio facial. A nova construção usa `services/uniface/challenge.py`. | SHA-256 idêntico na revisão. Consumidores externos e builds antigos não foram descartados. Baixo risco para o novo build, verificar antes de excluir. |
| `/var/www/wfponto/releases/4b6360c` | Frontend anterior, 19.744 KiB. Atual em `ca2216e`. | Não é a raiz ativa do Nginx, mas é alvo de reversão da versão atual. Manter até encerrar a janela de reversão. |
| `/var/www/wfponto/releases/b6d9c9e` | Frontend anterior, 17.648 KiB. | Fora da raiz ativa. Pode servir a reversões anteriores; avaliar cadeia de rollback antes de remover. |
| `/var/www/wfponto/releases/0f406c8` | Frontend anterior, 17.652 KiB. | Fora da raiz ativa. Referenciado por reversões antigas. Risco médio. |
| `/opt/ponto-sistema-wfd/releases/20261214-build-393c663` | Build antigo, 4.280 KiB. | Não aparece nos volumes dos contêineres ativos examinados. Uso por scripts históricos e recuperação ainda precisa ser descartado. |
| `/opt/ponto-sistema-wfd/releases/20261214-build-393c663-clean`, `candidato-final-20261214`, `candidato-seguranca-20261214` | Builds anteriores, 3.596 KiB cada. | Não aparecem nos volumes ativos examinados. Não há destino único confirmado para todos os arquivos. Revisar conteúdo e recuperação antes da exclusão. |
| `/opt/ponto-sistema-wfd/deployments` | Histórico de implantação e reversão, 134.036 KiB no total. | Contém o rollback ativo em `acesso-ca2216e` e a versão anterior em `endereco-4b6360c`. Preservar a pasta e verificar cada implantação separadamente. |

Nenhum arquivo antigo foi excluído. Dados do PostgreSQL, volumes de armazenamento, segredos, certificados e configurações de serviços ativos ficam fora da lista de limpeza. A ausência de montagem não comprova ausência de consumidores em tarefas agendadas ou procedimentos manuais.

## Verificações

A busca adicional por nomes de releases em configurações Nginx, unidades systemd, executáveis de tarefas e arquivos de implantação encontrou referências a `4b6360c`, `b6d9c9e` e `0f406c8` nos procedimentos de reversão. Os três devem ser preservados por enquanto. Os três candidatos de dezembro pesquisados não tiveram referências textuais nesses locais. Isso não cobre tarefas externas, arquivos binários ou restaurações manuais. O espaço efetivamente liberável ainda depende da revisão dessas rotinas e da retenção de backups.

Foram conferidos os volumes Docker ativos, a configuração da raiz publicada e os caminhos de execução dos dois serviços de tarefas. Os testes do desafio facial passaram com dados sintéticos. O contexto de cópia do Docker foi validado em uma construção isolada. A construção completa da extensão depende da imagem base, ausente neste Mac. A imagem ativa na VPS permanece inalterada. Antes de excluir versões antigas, conferir também referências em timers, scripts de reversão e backups e obter autorização específica.
