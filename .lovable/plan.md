

# Plano de Implementacao: Prompt Mestre - Ponto Inteligente Pro

## Visao Geral

Este plano detalha as implementacoes necessarias para alinhar o projeto ao **Prompt Mestre Estrutural** do sistema REP-P, organizadas em fases logicas de execucao.

---

## Estado Atual vs. Requisitos do Prompt Mestre

| Componente | Prompt Mestre | Status Atual | Acao |
|------------|--------------|--------------|------|
| HashRouter | Obrigatorio | Ja implementado | OK |
| Sidebar 256px | Obrigatorio | Ja implementado | OK |
| Header 56px | Obrigatorio | Ja implementado | OK |
| Background slate-50 | Obrigatorio | Ja implementado | OK |
| Primary #0091ea | Obrigatorio | Ja implementado | OK |
| Tipografia 10-12px forms | Obrigatorio | Nao aplicado | AJUSTAR |
| LocalStorage | Metadados | Ja implementado | OK |
| IndexedDB | Batidas offline | Ja implementado | OK |
| Dashboard KPIs 4 colunas | Obrigatorio | Ja implementado | OK |
| Card Auditoria IA blue-900 | Obrigatorio | Ja implementado | OK |
| Kiosk 128px clock | Obrigatorio | Ja implementado | OK |
| Scan-line animation | Obrigatorio | Ja implementado | OK |
| Pendentes sync badge | Obrigatorio | Nao implementado | CRIAR |
| Escala Mensal grid | Obrigatorio | Ja implementado | AJUSTAR |
| Cartao Ponto 12+ colunas | Obrigatorio | Ja implementado | OK |
| Motor Calculo CLT | Obrigatorio | Ja implementado | EXPANDIR |
| Gemini Biometria | Obrigatorio | Mock | INTEGRAR |
| Gemini Auditoria | Obrigatorio | Mock | INTEGRAR |
| DSR (Descanso Semanal Remunerado) | Obrigatorio | Nao implementado | CRIAR |
| Assinatura Digital Espelho | Obrigatorio | Nao implementado | CRIAR |

---

## Fase 1: Ajustes de Tipografia Enterprise High-Density

### 1.1 Criar Classes CSS para Labels de Formulario

**Arquivo:** `src/index.css`

Adicionar classes utilitarias seguindo o Design System Enterprise:

```css
@layer components {
  /* Enterprise Form Labels */
  .form-label-sm {
    @apply text-[10px] font-bold uppercase text-slate-500 tracking-wide;
  }
  
  .form-label-md {
    @apply text-[11px] font-bold uppercase text-slate-500 tracking-wide;
  }
  
  /* High-density table cells */
  .table-cell-dense {
    @apply text-[11px] py-1 px-1.5;
  }
}
```

### 1.2 Atualizar Componentes de Formulario

**Arquivos a modificar:**
- `src/pages/cadastros/FuncionarioForm.tsx`
- `src/pages/cadastros/HorarioForm.tsx`
- `src/pages/cadastros/EmpresaForm.tsx`

**Mudanca:** Aplicar classe `form-label-sm` nos labels e reduzir espacamentos.

---

## Fase 2: Kiosk - Badge de Batidas Pendentes

### 2.1 Integrar getSyncStatus no KioskMode

**Arquivo:** `src/components/kiosk/KioskMode.tsx`

**Mudancas:**
1. Importar `getSyncStatus` de `offlineStorage`
2. Adicionar state `pendingSyncs` com polling de 5 segundos
3. Exibir badge no header quando `pendingSyncs > 0`

```tsx
// Header do Kiosk - adicionar badge
<div className="absolute top-8 right-8 flex items-center gap-3">
  {pendingSyncs > 0 && (
    <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-warning/20 text-warning">
      <CloudOff className="w-4 h-4" />
      <span className="text-sm font-medium">{pendingSyncs} pendente(s)</span>
    </div>
  )}
  <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-success/20 text-success">
    {navigator.onLine ? <Wifi className="w-4 h-4" /> : <WifiOff className="w-4 h-4" />}
    <span className="text-sm">{navigator.onLine ? 'Online' : 'Offline'}</span>
  </div>
</div>
```

