

# Aba Equipamentos - Sessoes e Dispositivos do Funcionario

## Resumo

Implementar a aba "Equipamentos" no cadastro do funcionario, que atualmente exibe apenas "Em desenvolvimento". A aba mostrara onde o funcionario esta registrando ponto e acessando o portal, com opcoes para desconectar sessoes e diagnosticar problemas de conexao.

## Funcionalidades

### 1. Dispositivos Recentes (baseado nas batidas)
- Listar os ultimos dispositivos usados para bater ponto, extraidos do campo `device_id` da tabela `punches`
- Mostrar localizacao (lat/lng) da ultima batida de cada dispositivo
- Data/hora da ultima utilizacao
- Quantidade de batidas por dispositivo

### 2. Sessao do Portal
- Verificar se o funcionario tem sessao ativa no portal (via edge function)
- Mostrar IP e horario do ultimo acesso ao portal
- Botao "Desconectar Portal" que invalida a senha do portal (reseta `portal_senha` para null, forcando re-login)

### 3. Acoes de Gerenciamento
- **Revogar Dispositivo**: Remove o `device_id` das batidas futuras daquele dispositivo (via blacklist no localStorage/config)
- **Resetar Senha Portal**: Reseta a senha do portal para o numero identificador padrao
- **Forcar Desconexao**: Altera a `portal_senha` para um valor aleatorio, invalida qualquer sessao ativa

### 4. Diagnostico de Conexao
- Status da ultima sincronizacao do funcionario (campo `synced` nas batidas)
- Quantidade de batidas pendentes de sincronizacao
- Ultima batida registrada com horario e tipo
- Alerta se ha batidas com `synced = false` (indicando problemas de conexao)

## Mudancas Tecnicas

### Arquivo: `src/components/funcionario/TabEquipamentos.tsx` (novo)

Componente que recebe `employeeId` e exibe:

```text
+--------------------------------------------------+
| DISPOSITIVOS RECENTES                             |
+--------------------------------------------------+
| Dispositivo    | Ultima Batida | Local   | Acoes  |
| kiosk-tablet-1 | 16/02 14:30   | -23, -46| [X]    |
| web-browser    | 15/02 08:00   | -23, -46| [X]    |
+--------------------------------------------------+

+--------------------------------------------------+
| PORTAL DO FUNCIONARIO                             |
+--------------------------------------------------+
| Nivel de Acesso: Somente Leitura                  |
| [Resetar Senha] [Forcar Desconexao]               |
+--------------------------------------------------+

+--------------------------------------------------+
| DIAGNOSTICO                                       |
+--------------------------------------------------+
| Ultima Batida: 16/02/2026 14:30:22 (ENTRADA)     |
| Batidas Pendentes: 0                              |
| Status Sync: OK                                   |
| Total Batidas no Mes: 42                          |
+--------------------------------------------------+
```

**Dados carregados via Supabase:**
- `punches` filtrado por `employee_id`, agrupado por `device_id`, ordenado por timestamp desc
- `employees` para nivel do portal e senha

**Acoes:**
- "Resetar Senha Portal": `UPDATE employees SET portal_senha = NULL WHERE id = ?`
- "Forcar Desconexao": `UPDATE employees SET portal_senha = (random hash) WHERE id = ?`

### Arquivo: `src/pages/cadastros/FuncionarioForm.tsx`

- Importar `TabEquipamentos`
- Substituir o placeholder "Em desenvolvimento" pelo componente real
- Passar `employeeId={id}` como prop

### Arquivo: `src/components/funcionario/TabEquipamentos.tsx` - Detalhes

```typescript
interface TabEquipamentosProps {
  employeeId?: string;
}
```

**Queries:**
1. Dispositivos recentes: 
   ```sql
   SELECT device_id, MAX(timestamp) as last_used, 
          COUNT(*) as total_punches, 
          lat, lng 
   FROM punches 
   WHERE employee_id = ? AND device_id IS NOT NULL
   GROUP BY device_id
   ORDER BY last_used DESC
   ```

2. Diagnostico de sincronizacao:
   ```sql
   SELECT COUNT(*) FILTER (WHERE synced = false) as pending,
          COUNT(*) as total_month,
          MAX(timestamp) as last_punch
   FROM punches 
   WHERE employee_id = ?
   ```

3. Dados do portal:
   ```sql
   SELECT portal_nivel, portal_senha 
   FROM employees 
   WHERE id = ?
   ```

**Botoes com `type="button"`** para evitar submit do form pai (mesmo padrao corrigido anteriormente).

