

# Plano Completo - 5 Melhorias no PontoWeb Pro

## 1. Menu "Funcionarios Demitidos" (Arquivo Separado)

### Estado Atual
- A tabela `employees` ja possui os campos `ativo`, `data_demissao` e `motivo_demissao`
- A pagina de Funcionarios tem filtro por "Ativos/Inativos", mas nao ha um menu dedicado para demitidos
- Ao excluir um funcionario, os dados sao **deletados permanentemente** (DELETE)

### O que sera feito
- **Nova pagina** `src/pages/cadastros/FuncionariosDemitidos.tsx` com listagem filtrada (`ativo = false AND data_demissao IS NOT NULL`)
- **Novo item no sidebar** em Cadastros: "Func. Demitidos" com icone `UserX`
- Cada funcionario demitido tera um botao "Ver Historico" que abre seus dados completos em modo somente leitura
- Botao "Reativar" para reverter a demissao (seta `ativo = true`, limpa `data_demissao`)
- Ao demitir (via FuncionarioForm), em vez de deletar, o sistema atualiza `ativo = false` e preenche `data_demissao` + `motivo_demissao`
- **Remover o botao "Excluir"** da listagem de Funcionarios (substituir por "Dispensar/Demitir" que abre um dialog pedindo motivo e data)
- Acesso a todos os relatorios (Espelho, Resumo, etc.) filtrando pelo funcionario demitido

### Arquivos
- Criar: `src/pages/cadastros/FuncionariosDemitidos.tsx`
- Modificar: `src/components/layout/AppSidebar.tsx` (novo item menu)
- Modificar: `src/App.tsx` (nova rota)
- Modificar: `src/pages/cadastros/Funcionarios.tsx` (trocar Delete por Dispensar)

---

## 2. Conformidade com Portaria 671 e CLT

### Estado Atual
O sistema ja possui:
- Hash SHA-256 em cada batida (imutabilidade)
- Audit logs para todas as acoes
- Lock de batidas por periodo
- Exportacao AFDT/ACJEF (exportService.ts)
- Tolerancia de 10min (Art. 58 CLT)
- Hora noturna reduzida (52min30s)
- Adicional noturno 20%

### O que falta e sera adicionado
1. **NSR (Numero Sequencial de Registro)**: campo auto-incremento na tabela `punches` para numerar sequencialmente cada batida por empresa (exigencia Portaria 671)
2. **Comprovante de registro**: ao bater ponto no Quiosque, exibir comprovante com NSR, nome, CPF, horario e hash (Art. 79 da Portaria 671)
3. **Intervalo intrajornada**: alerta quando intervalo < 1h para jornadas > 6h (Art. 71 CLT) -- ja existe `alertaIntervalo` mas precisa ser exibido de forma mais visivel
4. **DSR (Descanso Semanal Remunerado)**: ja tem calculo no `calculationEngine.ts`, garantir que esta sendo exibido nos relatorios
5. **Periodo de guarda**: manter registros por no minimo 5 anos (Art. 11 CLT) -- ajustar `cleanupOldData` de 90 dias para 1825 dias (5 anos)

### Arquivos
- Migracaco SQL: adicionar coluna `nsr` (serial) na tabela `punches`
- Modificar: `src/components/kiosk/KioskMode.tsx` (exibir comprovante com NSR)
- Modificar: `src/services/offlineStorage.ts` (alterar cleanup de 90 para 1825 dias)
- Modificar: `src/services/databaseService.ts` (retornar NSR ao criar punch)

---

## 3. Menu Configuracoes Completo

### Estado Atual
Menu Configuracoes possui:
- Calculo de Extras
- REP-P
- Integracoes

### Novas paginas a adicionar

**3a. Configuracoes Gerais do Sistema** (`/config/geral`)
- Logo da empresa (upload, salvo no storage)
- Nome do sistema / titulo exibido no header
- Fuso horario padrao
- Formato de hora (24h / 12h)
- Idioma (PT-BR fixo por enquanto)

**3b. Aparencia / Tema** (`/config/aparencia`)
- Cor primaria (color picker)
- Modo claro/escuro (toggle)
- Tamanho da fonte (pequeno/medio/grande)
- As cores serao aplicadas via CSS variables no `index.css`

**3c. Controle de Acesso** (`/config/usuarios`)
- **IMPORTANTE**: Nao sera implementado autenticacao completa nesta fase (requer planejamento separado de auth)
- Sera criada a estrutura de UI para gerenciar perfis de acesso (Admin, Gestor, Operador)
- Listagem de usuarios com seus niveis de acesso
- Card informativo explicando que a autenticacao precisa ser habilitada para funcionar

**3d. Backup e Dados** (`/config/backup`)
- Botao para exportar todos os dados em JSON
- Estatisticas do banco (quantidade de funcionarios, batidas, etc.)
- Status de sincronizacao offline

### Arquivos
- Criar: `src/pages/config/GeralConfig.tsx`
- Criar: `src/pages/config/AparenciaConfig.tsx`
- Criar: `src/pages/config/UsuariosConfig.tsx`
- Criar: `src/pages/config/BackupConfig.tsx`
- Modificar: `src/components/layout/AppSidebar.tsx` (4 novos itens em Configuracoes)
- Modificar: `src/App.tsx` (4 novas rotas)

---

