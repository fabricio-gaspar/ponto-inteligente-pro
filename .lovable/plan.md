
# Kiosk 100% Offline - Plano de Implementacao

## Problemas Identificados

### 1. `fetchFacialEmployees()` nao funciona offline
A funcao busca funcionarios SOMENTE do Supabase. Quando o cache em memoria expira (60s), se estiver offline, retorna array vazio e a biometria falha completamente.

### 2. `fetchTodayPunches()` nao funciona offline
Busca batidas do dia SOMENTE do Supabase. Offline, retorna array vazio, fazendo o sistema calcular o tipo errado da batida (sempre ENTRADA).

### 3. `KioskHistory` nao funciona offline
O historico do dia busca SOMENTE do Supabase. Offline, mostra "Nenhum registro hoje" mesmo com batidas registradas localmente.

### 4. Service Worker nao cacheia assets do Vite
O SW so cacheia arquivos que terminam em `.js`, `.css`, `.html`, mas o Vite gera nomes com hash (ex: `index-a3f2b1.js`). Alem disso, nao cacheia fontes, imagens ou o manifest.

### 5. Sem funcao para buscar funcionarios faciais do IndexedDB
O `offlineStorage.ts` nao tem funcao para listar todos os funcionarios com `facial_enabled` e `foto_base64` do cache local.

## Solucao

### Arquivo: `src/services/offlineStorage.ts`
Adicionar duas funcoes novas:

- **`getAllCachedEmployees()`**: Retorna todos os funcionarios do IndexedDB. Usada como fallback quando offline.
- **`getCachedFacialEmployees()`**: Filtra funcionarios com `facial_enabled=true`, `ativo=true` e `foto_base64` preenchido. Usada pela identificacao facial offline.

### Arquivo: `src/components/kiosk/KioskMode.tsx`
Modificar tres funcoes para funcionar offline:

**A. `fetchFacialEmployees()`**
- Tentar Supabase primeiro
- Se falhar (offline), buscar do IndexedDB via `getCachedFacialEmployees()`
- Manter cache em memoria para performance

**B. `fetchTodayPunches()`**
- Tentar Supabase primeiro
- Se falhar (offline), buscar do IndexedDB via `getTodayPunches()` que ja existe
- Combinar batidas do servidor + batidas locais nao sincronizadas para ter a contagem correta

**C. `fetchEmployeeByMatricula()`**
- Ja tem fallback offline (ok), mas melhorar para tentar IndexedDB primeiro quando `navigator.onLine === false` para evitar timeout

### Arquivo: `src/components/kiosk/KioskHistory.tsx`
Adicionar fallback offline:
- Se Supabase falhar, buscar batidas de hoje do IndexedDB
- Buscar nomes dos funcionarios do cache de employees
- Agrupar da mesma forma que faz online

### Arquivo: `src/services/syncService.ts`
Melhorar o `cacheAllEmployees`:
- Garantir que `foto_base64` seja incluido no cache (ja faz `select('*')`, ok)
- Adicionar listener de `online` event para sincronizar imediatamente quando voltar

### Arquivo: `public/sw.js`
Melhorar o Service Worker:
- Cachear TODOS os assets retornados pelo Vite (qualquer request do mesmo origin)
- Usar estrategia "stale-while-revalidate" para assets estaticos
- Manter "network-first" para chamadas API

## Detalhes Tecnicos

### Fluxo offline completo:

```text
[App carrega online]
  |-- cacheAllEmployees() -> IndexedDB (com foto_base64)
  |-- SW cacheia assets estaticos
  |
[Internet cai]
  |
[Usuario bate ponto no Kiosk]
  |-- fetchFacialEmployees() -> FALHA Supabase -> IndexedDB (ok)
  |-- compareImagesLocally() -> 100% local (ok)
  |-- fetchTodayPunches() -> FALHA Supabase -> IndexedDB (ok)
  |-- createPunchRecord() -> FALHA insert -> saveOfflinePunch IndexedDB (ok)
  |-- Badge "X pendente(s)" aparece
  |
[Internet volta]
  |-- syncPendingPunches() automatico (30s loop)
  |-- Badge desaparece
```

### Funcoes novas em offlineStorage.ts:

```text
getAllCachedEmployees(): Promise<Employee[]>
  -> Abre transaction readonly em 'employees'
  -> getAll()
  -> Retorna todos

getCachedFacialEmployees(): Promise<Employee[]>
  -> getAllCachedEmployees()
  -> Filtra: facial_enabled && ativo && foto_base64
```

### Modificacao em fetchTodayPunches (KioskMode):

```text
1. Se online: query Supabase
2. Se falha: query IndexedDB (getTodayPunches do offlineStorage)
3. SEMPRE: buscar tambem batidas locais nao sincronizadas do mesmo employee/dia
4. Merge: combinar e deduplicar por hash
5. Ordenar por timestamp
```

### Service Worker melhorado:

```text
- Install: pre-cachear /, /index.html, /favicon.ico, /manifest.json
- Fetch (same-origin, GET, nao-API): 
    stale-while-revalidate (retorna cache + atualiza em background)
- Fetch (API/supabase): network-only (deixar app lidar com offline)
```

### Arquivos modificados:
1. `src/services/offlineStorage.ts` - 2 funcoes novas
2. `src/components/kiosk/KioskMode.tsx` - Fallbacks offline em 3 funcoes
3. `src/components/kiosk/KioskHistory.tsx` - Fallback offline completo
4. `public/sw.js` - Estrategia melhorada de cache
5. `src/services/syncService.ts` - Auto-sync no evento 'online'
