# Arquivos fiscais e apontamentos Contmatic

Em **Configurações → Integrações**, selecione o estabelecimento e a competência. Proprietários, administradores e gestores podem solicitar o lote de folha, que consulta o fechamento mensal. AFD e AEJ estão bloqueados na interface e no servidor até validação independente dos leiautes e assinaturas e configuração do certificado aplicável. A versão 3 do fechamento preserva também os lançamentos de jornada. A versão 2 continua disponível com os dados que existiam quando o mês foi fechado, com aviso. Guarde o lote e o hash do fechamento para conciliação.

## Homologação fiscal

Os formatadores internos de prévia usam AFD 004 e AEJ 002, ISO-8859-1 e CRLF; não estão disponíveis para download. Sua liberação requer validação independente e homologação. Para futura avaliação, são necessários o registro real `FISCAL_INPI`, o documento e o nome do desenvolvedor em `FISCAL_DEVELOPER_DOCUMENT` e `FISCAL_DEVELOPER_NAME`; para o AEJ, também `FISCAL_DEVELOPER_EMAIL` e `FISCAL_PTRP_VERSION`. CNO e CAEPF, quando aplicáveis, vêm dos campos `cno` e `caepf` de `companies.rep_config`. Essas configurações não desbloqueiam a exportação.

- As novas marcações guardam os campos históricos e o hash do tipo 7 no momento da gravação. O cancelamento preserva a marcação no AFD. Um período que contém registro sem os campos históricos necessários exige recuperação da fonte original.
- Para estabelecimentos com `rep_p` ativo, alterações cadastrais geram registros dos tipos 2 e 5. O CPF do responsável vem do atributo administrativo `cpf` em `auth.users.raw_app_meta_data`. Atribua o CPF verificado de cada operador antes de habilitar as gravações fiscais. A falta de identificação fica registrada como lacuna e impede a emissão da prévia daquele período.
- A infraestrutura pode registrar ajustes reais do relógio (tipo 4) e eventos de energia e disponibilidade (tipo 6) por `record_rep_event`. O mesmo UUID deve acompanhar as tentativas de entrega de um evento. A ligação com o monitor do ambiente, o cadastro inicial e a reconciliação de NSRs anteriores precisam ser validados por estabelecimento.
- O AEJ conserva marcações originais, desconsideradas e incluídas manualmente com motivo. Usa as faixas contratuais e os minutos do cartão fechado, inclusive nas viradas de dia. Um ajuste sem motivo individual requer revisão. O registro 07 inclui o DSR, a folga compensatória de feriado e os créditos e compensações confirmados, além da falta integral apurada. Pré-assinalações e identificação de múltiplos vínculos no eSocial ainda exigem dados e homologação. Validar também a duração contratual reduzida nos horários noturnos aplicáveis.
- A ferramenta de assinatura aceita certificado e cadeia em PEM e usa OpenSSL 3. Ela verifica os mesmos bytes com as raízes informadas antes de criar o arquivo `.p7s`. O certificado ICP-Brasil do desenvolvedor e a chave ficam na estação de assinatura. A verificação automática usa uma autoridade fictícia. O AFD usa o nome REP-P composto por AFD, registro no INPI, documento do empregador e REP_P.txt. Arquive cada competência em uma pasta própria, pois o nome se repete entre os meses. A emissão oficial requer validação integral do leiaute, cobertura dos eventos, nomenclatura regulamentar e assinatura com o certificado correspondente.

```sh
sh scripts/assinar-fiscal.sh previa.txt certificado.pem chave.pem intermediarias.pem raizes.pem
```

