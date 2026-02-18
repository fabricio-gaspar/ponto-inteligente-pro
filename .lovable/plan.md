
# Plano: Reconfiguração da Biometria Facial + Toggle de IA + Reconhecimento sem IA

## O que será feito

### 1 — Redesign da tela de Biometria Facial (inspirado na imagem de referência)

A interface atual é muito técnica, com sliders e jargões de programação. O novo design seguirá o modelo da imagem: linguagem simples, checkboxes/switches claros, e campos de configuração objetivos.

**Novo layout em `src/pages/config/BiometriaConfig.tsx`:**

**Seção "Manutenção de Biometrias"**
- Switch: `Salvar foto na captura do quiosque (se vazia)`
- Switch: `Realizar prova de vida durante o cadastramento`
  - Campo numérico: Nível Mínimo de Confiança de Prova de Vida (0–100)
- Switch: `Realizar prova de vida durante o reconhecimento`
  - Campo numérico: Nível Mínimo de Confiança de Prova de Vida (0–100)
- Campo numérico: `Nível Mínimo de Confiança no Reconhecimento` (0–100)
- Aviso informativo: "Quanto mais alto o nível mínimo, maior a confiança..."

**Seção "Padrão para o Reconhecimento Facial"** (nova — reconhecimento sem IA)
- Campos de texto para características físicas usadas como filtros de pré-seleção:
  - Sexo (masculino/feminino/não filtrar)
  - Faixa etária estimada (não filtrar / 18-30 / 30-50 / 50+)
  - Cor de cabelo predominante (não filtrar / preto / castanho / loiro / grisalho / ruivo)
  - Uso de óculos (não filtrar / sim / não)
- Esses filtros são usados pelo algoritmo local para pré-selecionar candidatos antes da comparação pixel-a-pixel

**Seção "Inteligência Artificial (Lovable AI)"**
- Toggle: `Ativar Lovable AI (Gemini) para verificação facial`
- Quando desativado: exibir informação sobre como o sistema opera em modo local puro (comparação por histograma, zonas e bordas)
- Quando ativado: mostrar threshold de confiança da IA (slider 50–95%)

**Seção "Performance"** (mantida, simplificada)
- Resolução de captura
- Botão Normalizar Fotos

---

### 2 — Persistência do toggle de IA na `rep_config`

O estado do toggle `geminiEnabled` (true/false) será salvo em `companies.rep_config.geminiEnabled`.

Quando `false`:
- A função `runFacialComparison` no `KioskMode.tsx` pula completamente o Estágio 2 (chamada à `compareFacesWithAI`) e usa apenas o algoritmo local com o threshold configurado.

---

### 3 — Reconhecimento local com atributos físicos (sem IA)

Adicionar ao `rep_config` os novos campos de configuração de atributos físicos:
```
facialFilterSexo: 'M' | 'F' | null
facialFilterHairColor: 'preto' | 'castanho' | 'loiro' | 'grisalho' | 'ruivo' | null
facialFilterGlasses: true | false | null
```

Esses atributos serão armazenados no perfil do funcionário (`employees`) para permitir a pré-filtragem antes da comparação biométrica. Para que isso funcione, será adicionado na tela do funcionário um campo de "Características Biométricas Auxiliares" (expansível/opcional).

Na função `runFacialComparison`, antes de comparar todos os funcionários, o sistema filtrará a lista por esses atributos físicos configurados — reduzindo o pool de comparação e aumentando a precisão sem IA.

---

### 4 — Toggle de IA na tela de Integrações

Na página `src/pages/config/Integracoes.tsx`, o switch de "Lovable AI (Gemini)" passará a ser **funcional**: ao desativar, salva `geminiEnabled: false` na `rep_config` da empresa, e ao ativar, salva `true`.

Isso sincroniza com a configuração de Biometria (ambos leem/escrevem o mesmo campo).

---

## Arquivos a modificar

| Arquivo | O que muda |
|---|---|
| `src/pages/config/BiometriaConfig.tsx` | Redesign completo do layout (inspirado na imagem), toggle de IA, campos de atributos físicos, seção de inteligência artificial |
| `src/pages/config/Integracoes.tsx` | Toggle Gemini funcional (persiste em `rep_config`) |
| `src/components/kiosk/KioskMode.tsx` | Lê `geminiEnabled` da config; pula estágio IA se desativado; lê filtros de atributos físicos |

---

## Comportamento quando IA está DESATIVADA

Quando `geminiEnabled = false`, o fluxo de identificação é:

```text
Captura do frame
       ↓
Análise de qualidade local (blur, iluminação, enquadramento)
       ↓
Pré-filtragem por atributos físicos (sexo, cabelo, óculos)
       ↓
Comparação local pixel-a-pixel (histograma 30%, zonas 25%, pHash 25%, bordas 15%, proporções 5%)
       ↓
Early Exit: score ≥ 0.85 e margem ≥ 0.10 → ACEITO
       ↓
Se score ≥ threshold (0.60) e margem ≥ 0.03 → ACEITO
       ↓
Caso contrário: Não identificado → tela de erro com fallback por matrícula
```

Sem nenhuma chamada externa — funciona offline e sem créditos de IA.

---

## Campos de atributos físicos nos funcionários

Para que o filtro por atributos funcione, os funcionários precisam ter esses atributos registrados. A tela `src/pages/cadastros/FuncionarioForm.tsx` será atualizada para incluir (de forma opcional, expansível) campos de:
- Sexo (já existe: `sexo`)
- Cor de cabelo (`cor_cabelo`) — novo campo em `employees` (adicionar via migration)
- Usa óculos (`usa_oculos`) — novo campo booleano

**Migration necessária:**
```sql
ALTER TABLE public.employees 
  ADD COLUMN IF NOT EXISTS cor_cabelo TEXT,
  ADD COLUMN IF NOT EXISTS usa_oculos BOOLEAN DEFAULT FALSE;
```

---

## Resumo visual da nova tela de Biometria

```text
┌─────────────────────────────────────────────────┐
│  Biometria Facial                      [Salvar]  │
├─────────────────────────────────────────────────┤
│  MANUTENÇÃO DE BIOMETRIAS                        │
│  ☑ Salvar foto na captura (se vazia)            │
│  ☐ Prova de vida no cadastramento               │
│      Confiança mínima: [  ]                     │
│  ☑ Prova de vida no reconhecimento              │
│      Confiança mínima: [30]                     │
│  Confiança mínima no reconhecimento: [60]        │
│  ℹ️  Quanto mais alto o nível, maior confiança... │
├─────────────────────────────────────────────────┤
│  PADRÃO PARA RECONHECIMENTO (sem IA)             │
│  Sexo:        [Não filtrar ▾]                    │
│  Cabelo:      [Não filtrar ▾]                    │
│  Usa óculos:  [Não filtrar ▾]                    │
├─────────────────────────────────────────────────┤
│  INTELIGÊNCIA ARTIFICIAL                         │
│  Ativar Lovable AI (Gemini)         [toggle ON]  │
│  Confiança mínima da IA: ────●──── 70%          │
│  ℹ️  Quando desativada: reconhecimento local puro │
├─────────────────────────────────────────────────┤
│  PERFORMANCE                                     │
│  Resolução: [480p ▾]                            │
│  [🔄 Normalizar Fotos para Biometria]            │
└─────────────────────────────────────────────────┘
```
