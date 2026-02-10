

# Plano: Sistema de Biometria Facial Completo com IA Real

## Problemas Identificados

### 1. Aba "Biometrias" no cadastro esta vazia
A aba mostra apenas "Nenhuma biometria cadastrada" sem funcionalidade. Deveria exibir a foto cadastrada, status da biometria facial, e permitir ativar/desativar.

### 2. `facial_enabled` nao e automatico
O campo inicia como `true` por padrao no formulario, mas deveria ser habilitado automaticamente somente quando o funcionario tem foto cadastrada (`foto_base64`).

### 3. Servico de IA e 100% mock (aleatorio)
O `geminiService.ts` usa `Math.random()` para simular resultados. A comparacao facial retorna sucesso 85% das vezes por acaso, sem analise real da imagem. Isso precisa ser substituido por IA real usando Lovable AI com o modelo `google/gemini-3-flash-preview`.

### 4. Quiosque usa dados do LocalStorage
O `KioskMode.tsx` busca funcionarios via `getEmployeeByMatricula` que le do LocalStorage. Precisa migrar para buscar do banco de dados (Lovable Cloud).

### 5. Foto armazenada como base64 no banco
As fotos (cadastro e captura) estao salvas como base64 diretamente nas tabelas. Para o fluxo de comparacao facial via IA, o base64 sera enviado diretamente ao modelo de visao -- o que e adequado para este caso de uso.

## Solucao Proposta

### Fase 1 -- Aba Biometrias Funcional

Transformar a aba "Biometrias" do formulario de funcionarios para exibir:
- Preview da foto cadastrada (a mesma do campo `foto_base64`)
- Status: "Biometria Ativa" ou "Sem foto cadastrada"
- Switch para ativar/desativar manualmente
- Logica automatica: ao salvar, se `foto_base64` existe, `facial_enabled = true`

### Fase 2 -- Edge Function de Comparacao Facial com IA Real

Criar uma edge function `facial-compare` que:
- Recebe duas imagens base64 (capturada + cadastrada)
- Envia ao Lovable AI Gateway usando `google/gemini-3-flash-preview`
- Prompt especializado pede ao modelo para comparar as duas faces
- Retorna score de confianca, liveness check, e decisao match/no-match
- Trata erros 429 (rate limit) e 402 (creditos)

### Fase 3 -- Atualizar o geminiService para usar IA real

Substituir as funcoes mock por chamadas reais a edge function:
- `compareFaces()` -> chama `facial-compare` edge function
- `analyzeFacialImage()` -> chama a mesma edge function (modo analise)
- Manter `captureFrame()`, `requestCameraPermission()` e `checkCameraAvailability()` como estao (funcoes de camera do navegador)

### Fase 4 -- Quiosque conectado ao banco real

Atualizar o `KioskMode.tsx` para:
- Buscar funcionario por matricula no banco de dados (Supabase) em vez do LocalStorage
- Buscar batidas do dia do banco
- Salvar batida no banco
- Manter fallback offline via offlineStorage

## Detalhamento Tecnico

### Edge Function: `facial-compare`

```text
POST /functions/v1/facial-compare
Body: {
  captured_image: "data:image/jpeg;base64,...",
  registered_image: "data:image/jpeg;base64,...",  // opcional
  mode: "compare" | "analyze"
}

Response: {
  success: boolean,
  confidence: number,
  message: string,
  liveness_check: boolean,
  face_detected: boolean,
  match_score: number | null
}
```

O prompt para o modelo sera:
- Enviar as duas imagens como conteudo multimodal
- Pedir analise especifica: mesma pessoa? prova de vida? qualidade da foto?
- Solicitar resposta estruturada via tool calling

### Fluxo Completo no Quiosque

```text
Funcionario digita matricula
        |
        v
Busca no banco (Supabase) -> funcionario encontrado?
        |                          |
       NAO -> Erro                SIM
                                   |
                                   v
                          Tem foto cadastrada?
                          |                |
                         NAO              SIM
                          |                |
                          v                v
                    Captura foto     Captura foto
                    + analise        + comparacao IA
                    basica           (edge function)
                          |                |
                          v                v
                    Registra           Match > 75%?
                    (sem match)        |         |
                                      SIM      NAO
                                       |        |
                                       v        v
                                  Registra   Erro:
                                  ponto      "Identidade
                                             nao confirmada"
```

### Alteracoes em Arquivos

| Arquivo | Acao |
|---------|------|
| `supabase/functions/facial-compare/index.ts` | **Criar** - Edge function com Lovable AI |
| `src/services/geminiService.ts` | **Reescrever** - Chamar edge function real |
| `src/pages/cadastros/FuncionarioForm.tsx` | **Editar** - Aba Biometrias funcional + auto-enable |
| `src/components/kiosk/KioskMode.tsx` | **Editar** - Buscar do Supabase + tratar erros IA |
| `supabase/config.toml` | **Editar** - Registrar nova edge function |

### Modelo de IA Utilizado

`google/gemini-3-flash-preview` -- escolhido por:
- Suporte nativo a imagens (multimodal)
- Velocidade adequada para uso em tempo real no quiosque
- Capacidade de raciocinio visual para comparacao facial
- Custo otimizado vs gemini-2.5-pro