[Leiaute AFD do MTE](https://www.gov.br/trabalho-e-emprego/pt-br/assuntos/inspecao-do-trabalho/fiscalizacao-do-trabalho/leiaute-do-arquivo-fonte-de-dados-afd.pdf) · [Leiaute AEJ do MTE](https://www.gov.br/trabalho-e-emprego/pt-br/assuntos/inspecao-do-trabalho/fiscalizacao-do-trabalho/leiaute-do-arquivo-eletronico-de-jornada-aej.pdf)

## DSR e banco de horas no fechamento

Em **Cartão de ponto → DSR e banco de horas**, selecione o funcionário, a competência e o dia. Classifique o descanso pela escala efetivamente praticada e registre os minutos destinados ao banco em cada faixa de extra e os minutos de compensação utilizados. Informe a justificativa. Para estornar, corrija os campos da mesma data e justifique a alteração. Cada revisão guarda o responsável e a data da gravação.

O saldo exibido soma os créditos e subtrai as compensações daquela competência. O lançamento usa minutos efetivos de jornada em proporção simples. Saldo inicial, fatores de conversão previstos em acordos e vencimento de créditos dependem de conciliação específica. A apuração monetária do reflexo de DSR sobre extras é assunto da folha.

O fechamento confere os créditos com as extras da mesma faixa no cartão e congela as decisões com o hash do período. Uma correção em mês fechado exige reabertura justificada e novo fechamento. O histórico anterior permanece disponível no banco. O fechamento e a reabertura respeitam o mesmo corte de jornada das 6h no fuso do estabelecimento usado para selecionar as marcações. A folha recebe apenas o excedente de cada faixa após os créditos. Da falta apurada no dia são deduzidos os minutos compensados, até o limite da falta. Descanso confirmado exclui o desconto de falta daquele dia. Revise os dias com DSR e compensação de acordo com a escala antes de fechar.

## Preenchimento da planilha Contmatic

1. No Phoenix, gere a **planilha de apontamentos em XLS com seleção de eventos**. Selecione as rubricas de horas extras e faltas em horas que o escritório usa. Este conector atende a planilhas BIFF8 com um código de empregado por grupo, uma linha por evento e referências vazias. Empresas com rateio em vários locais precisam de distribuição por local antes de usar o conector.
2. No Ponto Inteligente Pro, preencha os mesmos quatro códigos de evento e baixe o lote JSON do fechamento. Cada funcionário precisa ter o número da folha cadastrado antes do fechamento. A apuração usa minutos inteiros e confere os totais diários com o resumo.
3. Baixe o artefato **apontamentos-contmatic** da execução do GitHub Actions, extraia o JAR e execute com Java 17 ou posterior. Também é possível compilá-lo com `mvn -f scripts/contmatic/pom.xml verify`.
4. Informe o lote, a planilha original, uma pasta de saída já criada, o nome da aba, a primeira e a última linha dos lançamentos, as colunas de empregado/evento/referência e as células de documento e competência. As duas células devem conter apenas o CPF/CNPJ e a competência em MM/AAAA ou AAAA-MM. O exemplo abaixo usa posições fictícias. Se o modelo do escritório tiver outra estrutura, valide o mapeamento antes de importar.
5. Confirme com o contador a unidade das rubricas. Em `HHMM`, 90 minutos são escritos como `1,30`. Em `CENTESIMAL`, são escritos como `1,50`. A unidade escolhida vale para todos os eventos desse lote.
6. A cópia conserva o nome do modelo. No Phoenix, use o Robomatic para importar a planilha em uma competência de teste. Concilie os valores por matrícula e rubrica antes do cálculo. O lote JSON é a entrada do preenchimento da planilha. O arquivo entregue ao Phoenix é a cópia XLS. Reimportações devem ser conferidas no Phoenix para evitar lançamentos em duplicidade.

```sh
java -jar apontamentos-contmatic-1.0.jar lote.json modelo.xls saida Mensal 8 75 A D E B2 F2 HHMM
```

[Procedimento da Contmatic para planilhas de apontamentos](https://autoatendimento.contmatic.com.br/hc/pt-br/articles/36696601874707-Folha-Importa%C3%A7%C3%A3o-da-planilha-de-apontamentos)
