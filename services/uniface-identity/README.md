# Serviço facial UniFace

Este diretório contém a extensão de identificação e verificação passiva usada pelo backend do sistema. O serviço recebe imagens e representações faciais somente pela rede interna autenticada; não deve ser exposto diretamente ao navegador ou à internet. Suas regras de autenticação, limites, modelos, calibração e persistência segura dependem da configuração do ambiente e do backend de ponto.

Para reconstruir as duas imagens a partir da raiz do repositório:

```sh
docker build -t ponto-uniface-candidate:4.5.0-1c366b745295-v4 services/uniface
docker build -t ponto-uniface-identity:4.5.0 services/uniface-identity
```

A primeira imagem usa as dependências e os modelos fixados em `services/uniface`; a segunda acrescenta a identificação, referências protegidas e comparação passiva. A construção baixa os pesos dos modelos, mas não inclui fotografias, representações faciais de funcionários ou segredos. A execução precisa de configurações e rede privada adequadas; os exemplos de implantação não devem ser aplicados automaticamente em produção.

Os testes usam dados sintéticos. O modo passivo não comprova, por si só, que o vídeo veio de uma câmera física. Calibração, resistência a ataques, licença dos modelos e regressão em dispositivos reais continuam exigindo avaliação própria. Esses arquivos não autorizam alterar a implantação ativa.
