

# Plano: Preencher Cartão de Ponto do Ademir com Dados de Teste

## Objetivo

Criar batidas (punches) de teste para o funcionário **ADEMIR APARECIDO DOS SANTOS** (número de folha 72) com horários variados para simular diferentes cenários no Espelho de Ponto, incluindo:

- Dias normais com entrada/saída completas
- Dias com horas extras
- Dias com falta
- Dias com atraso
- Dias com saída antecipada
- Dias com trabalho em sábado/domingo (extras 100%)

## Mudanças Necessárias

### 1. Adicionar Função `seedPunchesForAdemir` no `databaseService.ts`

Criar uma função que gera batidas simuladas para janeiro de 2026, cobrindo diferentes cenários:

| Dia | Cenário | Batidas |
|-----|---------|---------|
| 02/01 (Qui) | Normal | 08:00, 12:00, 13:00, 18:00 |
| 03/01 (Sex) | Hora Extra 50% | 07:30, 12:00, 13:00, 20:00 |
| 06/01 (Seg) | Atraso 30min | 08:30, 12:00, 13:00, 18:00 |
| 07/01 (Ter) | Saída antecipada | 08:00, 12:00, 13:00, 16:30 |
| 08/01 (Qua) | Normal | 08:00, 12:00, 13:00, 18:00 |
| 09/01 (Qui) | Normal + 3º turno | 08:00, 12:00, 13:00, 17:00, 19:00, 22:00 |
| 10/01 (Sex) | Meio período (falta parcial) | 08:00, 12:00 |
| 11/01 (Sáb) | Extra 100% | 08:00, 12:00 |
| 13/01 (Seg) | Normal | 08:00, 12:00, 13:00, 18:00 |
| 14/01 (Ter) | Falta Total | (sem batidas) |
| 15/01 (Qua) | Hora Extra 70% (Sábado anterior compensado) | 06:00, 12:00, 13:00, 21:00 |
| 16/01 (Qui) | Normal | 08:00, 12:00, 13:00, 18:00 |
| 17/01 (Sex) | Normal | 08:00, 12:00, 13:00, 17:00 |
| 20/01 (Seg) | Normal | 08:00, 12:00, 13:00, 18:00 |
| 21/01 (Ter) | Hora Extra | 07:00, 12:00, 13:00, 19:30 |
| 22/01 (Qua) | Normal | 08:00, 12:00, 13:00, 18:00 |
| 23/01 (Qui) | Normal | 08:00, 12:00, 13:00, 18:00 |
| 24/01 (Sex) | Normal | 08:00, 12:00, 13:00, 17:00 |
| 26/01 (Dom) | Extra 100% | 07:00, 11:00 |
| 27/01 (Seg) | Normal | 08:00, 12:00, 13:00, 18:00 |
| 28/01 (Ter) | Normal | 08:00, 12:00, 13:00, 18:00 |
| 29/01 (Qua) | Até hoje | 08:00, 12:00, 13:00, 18:00 |

### 2. Implementação da Função

A função irá:

1. Buscar o funcionário Ademir pelo CPF `290.683.778-41` ou pelo nome
2. Limpar batidas anteriores do período (opcional)
3. Inserir batidas diretamente no localStorage (sem usar a função assíncrona `createPunch`)
4. Gerar hashes simplificados para as batidas

### 3. Chamar a Função no `main.tsx` ou via Console

Opções:
- Adicionar botão temporário na interface
- Chamar automaticamente no `seedDemoData`
- Expor função para ser chamada no console do navegador

## Arquivos a Modificar

| Arquivo | Alteração |
|---------|-----------|
| `src/services/databaseService.ts` | Adicionar função `seedPunchesForAdemir()` |

## Código da Função

```typescript
export const seedPunchesForAdemir = (): number => {
  // Buscar Ademir pelo CPF
  const ademir = getEmployeeByCPF('290.683.778-41');
  if (!ademir) {
    console.error('❌ Funcionário Ademir não encontrado');
    return 0;
  }
  
  const punches = getPunches();
  const year = 2026;
  const month = 1; // Janeiro
  
  // Limpar batidas anteriores do Ademir em janeiro/2026
  const filtered = punches.filter(p => 
    !(p.employee_id === ademir.id && 
      p.timestamp.startsWith(`${year}-${String(month).padStart(2, '0')}`))
  );
  
  // Definir batidas de teste
  const testPunches = [
    // 02/01 - Normal
    { day: '02', times: ['08:00', '12:00', '13:00', '18:00'] },
    // 03/01 - Extra 50%
    { day: '03', times: ['07:30', '12:00', '13:00', '20:00'] },
    // 06/01 - Atraso
    { day: '06', times: ['08:30', '12:00', '13:00', '18:00'] },
    // 07/01 - Saída antecipada
    { day: '07', times: ['08:00', '12:00', '13:00', '16:30'] },
    // ... continua para todos os dias
  ];
  
  let count = 0;
  testPunches.forEach(({ day, times }) => {
    times.forEach((time, idx) => {
      const timestamp = `${year}-${String(month).padStart(2, '0')}-${day}T${time}:00`;
      const type = idx % 2 === 0 ? 'ENTRADA' : 'SAIDA';
      
      filtered.push({
        id: `test-${ademir.id}-${day}-${idx}`,
        employee_id: ademir.id,
        timestamp,
        type,
        hash: `hash-${day}-${time}`,
        synced: true,
        created_at: timestamp
      });
      count++;
    });
  });
  
  setStorage(STORAGE_KEYS.PUNCHES, filtered);
  console.log(`✅ ${count} batidas criadas para Ademir em janeiro/2026`);
  return count;
};
```

## Benefícios

1. **Teste Completo**: Simula todos os cenários possíveis (normal, extra, falta, atraso)
2. **Validação do Cálculo**: Permite verificar se o `calculationEngine` está funcionando corretamente
3. **Espelho Realista**: O Espelho de Ponto mostrará dados variados e realistas
4. **Fácil de Executar**: Uma única função preenche todo o mês

## Próximos Passos

Após implementação:
1. Executar a função (via console ou botão)
2. Navegar até o Cartão de Ponto do Ademir
3. Verificar se as batidas aparecem corretamente
4. Acessar o Espelho de Ponto e validar os cálculos de horas normais, extras e faltas