---

## Fase 3: Motor de Calculo - DSR e Jornada CLT

### 3.1 Expandir calculationEngine.ts

**Arquivo:** `src/services/calculationEngine.ts`

**Novas funcoes a implementar:**

```typescript
/**
 * Calcula DSR (Descanso Semanal Remunerado)
 * Portaria 671 - Perda de DSR quando ha faltas na semana
 */
export const calculateDSR = (
  weekRows: CalculatedRow[], 
  valorDiario: number
): { valor: number; perdido: boolean; motivo?: string }

/**
 * Calcula jornada 44h semanais
 * Distribui automaticamente em 5 ou 6 dias
 */
export const calculate44hWeek = (
  diasTrabalho: number,
  horasDiarias: number
): { 
  horasDiarias: string; 
  minutosSemanais: number;
  distribuicao: number[];
}

/**
 * Detecta banco de horas (compensacao)
 */
export const calculateBancoHoras = (
  rows: CalculatedRow[],
  saldo_anterior: number
): { 
  saldo: number; 
  creditos: number; 
  debitos: number 
}
```

### 3.2 Atualizar Tipos

**Arquivo:** `src/types/index.ts`

Adicionar interfaces para novos calculos:

```typescript
export interface DSRResult {
  valor: number;
  perdido: boolean;
  motivo?: string;
}

export interface WeekSummary {
  semana: number;
  normais: string;
  extras: string;
  faltas: string;
  dsr: DSRResult;
}

export interface MonthSummary extends ReturnType<typeof calculateSummary> {
  dsr_total: number;
  banco_horas_saldo: number;
}
```

---

## Fase 4: Escala Mensal - Uncapped Grid Improvements

### 4.1 Adicionar Ciclo de Turnos

**Arquivo:** `src/pages/movimentacoes/EscalaMensal.tsx`

**Melhorias:**
1. Implementar click para ciclar automaticamente entre tipos de dia (DIA -> FGD -> ALM -> DIA)
2. Adicionar teclas de atalho (1-9 para tipos de dia)
3. Melhorar feedback visual com tooltips

```tsx
// Ciclo de turnos
const handleCycleTurn = (empId: string, dayIndex: number) => {
  const currentTipoId = dias[dayIndex];
  const currentIndex = tiposDia.findIndex(t => t.id === currentTipoId);
  const nextIndex = (currentIndex + 1) % tiposDia.length;
  handleDayChange(empId, dayIndex, tiposDia[nextIndex].id);
};
```

### 4.2 Sincronizacao Automatica com Cartao Ponto

Garantir que ao salvar a escala mensal, o `CartaoPonto.tsx` use os dados atualizados dinamicamente.

---

## Fase 5: Assinatura Digital do Espelho de Ponto

### 5.1 Criar Componente de Assinatura

**Novo arquivo:** `src/components/ponto/AssinaturaDigital.tsx`

```tsx
interface AssinaturaDigitalProps {
  employeeId: string;
  mes: number;
  ano: number;
  onSign: (hash: string) => void;
}

export function AssinaturaDigital({ employeeId, mes, ano, onSign }: AssinaturaDigitalProps) {
  // 1. Canvas para captura de assinatura manuscrita
  // 2. Botao de confirmacao com senha
  // 3. Geracao de hash SHA-256 do espelho + assinatura
  // 4. Armazenamento no LocalStorage/IndexedDB
}
```

### 5.2 Integrar ao CartaoPonto

**Arquivo:** `src/pages/CartaoPonto.tsx`

Adicionar:
- Botao "Assinar Espelho" no footer
- Modal com componente `AssinaturaDigital`
- Indicador visual de espelho assinado

