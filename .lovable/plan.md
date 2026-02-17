

## Correcao Definitiva - Biometria Facial e Erro de Sincronizacao

### Problema 1: Erro de Sincronizacao (IndexedDB)

O console mostra um erro repetitivo a cada 30 segundos:
```
DataError: Failed to execute 'only' on 'IDBKeyRange': The parameter is not a valid key.
```

**Causa**: O codigo usa `IDBKeyRange.only(false)` para buscar batidas nao sincronizadas, mas o IndexedDB nao aceita booleanos como chave. Apenas strings, numeros, datas e arrays sao validos.

**Solucao**: Alterar `getUnsyncedPunches` em `offlineStorage.ts` para iterar todos os registros e filtrar manualmente, ou armazenar o campo `synced` como numero (0/1) em vez de booleano.

### Problema 2: Biometria Facial Rejeitando Funcionarios Validos

Pelos logs anteriores, o sistema identifica corretamente o melhor candidato (ex: score 0.797), mas rejeita porque a margem entre o 1o e o 2o lugar (0.039) e menor que o minimo configurado (0.05).

**Causa raiz**: O algoritmo local e baseado em pixels (histogramas, bordas, zonas), nao em reconhecimento facial real. Todos os funcionarios pontuam na faixa 0.60-0.80 porque as metricas medem similaridade visual generica, nao caracteristicas faciais. Com muitos funcionarios cadastrados, a margem entre o melhor e o segundo e naturalmente pequena.

**Solucao**: Implementar uma abordagem hibrida -- quando o melhor score atende o threshold mas a margem e insuficiente, usar o Edge Function com IA (Gemini) para confirmar apenas os 2-3 melhores candidatos. Isso combina a velocidade da comparacao local com a precisao da IA apenas quando necessario.

### Detalhes Tecnicos

**Arquivo: `src/services/offlineStorage.ts`** (linha ~77)

Problema: `IDBKeyRange.only(false)` usa um booleano como chave IDB (invalido).

Correcao: Substituir por `store.openCursor()` e filtrar manualmente:
```
const request = store.openCursor();
const results = [];
request.onsuccess = () => {
  const cursor = request.result;
  if (cursor) {
    if (cursor.value.synced === false) results.push(cursor.value);
    cursor.continue();
  } else {
    resolve(results);
  }
};
```

**Arquivo: `src/components/kiosk/KioskMode.tsx`** - funcao `identifyByFace`

Quando a margem e insuficiente entre os melhores candidatos locais, em vez de rejeitar imediatamente, usar o Edge Function `facial-compare` para comparar a imagem capturada com os 2-3 melhores candidatos e obter uma decisao precisa via IA.

Logica:
```
1. Comparacao local de todos os funcionarios (como esta hoje)
2. Se bestScore >= threshold E margem >= minMargin: retornar match (rapido)
3. Se bestScore >= threshold MAS margem < minMargin:
   a. Pegar os top 3 candidatos
   b. Chamar Edge Function facial-compare para cada um
   c. Retornar o que a IA confirmar com maior confianca
4. Se bestScore < threshold: rejeitar
```

**Arquivo: `src/services/geminiService.ts`**

Adicionar funcao `compareFacesWithAI` que chama o Edge Function `facial-compare` em modo "compare" para os candidatos ambiguos.

### Resumo das Alteracoes

| Arquivo | Mudanca |
|---------|---------|
| `src/services/offlineStorage.ts` | Corrigir `getUnsyncedPunches` para nao usar `IDBKeyRange.only(false)` |
| `src/components/kiosk/KioskMode.tsx` | Adicionar fallback para IA quando margem local e insuficiente |
| `src/services/geminiService.ts` | Adicionar funcao `compareFacesWithAI` que chama o Edge Function |

### Impacto Esperado

- O erro de sincronizacao desaparece completamente
- Funcionarios com score alto mas margem apertada serao validados pela IA em vez de rejeitados
- A maioria das identificacoes continuara sendo rapida (local), usando IA apenas em casos ambiguos (~10-20% dos casos)
- Modo offline continua funcionando com a logica local original (sem IA)
