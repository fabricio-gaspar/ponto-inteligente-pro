

## Analise: PRD vs. Estado Atual do Projeto

### Resumo Executivo

O projeto **Ponto Inteligente Pro** já possui uma base sólida implementada, alinhada em grande parte com o PRD. Abaixo está uma análise detalhada de cada requisito, identificando o que **ja existe**, o que **precisa de ajustes** e o que **falta implementar**.

---

## 1. Arquitetura de Software

| Requisito PRD | Status | Detalhes |
|---------------|--------|----------|
| React + TypeScript | OK | Projeto usa React 18.3.1 + TypeScript |
| HashRouter | FALTA | Atualmente usa **BrowserRouter** (`react-router-dom`). PRD exige HashRouter para compatibilidade com Electron |
| Tailwind CSS | OK | Design System Enterprise Slate/Blue implementado |
| Google Gemini | PARCIAL | Mock implementado em `geminiService.ts`, aguardando integração real |
| LocalStorage | OK | Implementado em `databaseService.ts` |
| IndexedDB | OK | Implementado em `offlineStorage.ts` para batidas offline |

---

## 2. Design System & UX

| Requisito PRD | Status | Implementacao |
|---------------|--------|---------------|
| Background slate-50 | OK | `--background: 210 20% 98%` em index.css |
| Primaria #0091ea | OK | `--primary: 199 98% 46%` (equivalente HSL) |
| Sidebar 256px fixa | OK | `AppSidebar.tsx` com 256px no desktop |
| Header 56px | AJUSTAR | Header atual tem 64px (`h-16`), PRD pede 56px |
| Bordas rounded-sm/xl | OK | Sistema de bordas configurado |
| FontAwesome | FALTA | Projeto usa Lucide Icons, PRD menciona FontAwesome |
| Labels 11px Bold | AJUSTAR | Menus usam tamanho padrao, PRD pede 11px bold |

---

## 3. Modulos e Vistas

### A. Dashboard Operacional

| Componente | Status | Observacoes |
|------------|--------|-------------|
| Top Bar com titulo 24px Black | AJUSTAR | Titulo existe mas nao em 24px Black uppercase |
| Botao "Gerar Parecer IA" | FALTA | Dashboard atual tem botao "Quiosque" |
| Grid 4 indicadores (36px) | PARCIAL | Existe grid de 3 stats, PRD pede 4 colunas |
| Bloco Auditoria IA (blue-900) | FALTA | Componente de parecer IA nao existe |
| Grid 2 colunas (grafico + alertas) | FALTA | Dashboard atual mostra cards de navegacao |

### B. Terminal Kiosk

| Componente | Status | Observacoes |
|------------|--------|-------------|
| Modo Imersivo (slate-950) | OK | `kiosk-mode` implementado |
| Scanner Facial | OK | Camera com overlay oval implementada |
| Animacao "scanning" | AJUSTAR | Existe `face-pulse`, PRD pede linha ciana subindo/descendo |
| Relogio Gigante 128px | AJUSTAR | Atual e 7xl (~72px), PRD pede 128px |
| Status de conexao com pendentes | PARCIAL | Status online existe, falta contador de pendentes |

### C. Gestao Escala Mensal

| Componente | Status | Observacoes |
|------------|--------|-------------|
| Tabela alta densidade | OK | `GridEscalaMensal.tsx` implementado |
| Sticky columns | FALTA | Coluna de funcionario nao e sticky |
| Celulas interativas (cores) | OK | Sistema de TipoDia com cores funciona |
| Botao Salvar com sincronizacao | OK | Funcionalidade implementada |

### D. Cartao Ponto & Calculos

| Componente | Status | Observacoes |
|------------|--------|-------------|
| Tabela com 12+ colunas | OK | `CartaoPonto.tsx` implementado |
| Logica de cores (Dom/Feriados) | OK | Classes CSS `sunday`, `saturday`, `holiday` |
| Motor calculationEngine | OK | `calculateRow`, `toMins`, `toHHMM` implementados |
| Jornada 8h/44h semanais | OK | Configuravel por horario |

---

## 4. Servicos Inteligentes

| Servico | Status | Arquivo | Observacoes |
|---------|--------|---------|-------------|
| GeminiService | MOCK | `geminiService.ts` | Validacao 1:1 mocada, prompt auditoria existe |
| CalculationEngine | OK | `calculationEngine.ts` | Conversor HH:mm, tolerancias, extras |
| OfflineStorage | OK | `offlineStorage.ts` | IndexedDB com hash SHA-256 |

---

## 5. Fluxo de Dados

