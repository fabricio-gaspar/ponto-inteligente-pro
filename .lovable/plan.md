
## Corrigir Validacao Facial Offline

### Problema Identificado

Quando o sistema esta sem internet e a margem entre o 1o e 2o melhor candidato e menor que `facialMinMargin` (padrao 5%), o sistema **rejeita completamente** a identificacao. Isso acontece porque o fallback de IA (que desempataria os candidatos) nao esta disponivel offline.

Na pratica, isso significa que funcionarios com scores validos (ex: 0.75) sao rejeitados apenas porque outro funcionario teve um score proximo (ex: 0.71), e a IA nao pode confirmar.

### Solucao

Modificar a logica em `src/components/kiosk/KioskMode.tsx` na funcao `identifyByFace`:

- Quando offline e a margem for insuficiente, em vez de rejeitar:
  - Se o melhor score for >= threshold + 10% (ex: 0.78 quando threshold e 0.68), aceitar o melhor candidato
  - Se o melhor score for entre threshold e threshold + 10%, rejeitar mas com mensagem explicativa pedindo para tentar novamente com melhor posicionamento
- Adicionar log indicando que a validacao foi aceita no modo offline sem confirmacao de IA

### Detalhe Tecnico

**Arquivo:** `src/components/kiosk/KioskMode.tsx`

**Antes (linhas 244-248):**
```
if (!navigator.onLine) {
    console.warn(`[IdentifyByFace] Margem insuficiente e offline. Rejeitando.`);
    return null;
}
```

**Depois:**
```
if (!navigator.onLine) {
    // Offline: accept if score is significantly above threshold (high confidence)
    const offlineBoostThreshold = facialConfigThreshold + 0.10;
    if (best.score >= offlineBoostThreshold) {
        console.warn(`[IdentifyByFace][Offline] Margem insuficiente mas score alto (${best.score.toFixed(3)} >= ${offlineBoostThreshold.toFixed(3)}). Aceitando ${best.employee.nome} sem confirmacao IA.`);
        return { employee: best.employee, score: best.score };
    }
    console.warn(`[IdentifyByFace][Offline] Margem insuficiente e score nao suficientemente alto (${best.score.toFixed(3)} < ${offlineBoostThreshold.toFixed(3)}). Rejeitando.`);
    return null;
}
```

### Resumo

| Situacao | Antes | Depois |
|----------|-------|--------|
| Offline, margem OK | Aceita | Aceita (sem mudanca) |
| Offline, margem baixa, score alto | **Rejeitava** | Aceita com log de aviso |
| Offline, margem baixa, score baixo | Rejeitava | Rejeita (sem mudanca) |
| Online, margem baixa | Usa IA | Usa IA (sem mudanca) |
