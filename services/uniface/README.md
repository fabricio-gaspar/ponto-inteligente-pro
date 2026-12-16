# Adaptador UniFace — ambiente de teste

Este serviço experimental ainda **não substitui** o fluxo biométrico do Ponto.
Ele analisa três quadros em memória, usando RetinaFace R50, AuraFace R100 e duas
variantes MiniFASNet. A imagem é construída com UniFace 4.5.0, dependências
fixadas e pesos verificados por SHA-256; o processamento não exige internet.

O serviço confia no backend chamador para autenticar usuário ou terminal,
obter a foto de referência, sortear e vincular o desafio à sessão, impedir
reuso entre sessões e gravar/consumir o resultado atomicamente. Não exponha o
endpoint ao navegador ou à internet. A captura e o desafio não comprovam que
as imagens vieram de uma câmera física; as proteções contra foto, vídeo e
injeção ainda precisam de avaliação específica antes de qualquer uso real.

Os limites são obrigatórios e não têm valores operacionais padrão:

- `UNIFACE_MIN_REAL_CONFIDENCE` e `UNIFACE_MIN_COSINE_SIMILARITY`;
- `UNIFACE_MAX_NEUTRAL_YAW`, `UNIFACE_MIN_TURN_DELTA` e `UNIFACE_MAX_RETURN_DELTA`;
- `UNIFACE_MIN_DETECTION_CONFIDENCE` e `UNIFACE_MIN_FACE_PIXELS`;
- `UNIFACE_CALIBRATION_REFERENCE`, que identifica a avaliação aplicada;
- `UNIFACE_INTERNAL_TOKEN`, segredo exclusivo do serviço, com pelo menos 32 caracteres.

Os limiares da AWS não são diretamente aplicáveis aos escores do UniFace. A
referência de calibração é um identificador operacional e não valida, por si
só, a qualidade da calibração. Também é necessário esclarecer a procedência e
os termos de uso comercial dos pesos e dos dados de treinamento selecionados.

Para construir a imagem de teste a partir da raiz do projeto:

```sh
docker build -t ponto-uniface-candidate services/uniface
```

O processo deve rodar sem privilégios, com sistema de arquivos somente para
leitura, limites de recursos e rede privada dedicada. O endpoint `/verify`
somente deve receber a referência e a direção escolhidas pelo servidor; nunca
deve aceitar decisões ou escores fornecidos pelo cliente. Nenhuma imagem ou
embedding é salvo pelo adaptador.