| Etapa | Status | Observacoes |
|-------|--------|-------------|
| Cadastro (Empresa/Funcionario/Horario) | OK | CRUD completo |
| Registro (Kiosk Bio/Web GPS) | OK | Kiosk funcional, Web precisa tela dedicada |
| Auditoria (TimeCardView) | OK | `CartaoPonto.tsx` |
| Calculo (batidas vs escala) | OK | Motor de calculo integrado |
| Parecer IA (fechamento folha) | FALTA | `generateAuditNarrative` existe mas nao tem UI |

---

## Plano de Implementacao (Gaps Identificados)

### Fase 1: Ajustes de Arquitetura

**1.1 Trocar BrowserRouter por HashRouter**
- Arquivo: `src/App.tsx`
- Acao: Substituir `BrowserRouter` por `HashRouter`
- Motivo: Compatibilidade com Electron e hospedagem estatica

**1.2 Ajustar Header para 56px**
- Arquivo: `src/components/layout/AppHeader.tsx`
- Acao: Mudar `h-16` (64px) para `h-14` (56px)

### Fase 2: Dashboard Operacional

**2.1 Redesenhar Dashboard**
- Arquivo: `src/pages/Dashboard.tsx`
- Componentes a criar:
  - `DashboardIndicators.tsx` - Grid 4 colunas com valores 36px
  - `AuditoriaIACard.tsx` - Card blue-900 com parecer IA
  - `AlertasCriticos.tsx` - Lista de atrasos/faltas
  - `TendenciaBatidas.tsx` - Area reservada para grafico

**2.2 Integrar Botao "Gerar Parecer IA"**
- Conectar `generateAuditNarrative` do geminiService
- Modal para exibir resultado da analise

### Fase 3: Melhorias no Kiosk

**3.1 Aumentar Relogio para 128px**
- Arquivo: `src/components/kiosk/KioskMode.tsx`
- Acao: Mudar `text-7xl` para classe customizada `text-[128px]`

**3.2 Adicionar Animacao Scan Line**
- Arquivo: `src/index.css`
- Ja existe keyframe `scan-line`, aplicar no overlay facial

**3.3 Mostrar Contador de Batidas Pendentes**
- Integrar `getSyncStatus()` do offlineStorage
- Exibir badge com numero de pendentes

### Fase 4: Escala Mensal

**4.1 Sticky Columns**
- Arquivo: `src/pages/movimentacoes/EscalaMensal.tsx`
- Acao: Aplicar `sticky left-0` na coluna de funcionario

### Fase 5: Integracao IA Real

**5.1 Conectar Google Gemini**
- Arquivo: `src/services/geminiService.ts`
- Acao: Substituir mocks por chamadas reais a API Gemini
- Dependencia: Configurar API Key no ambiente

---

## Arquivos a Criar

| Arquivo | Descricao |
|---------|-----------|
| `src/components/dashboard/DashboardIndicators.tsx` | Grid de 4 KPIs |
| `src/components/dashboard/AuditoriaIACard.tsx` | Card de parecer IA |
| `src/components/dashboard/AlertasCriticos.tsx` | Lista de alertas |
| `src/components/dashboard/TendenciaBatidas.tsx` | Grafico de tendencia |
| `src/components/dashboard/index.ts` | Barrel export |

## Arquivos a Modificar

| Arquivo | Mudancas |
|---------|----------|
| `src/App.tsx` | HashRouter |
| `src/components/layout/AppHeader.tsx` | h-14 (56px) |
| `src/pages/Dashboard.tsx` | Novo layout completo |
| `src/components/kiosk/KioskMode.tsx` | Relogio 128px, scan-line, pendentes |
| `src/pages/movimentacoes/EscalaMensal.tsx` | Sticky columns |

---

## Resumo Visual da Arquitetura Atual vs PRD

```text
PRD                                 ATUAL
========================           ========================
[HashRouter]                       [BrowserRouter] <- AJUSTAR
[Sidebar 256px + Header 56px]      [Sidebar 256px + Header 64px] <- OK/AJUSTAR
[Dashboard c/ IA + Graficos]       [Dashboard simples] <- EXPANDIR
[Kiosk 128px + scan-line]          [Kiosk 72px + pulse] <- AJUSTAR
[Escala Mensal sticky]             [Escala Mensal] <- OK/AJUSTAR
[Gemini Real]                      [Gemini Mock] <- INTEGRAR
[LocalStorage + IndexedDB]         [LocalStorage + IndexedDB] <- OK
```

---

## Proximos Passos Recomendados

1. **Imediato**: Trocar para HashRouter e ajustar altura do Header
2. **Curto Prazo**: Redesenhar Dashboard com componentes de IA
3. **Medio Prazo**: Ajustes visuais no Kiosk
4. **Longo Prazo**: Integrar Gemini real quando API key disponivel