---

## Fase 6: Integracao Google Gemini (Preparacao)

### 6.1 Estrutura para API Real

**Arquivo:** `src/services/geminiService.ts`

**Preparar funcoes para integracao real:**

```typescript
// Flag de modo (mock vs real)
const USE_MOCK = true; // Mudar para false quando API Key disponivel

// Configuracao Gemini
const GEMINI_CONFIG = {
  model: 'gemini-3-flash-preview',
  endpoint: 'https://ai.gateway.lovable.dev/v1/chat/completions'
};

/**
 * Validacao Biometrica Real com Gemini
 */
export const compareFacesReal = async (
  capturedImage: string,
  registeredImage: string
): Promise<FacialValidationResult> => {
  // Prompt estruturado para Gemini
  const prompt = `
    Analise as duas imagens faciais e determine:
    1. Se ha rosto detectado em ambas
    2. Se sao a mesma pessoa (match score 0-1)
    3. Prova de vida (nao e foto de foto)
    Retorne JSON: { match: boolean, score: number, liveness: boolean, reason: string }
  `;
  
  // Chamada via Edge Function (quando Cloud habilitado)
  // ...
};

/**
 * Parecer de Auditoria Real com Gemini
 */
export const generateAuditNarrativeReal = async (
  employeeName: string,
  punchesJson: string,
  anomalies: string[]
): Promise<string> => {
  const prompt = `
    Voce e um auditor trabalhista especializado na CLT brasileira.
    Analise o JSON de batidas abaixo e gere um parecer executivo identificando:
    1. Riscos de processos trabalhistas
    2. Irregularidades de jornada (Art. 58-65 CLT)
    3. Recomendacoes de correcao
    
    Funcionario: ${employeeName}
    Dados: ${punchesJson}
    Anomalias detectadas: ${anomalies.join(', ')}
    
    Formato: Parecer em 3 paragrafos, linguagem formal.
  `;
  
  // Chamada via Edge Function
  // ...
};
```

### 6.2 Criar Edge Function (quando Cloud habilitado)

**Arquivo:** `supabase/functions/gemini-audit/index.ts`

Estrutura preparada para quando Lovable Cloud for habilitado.

---

## Fase 7: Conformidade Portaria 671

### 7.1 Imutabilidade de Registros

**Arquivo:** `src/services/databaseService.ts`

Adicionar:
- Funcao `lockPunch(id)` que marca registro como imutavel
- Validacao no `updateEmployee` para nao alterar dados de periodos fechados
- Audit log automatico em todas as alteracoes

```typescript
export const lockPunch = (id: string): boolean => {
  const punches = getPunches();
  const punch = punches.find(p => p.id === id);
  if (!punch) return false;
  
  punch.locked = true;
  punch.locked_at = new Date().toISOString();
  setStorage(STORAGE_KEYS.PUNCHES, punches);
  
  createAuditLog({
    action: 'LOCK_PUNCH',
    entity_type: 'punch',
    entity_id: id,
    details: { reason: 'Periodo fechado' }
  });
  
  return true;
};
```

### 7.2 Exportacao AFDT/ACJEF

**Novo arquivo:** `src/services/exportService.ts`

```typescript
/**
 * Gera arquivo AFDT conforme Portaria 1510
 * Arquivo de Dados Tratados
 */
export const generateAFDT = (
  employeeId: string,
  startDate: string,
  endDate: string
): string => {
  // Formato especifico MTE
  // ...
};

/**
 * Gera arquivo ACJEF conforme Portaria 1510
 * Arquivo de Controle de Jornada para Efeitos Fiscais
 */
export const generateACJEF = (
  companyId: string,
  month: number,
  year: number
): string => {
  // Formato especifico MTE
  // ...
};
```

---

## Resumo de Arquivos

### Arquivos a Criar

