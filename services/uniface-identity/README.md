# Serviço facial UniFace

Este diretório contém a extensão de identificação e verificação passiva usada pelo backend do sistema. O serviço recebe imagens e representações faciais somente pela rede interna autenticada; não deve ser exposto diretamente ao navegador ou à internet. Suas regras de autenticação, limites, modelos, calibração e persistência segura dependem da configuração do ambiente e do backend de ponto.

Para reconstruir as duas imagens a partir da raiz do repositório:

```sh
docker build -t ponto-uniface-candidate:4.5.0-1c366b745295-v4 services/uniface
docker build -f services/uniface-identity/Dockerfile -t ponto-uniface-identity:4.5.0 .
```

A primeira imagem usa as dependências e os modelos fixados em `services/uniface`; a segunda acrescenta a identificação, referências protegidas e comparação passiva. A construção baixa os pesos dos modelos, mas não inclui fotografias, representações faciais de funcionários ou segredos. A execução precisa de configurações e rede privada adequadas; os exemplos de implantação não devem ser aplicados automaticamente em produção.

Os testes usam dados sintéticos. O modo passivo não comprova, por si só, que o vídeo veio de uma câmera física. Calibração, resistência a ataques, licença dos modelos e regressão em dispositivos reais continuam exigindo avaliação própria. Esses arquivos não autorizam alterar a implantação ativa.

## Conferência antes de uma implantação

A camada base fornece `__init__.py` e `server.py`; esta extensão usa
`services/uniface/challenge.py` como fonte única do desafio e substitui
`inference.py` e acrescenta `identity.py`,
`identity_server.py` e `vectors.py`. O ponto de entrada da imagem completa é
`services.uniface.identity_server`. A composição em duas camadas é intencional;
não implante a imagem base isolada como se fosse o motor completo.
O teste do desafio também vem de `services/uniface/tests/test_challenge.py`.
As cópias antigas da extensão permanecem para compatibilidade histórica e não
são utilizadas pelo novo Dockerfile.

Confira a imagem candidata ou ativa contra os arquivos do checkout autorizado:

```sh
python3 scripts/verify-uniface-image.py NOME_OU_ID_DA_IMAGEM
```

O teste lê os arquivos em um contêiner descartável sem rede, confere os hashes
o ponto de entrada, as versões fixadas das dependências e os hashes dos pesos.
Um resultado positivo não prova que variáveis, rede ou limites estejam corretos. Não substitua a imagem ativa apenas por
causa dessa conferência: teste os contratos e conserve um rollback verificável.

Para executar os testes sintéticos da extensão na imagem candidata, a partir
da raiz do repositório:

```sh
docker run --rm --network none --entrypoint python \
  -v "$PWD/services/uniface-identity/tests:/tmp/identity-tests:ro" \
  NOME_OU_ID_DA_IMAGEM -m unittest discover -s /tmp/identity-tests -v
```

Esses testes usam componentes simulados. A robustez diante de fotos, telas,
vídeos, injeção de quadros e diferentes pessoas requer avaliação controlada
separada; não há homologação automática de segurança ou de precisão.
