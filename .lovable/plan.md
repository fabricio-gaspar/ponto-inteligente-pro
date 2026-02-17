

## Correcao da Identificacao Facial - Falsos Positivos

### Problema Identificado

O algoritmo `identifyByFace` no KioskMode tem uma falha critica: ele so rastreia scores de funcionarios que **ja passaram** no threshold. Como o threshold e 0.68 e muitos funcionarios diferentes atingem scores de 0.65-0.82 (por serem metricas de pixels, nao de rosto), o sistema aceita o "melhor entre muitos falsos positivos".

Nos logs, a foto de Fabricio foi comparada com todos os funcionarios e ADJANIA ALVES CARVALHO obteve o maior score (0.815), acima do threshold, sendo aceita como match mesmo sendo a pessoa errada.

### Solucao

Reestruturar o `identifyByFace` para:

1. **Coletar TODOS os scores** de todos os funcionarios, nao apenas os que passam no threshold
2. **Aplicar threshold apenas no melhor resultado** - o melhor score absoluto precisa estar acima do threshold
3. **Margem baseada em TODOS os candidatos** - a diferenca entre o 1o e o 2o melhor (independente de terem passado no threshold) precisa ser >= margem minima
4. **Aumentar margem padrao** de 0.01 para 0.05 (5%) - o valor atual de 1% e insuficiente para diferenciar pessoas distintas com este algoritmo

### Detalhes Tecnicos

**Arquivo: `src/components/kiosk/KioskMode.tsx`** - Funcao `identifyByFace`

Mudancas:
- Remover a condicao `if (result.success)` ao coletar scores. Todos os scores devem ser registrados
- Apos comparar todos, selecionar o melhor score absoluto
- Verificar se o melhor score >= threshold configurado
- Verificar se a margem entre 1o e 2o >= margem minima configurada
- Somente retornar match se AMBAS as condicoes forem satisfeitas

Logica atual (problematica):
```
for each employee:
  compare -> if result.success (passed threshold):
    track as bestMatch or secondBest
```

Nova logica (correta):
```
for each employee:
  compare -> always track score (ignore threshold here)
  
after all comparisons:
  if bestScore >= threshold AND (bestScore - secondBestScore) >= minMargin:
    return match
  else:
    return null
```

**Arquivo: `src/pages/config/RepConfig.tsx`**

- Alterar o valor padrao de `facialMinMargin` de 0.01 para 0.05 (5%)
- Isso garante que o melhor resultado precisa ter pelo menos 5% de vantagem sobre o segundo

**Arquivo: `src/components/kiosk/KioskMode.tsx`** - Variavel `facialConfigMinMargin`

- Alterar o valor padrao da variavel global de 0.01 para 0.05

### Resumo das Alteracoes

| Arquivo | Mudanca |
|---------|---------|
| `src/components/kiosk/KioskMode.tsx` | Reestruturar `identifyByFace` para coletar todos os scores e aplicar threshold + margem no final. Margem padrao 0.05 |
| `src/pages/config/RepConfig.tsx` | Margem padrao de 0.01 para 0.05 |

### Impacto Esperado

Com a margem de 5%, no cenario dos logs (best=0.815, 2nd=0.774, margin=0.041), o match seria **rejeitado** porque 0.041 < 0.05, forcando o fallback por matricula. Isso impede que funcionarios sejam confundidos quando os scores sao proximos.

