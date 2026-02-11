
# Quiosque: Identificacao Facial Direta + Historico Livre

## Resumo das Mudancas

Tres alteracoes no fluxo do Quiosque:

1. **Historico livre** - Mostrar todas as batidas do dia de todos os funcionarios, sem pedir matricula
2. **Identificacao por camera** - Ao clicar "Identificar", abrir a camera diretamente e buscar o funcionario comparando a foto capturada com todos os cadastrados
3. **Matricula como fallback** - Campo de matricula aparece apenas quando a identificacao facial falha

---

## 1. Historico do Dia sem matricula

**Antes:** O historico pede matricula para buscar batidas de um funcionario.

**Depois:** Ao abrir, busca automaticamente todas as batidas do dia (de todos os funcionarios) e exibe agrupadas por nome.

**Mudancas em `KioskHistory.tsx`:**
- Remover campo de matricula e busca individual
- Ao abrir, fazer query: `punches` do dia com join em `employees` para pegar o nome
- Exibir lista agrupada por funcionario, ex:
  - **Joao Silva**: 08:02 Entrada | 12:01 Inicio Intervalo | ...
  - **Maria Santos**: 07:55 Entrada | ...

---

## 2. Identificacao por camera (sem matricula)

**Antes:** Digita matricula -> busca funcionario -> abre camera -> compara com foto do funcionario.

**Depois:** Clica "Identificar" -> abre camera -> captura foto -> compara com TODOS os funcionarios com `facial_enabled = true` -> identifica e registra.

**Fluxo novo:**

```text
Tela inicial: Botao "Identificar" (sem campo de matricula)
  |
  v
Camera abre + countdown 3s
  |
  v
Captura foto -> compara com todos os funcionarios (facial_enabled)
  |
  +-- Match encontrado -> Registra ponto
  +-- Nenhum match -> Erro + mostra campo de matricula como fallback
```

**Mudancas em `KioskMode.tsx`:**
- Tela IDENTIFY: Remover campo de matricula. Botao "Identificar" abre camera direto
- Novo step ou logica no CAMERA: ao capturar, buscar todos os funcionarios com foto e comparar sequencialmente
- Nova funcao `identifyByFace(imageBase64)`: busca todos employees com `facial_enabled = true` e `foto_base64` nao nulo, compara com cada um, retorna o de maior score (acima do threshold)
- Na falha: mostrar tela de erro com campo de matricula para digitacao manual

**Mudancas em `KioskMode.tsx` - Tela de erro/fallback:**
- Ao falhar a identificacao facial, exibir campo de matricula + botao "Registrar por Matricula"
- O fallback usa o fluxo antigo: digita matricula -> busca funcionario -> registra sem foto

---

## 3. Matricula apenas como fallback

A matricula aparece somente em dois cenarios:
- Quando a comparacao facial nao encontra nenhum match
- Botao discreto "Digitar Matricula" na tela da camera

---

## Detalhes Tecnicos

### Arquivos modificados

**`src/components/kiosk/KioskHistory.tsx`:**
- Remover estados `matricula`, `employee`, `error`
- Nova query: buscar todas as batidas do dia com dados do funcionario
- Agrupar por `employee_id` e exibir lista completa
- Manter auto-close de 10s

**`src/components/kiosk/KioskMode.tsx`:**
- Tela IDENTIFY: substituir input de matricula por botao unico "Registrar Ponto" que abre camera
- `handleIdentify`: agora apenas abre a camera (sem buscar por matricula)
- `handleCapture`: apos capturar, chamar nova funcao `identifyByFace`
- Nova funcao `identifyByFace(imageBase64)`:
  - Busca todos employees com `facial_enabled = true` e `foto_base64` nao nulo
  - Compara com cada um usando `compareFaces`
  - Retorna o employee com maior score acima do threshold
- Na falha: setState para ERROR com flag para mostrar campo de matricula
- Nova tela de fallback na etapa ERROR: input de matricula + botao registrar

### Performance

- A comparacao local (Canvas-based) e rapida (~50ms por comparacao)
- Com 100 funcionarios, o tempo total seria ~5 segundos, aceitavel para o contexto
- Os funcionarios com `facial_enabled` e foto sao cacheados em memoria para evitar queries repetidas