## 4. Modo Quiosque Dedicado para Tablet

### Estado Atual
- Rota `/kiosk` ja renderiza `KioskMode` sem `AppLayout` (tela cheia)
- Funciona em qualquer dispositivo mas nao ha modo "travado"

### Melhorias
1. **URL dedicada**: manter `/kiosk` como acesso direto, sem navegacao para o resto do sistema
2. **PWA (Progressive Web App)**: adicionar `manifest.json` para que o tablet possa "instalar" o app como aplicativo nativo
   - `display: "standalone"` para remover barra do navegador
   - `start_url: "#/kiosk"` para abrir direto no quiosque
   - Icones para home screen
3. **Fullscreen API**: ao acessar `/kiosk`, chamar `document.documentElement.requestFullscreen()` automaticamente
4. **Prevencao de navegacao**: interceptar teclas (F5, Ctrl+W, etc.) e gestos de swipe para impedir saida acidental
5. **Botao "Sair do Quiosque"**: protegido por senha (PIN de 4 digitos configuravel no REP-P config)
6. **Orientacao**: meta tag para forcar orientacao landscape em tablets

### Arquivos
- Criar: `public/manifest.json`
- Modificar: `index.html` (link para manifest, meta tags)
- Modificar: `src/components/kiosk/KioskMode.tsx` (fullscreen, prevencao de navegacao, PIN de saida)
- Modificar: `src/pages/config/RepConfig.tsx` (campo PIN de saida do quiosque)

---

## 5. Armazenamento Offline e Sincronizacao Automatica

### Estado Atual
- `offlineStorage.ts` ja implementa IndexedDB com stores para `punches`, `employees` e `config`
- `KioskMode.tsx` ja faz fallback para offline ao falhar insert no Supabase
- Funcao `getUnsyncedPunches` existe mas **nao ha loop de sincronizacao** que envia os dados para o servidor quando a conexao volta

### O que sera implementado

**5a. Servico de Sincronizacao** (`src/services/syncService.ts`)
- Loop que roda a cada 30 segundos verificando `navigator.onLine`
- Quando online: busca batidas com `synced = false` no IndexedDB
- Envia cada batida para o Supabase via `insert`
- Marca como `synced = true` no IndexedDB apos sucesso
- Trata conflitos (batida ja existe no servidor = marca como synced)
- Registra `lastSyncTime` no localStorage

**5b. Cache de Funcionarios**
- Ao carregar funcionarios do Supabase (no Kiosk), salvar todos no IndexedDB
- Quando offline, buscar do cache local
- Ja existe `cacheEmployee` -- expandir para cachear todos ao iniciar o Quiosque

**5c. Service Worker basico**
- Registrar service worker para cache de assets estaticos (HTML, CSS, JS)
- Permite que o app carregue mesmo sem internet
- Nao intercepta chamadas de API (apenas assets)

**5d. Indicador visual melhorado**
- No Quiosque: badge "X batidas pendentes" ja existe
- Adicionar no Dashboard: card de status de sincronizacao
- Toast automatico quando a sincronizacao e concluida com sucesso

### Arquivos
- Criar: `src/services/syncService.ts`
- Criar: `public/sw.js` (service worker)
- Modificar: `src/main.tsx` (registrar service worker)
- Modificar: `src/components/kiosk/KioskMode.tsx` (iniciar sync loop, cachear funcionarios)
- Modificar: `src/services/offlineStorage.ts` (funcao `cacheAllEmployees`)
- Modificar: `src/pages/Dashboard.tsx` (card de status sync)

---

## Resumo de Arquivos

### Novos (9 arquivos)
1. `src/pages/cadastros/FuncionariosDemitidos.tsx`
2. `src/pages/config/GeralConfig.tsx`
3. `src/pages/config/AparenciaConfig.tsx`
4. `src/pages/config/UsuariosConfig.tsx`
5. `src/pages/config/BackupConfig.tsx`
6. `src/services/syncService.ts`
7. `public/manifest.json`
8. `public/sw.js`

### Modificados (10 arquivos)
1. `src/App.tsx` -- 6 novas rotas
2. `src/components/layout/AppSidebar.tsx` -- novos itens de menu
3. `src/pages/cadastros/Funcionarios.tsx` -- substituir Delete por Dispensar
4. `src/components/kiosk/KioskMode.tsx` -- fullscreen, sync, comprovante NSR
5. `src/services/offlineStorage.ts` -- cleanup 5 anos, cacheAll
6. `src/services/databaseService.ts` -- retornar NSR
7. `src/pages/config/RepConfig.tsx` -- PIN do quiosque
8. `src/pages/Dashboard.tsx` -- card sync status
9. `src/main.tsx` -- registrar service worker
10. `index.html` -- manifest e meta tags

### Migracoes SQL
1. Adicionar coluna `nsr` (SERIAL) na tabela `punches`

## Ordem de Implementacao
1. Funcionarios Demitidos (item 1)
2. Portaria 671 / NSR (item 2)
3. Configuracoes do sistema (item 3)
4. Modo Quiosque tablet (item 4)
5. Sync offline (item 5)

Dada a quantidade de alteracoes, recomendo implementar em **2-3 etapas** para evitar conflitos. Posso comecar pelos itens 1 e 2 juntos, depois 3 e 4, e por ultimo o 5.

