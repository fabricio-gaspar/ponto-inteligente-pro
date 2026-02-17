

## Nova Pagina de Configuracao de Biometria Facial

### Objetivo

Criar um submenu dedicado "Biometria Facial" dentro de Configuracoes, com controles avancados de qualidade da captura, niveis pre-definidos, deteccao de blur/iluminacao/enquadramento, e registro de scores para auditoria.

### Arquitetura

A configuracao sera salva no campo `rep_config` (JSONB) da tabela `companies`, junto com as demais configs do REP-P. Novos campos serao adicionados ao objeto de configuracao existente.

### Novos Parametros de Configuracao

| Parametro | Tipo | Default | Descricao |
|-----------|------|---------|-----------|
| `biometryQualityLevel` | string | `'medio'` | Nivel pre-definido: baixo, medio, alto, rigoroso |
| `biometryMinQuality` | number | `0.70` | Score minimo de qualidade (70%-99%) |
| `biometryBlurDetection` | boolean | `true` | Ativar deteccao de desfoque |
| `biometryBlurThreshold` | number | `500` | Variancia minima (< 500 = desfocado) |
| `biometryMinLighting` | boolean | `true` | Ativar validacao de iluminacao |
| `biometryLightingMin` | number | `40` | Luminosidade media minima (0-255) |
| `biometryLightingMax` | number | `220` | Luminosidade media maxima (0-255) |
| `biometryFramingCheck` | boolean | `true` | Verificar enquadramento do rosto |
| `biometryFramingMinPercent` | number | `0.30` | Percentual minimo de "padrao facial" detectado |
| `biometrySaveScores` | boolean | `true` | Salvar scores na batida para auditoria |

### Niveis Pre-definidos

Selecionar um nivel atualiza automaticamente os valores numericos:

```text
Baixo     -> minQuality: 60%, blurThreshold: 300, framing: 20%
Medio     -> minQuality: 70%, blurThreshold: 500, framing: 30%
Alto      -> minQuality: 80%, blurThreshold: 800, framing: 40%
Rigoroso  -> minQuality: 90%, blurThreshold: 1200, framing: 50%
```

### Alteracoes por Arquivo

**1. `src/pages/config/BiometriaConfig.tsx`** (NOVO)

Pagina administrativa com:
- Card "Nivel de Qualidade" com 4 botoes (Baixo/Medio/Alto/Rigoroso) + slider de ajuste fino (60-99%)
- Card "Deteccao de Desfoque (Blur)" com switch on/off e slider de sensibilidade
- Card "Iluminacao Minima" com switch on/off e range min/max
- Card "Enquadramento do Rosto" com switch on/off e slider de percentual minimo
- Card "Auditoria" com switch para salvar scores nas batidas
- Indicador visual do nivel atual com icone e cor

Carrega e salva no `rep_config` da empresa, mesmo padrao do `RepConfig.tsx`.

**2. `src/components/layout/AppSidebar.tsx`**

Adicionar submenu "Biometria Facial" no grupo Configuracoes (apontando para `/config/biometria`).

**3. `src/App.tsx`**

Adicionar rota `/config/biometria` com protecao Admin.

**4. `src/components/kiosk/KioskMode.tsx`**

Na funcao `handleCapture`, apos capturar o frame:
- Chamar `analyzeImageLocally()` do `localFacialCompare.ts`
- Verificar blur (variancia < threshold configurado)
- Verificar iluminacao (media fora do range configurado)
- Verificar enquadramento (propScore < minimo configurado)
- Se alguma validacao falhar, exibir mensagem especifica e nao prosseguir com a identificacao
- Se `biometrySaveScores` estiver ativo, incluir os scores no campo `foto_base64` metadata ou em log

Na funcao `loadFacialConfig`, carregar os novos parametros de biometria.

**5. `src/services/localFacialCompare.ts`**

Exportar funcao `analyzeImageQuality` que retorna:
```
{
  variance: number,      // para blur
  meanLighting: number,  // para iluminacao
  facialPattern: number, // para enquadramento
  overallQuality: number // score combinado 0-1
}
```

Esta funcao ja existe parcialmente como `analyzeImageLocally` -- sera expandida para expor os valores brutos.

### Fluxo no Quiosque

```text
Captura Frame
    |
    v
Analise de Qualidade (blur + luz + enquadramento)
    |
    +--> Qualidade INSUFICIENTE --> Mensagem especifica + Rejeitar
    |
    +--> Qualidade OK --> Prosseguir com identificacao facial
                              |
                              v
                         Salvar score de qualidade na batida (se auditoria ativa)
```

### Resumo

| Arquivo | Acao |
|---------|------|
| `src/pages/config/BiometriaConfig.tsx` | Criar pagina de configuracao |
| `src/components/layout/AppSidebar.tsx` | Adicionar item no menu |
| `src/App.tsx` | Adicionar rota |
| `src/components/kiosk/KioskMode.tsx` | Validar qualidade antes de identificar |
| `src/services/localFacialCompare.ts` | Exportar funcao de analise de qualidade |

