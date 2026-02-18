
## Problema Identificado com Precisão

O banco de dados tem estes valores salvos na `rep_config`:
- `biometryMinQuality: 0.84` (muito restritivo — rejeita capturas válidas de tablet)
- `biometryFramingCheck: true` (ativo — rejeita rostos ligeiramente fora do centro)
- `biometryBlurThreshold: 500` (alto — rejeita imagens levemente desfocadas)
- `biometryLightingMin: 40` / `biometryLightingMax: 220` (faixa estreita)
- `biometryQualityLevel: alto`

O código em `KioskMode.tsx` carrega esses valores e os aplica sobre os novos defaults mais permissivos que foram codificados — ou seja, o banco antigo está **apagando** as melhorias feitas.

Além disso, o código tem uma proteção especial só para `biometryFramingCheck`, mas `biometryMinQuality: 0.84` do banco ainda substitui o novo default `0.55`.

---

## O que Será Feito

### 1. Atualizar os valores no banco diretamente (via SQL)

Aplicar os valores otimizados para reconhecimento facial em condições reais de tablet:

| Parâmetro | Valor atual (banco) | Novo valor otimizado |
|---|---|---|
| `biometryQualityLevel` | `alto` | `baixo` |
| `biometryMinQuality` | `0.84` | `0.55` |
| `biometryBlurThreshold` | `500` | `200` |
| `biometryFramingCheck` | `true` | `false` |
| `biometryFramingMinPercent` | `0.30` | `0.15` |
| `biometryLightingMin` | `40` | `30` |
| `biometryLightingMax` | `220` | `230` |
| `biometryMinLighting` | `false` | `false` (mantém) |

### 2. Proteger os parâmetros críticos no código (KioskMode.tsx)

Assim como já foi feito para `biometryFramingCheck`, aplicar a mesma lógica de "não sobrescrever se o valor do banco for mais restritivo que o default seguro" para:
- `biometryMinQuality`: só aceitar valor do banco se for **menor ou igual a 0.70** (evita regressão para 0.84)
- `biometryBlurThreshold`: só aceitar se for **menor ou igual a 300**

Isso cria uma "camada de proteção" que impede que configurações antigas ou mal calibradas quebrem o reconhecimento facial.

### 3. Atualizar BiometriaConfig.tsx

- Ajustar o preset `baixo` para refletir os novos valores recomendados (minQuality 0.55, blur 200)
- Adicionar indicação visual na tela de que o nível "Baixo" é o recomendado para tablets com câmeras comuns

---

## Arquivos Modificados

1. **Banco de dados** — atualizar `rep_config` com os valores otimizados via migration SQL
2. **`src/components/kiosk/KioskMode.tsx`** — proteção inteligente contra override de valores restritivos do banco
3. **`src/pages/config/BiometriaConfig.tsx`** — ajuste no preset "Baixo" e texto de recomendação para tablets