| Arquivo | Descricao |
|---------|-----------|
| `src/components/ponto/AssinaturaDigital.tsx` | Componente de assinatura do espelho |
| `src/services/exportService.ts` | Exportacao AFDT/ACJEF |

### Arquivos a Modificar

| Arquivo | Mudancas |
|---------|----------|
| `src/index.css` | Classes form-label-sm, table-cell-dense |
| `src/components/kiosk/KioskMode.tsx` | Badge de pendentes, status online/offline |
| `src/services/calculationEngine.ts` | DSR, 44h semanais, banco de horas |
| `src/types/index.ts` | DSRResult, WeekSummary, MonthSummary |
| `src/pages/movimentacoes/EscalaMensal.tsx` | Ciclo de turnos, atalhos |
| `src/pages/CartaoPonto.tsx` | Botao assinar, modal assinatura |
| `src/services/geminiService.ts` | Preparar integracao real |
| `src/services/databaseService.ts` | lockPunch, audit log |

---

## Diagrama de Arquitetura Final

```text
+-----------------------------------------------------------+
|                    PONTO INTELIGENTE PRO                  |
+-----------------------------------------------------------+
|                                                           |
|  [React 19 + TypeScript + Tailwind CSS + HashRouter]      |
|                                                           |
|  +---------------+  +----------------+  +---------------+ |
|  |   Dashboard   |  |    Kiosk       |  | Cartao Ponto  | |
|  | - 4 KPIs      |  | - 128px Clock  |  | - 12+ colunas | |
|  | - IA Card     |  | - Scan-line    |  | - DSR calc    | |
|  | - Alertas     |  | - Pendentes    |  | - Assinatura  | |
|  +---------------+  +----------------+  +---------------+ |
|                                                           |
|  +---------------+  +----------------+  +---------------+ |
|  | Escala Mensal |  |  Cadastros     |  |  Relatorios   | |
|  | - Grid 31 dias|  | - Empresas     |  | - AFDT/ACJEF  | |
|  | - Tipos Dia   |  | - Funcionarios |  | - Auditoria   | |
|  | - Ciclo turnos|  | - Horarios     |  | - Exportacao  | |
|  +---------------+  +----------------+  +---------------+ |
|                                                           |
+-----------------------------------------------------------+
|                      SERVICOS                             |
|  +---------------+  +----------------+  +---------------+ |
|  | Calculation   |  |  Gemini AI     |  | Offline       | |
|  | Engine        |  |  (Mock/Real)   |  | Storage       | |
|  | - CLT rules   |  | - Biometria    |  | - IndexedDB   | |
|  | - DSR/Extras  |  | - Auditoria    |  | - Sync queue  | |
|  +---------------+  +----------------+  +---------------+ |
|                                                           |
|  +---------------+  +----------------+                    |
|  | Database      |  |  Export        |                    |
|  | Service       |  |  Service       |                    |
|  | - LocalStorage|  | - AFDT/ACJEF   |                    |
|  | - CRUD        |  | - PDF/Excel    |                    |
|  +---------------+  +----------------+                    |
+-----------------------------------------------------------+
```

---

## Ordem de Execucao Recomendada

1. **Fase 1** - Tipografia Enterprise (5 min)
2. **Fase 2** - Kiosk Badge Pendentes (10 min)
3. **Fase 3** - Motor Calculo DSR (20 min)
4. **Fase 4** - Escala Mensal Improvements (15 min)
5. **Fase 5** - Assinatura Digital (25 min)
6. **Fase 6** - Preparacao Gemini (15 min)
7. **Fase 7** - Conformidade 671 (20 min)

**Tempo Total Estimado:** ~2 horas

---

## Dependencias Externas

| Recurso | Status | Acao Necessaria |
|---------|--------|-----------------|
| Lovable Cloud | Nao conectado | Habilitar para Edge Functions |
| Google Gemini API | Mock | Aguardar Cloud para integracao real |
| Supabase | Nao conectado | Opcional - para persistencia central |

