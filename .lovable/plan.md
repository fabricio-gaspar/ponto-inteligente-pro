

# Modo Somente Matricula — Desativar Biometria Facial no Quiosque

## Resumo

Adicionar um toggle no painel admin (Configuracao REP-P) para desativar completamente a biometria facial. Quando desativada, o quiosque exibe apenas um campo de matricula. Apos digitar a matricula, o sistema registra o ponto e exibe a foto do colaborador na tela de sucesso para confirmacao visual de que o horario foi computado no ID correto.

## Fluxo do Quiosque com Biometria Desativada

```text
Tela Inicial (relogio + campo de matricula)
       |
Funcionario digita a matricula
       |
Sistema busca funcionario no banco
       |
Registra batida automaticamente
       |
Tela de Sucesso com:
  - Foto do colaborador (cadastro)
  - Nome completo
  - Tipo de batida (Entrada/Saida/etc)
  - Horario registrado
  - Comprovante (NSR, Hash)
  - "Confirme: este e voce?"
       |
Retorno automatico apos X segundos
```

## Alteracoes Tecnicas

### 1. Novo campo `biometriaAtiva` na `rep_config` (companies)

Adicionar ao `rep_config` (JSON, sem migration):
- `biometriaAtiva: boolean` (default: `true`)

Quando `false`, o quiosque pula toda a logica de camera/facial e vai direto para modo matricula.

### 2. RepConfig.tsx — Toggle de Biometria Facial

Na secao "Modo Quiosque" do arquivo `src/pages/config/RepConfig.tsx`, adicionar um novo switch:

- **Label:** "Biometria Facial Ativa"
- **Descricao:** "Quando desativada, o quiosque funciona apenas por matricula. A foto do colaborador aparece apos o registro para confirmacao visual."
- Posicionar logo apos o campo "PIN de Saida do Quiosque"

### 3. KioskMode.tsx — Modo Somente Matricula

**Carregar config:** Na funcao `loadFacialConfig()`, ler `cfg.biometriaAtiva` (default `true`).

**Tela IDENTIFY (step inicial):**
- Se `biometriaAtiva === false`:
  - Esconder botao "Identificar" (camera)
  - Mostrar diretamente o campo de matricula com teclado numerico grande
  - Icone muda de `Fingerprint` para `Keyboard`
  - Texto muda para "Digite sua matricula"

**Tela SUCCESS apos registro por matricula:**
- Exibir a foto do cadastro (`employee.foto_base64`) em destaque grande
- Adicionar texto "Confirme: este ponto foi registrado para voce"
- Manter todos os dados do comprovante (NSR, hash, horario, CPF)
- Manter o retorno automatico

**Funcao `handleFallbackByMatricula`:**
- Quando biometria desativada, esta funcao se torna o fluxo principal (nao mais "fallback")

### 4. BiometriaConfig.tsx — Aviso informativo

Na pagina de Biometria, quando `biometriaAtiva === false`, exibir um banner informativo:
- "Biometria facial desativada. O quiosque esta operando apenas por matricula. Ative na pagina de Configuracao REP-P."

## Arquivos a modificar

| Arquivo | Alteracao |
|---|---|
| `src/pages/config/RepConfig.tsx` | Adicionar switch `biometriaAtiva` na secao Modo Quiosque |
| `src/components/kiosk/KioskMode.tsx` | Ler `biometriaAtiva` da config; quando `false`, exibir tela de matricula direta com foto de confirmacao no sucesso |
| `src/pages/config/BiometriaConfig.tsx` | Banner informativo quando biometria desativada |

## O que NAO muda

- Estrutura de tabelas (campo salvo no JSON `rep_config` existente)
- Logica de biometria facial (permanece intacta quando ativada)
- Fluxo de registro de batidas (mesmo `createPunchRecord`)
- Seguranca e RLS

