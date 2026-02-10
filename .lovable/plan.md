

# Plano: Criacao Completa do Banco de Dados Supabase

## Analise das Entidades do Sistema

Apos analise minuciosa de todo o codigo-fonte, identifiquei **14 entidades** que precisam de tabelas no banco de dados, atualmente todas armazenadas em LocalStorage.

## Diagrama de Relacionamento

```text
┌──────────────┐     ┌──────────────┐     ┌──────────────────┐
│   companies  │────<│  employees   │────<│     punches      │
│              │     │              │     │                  │
│              │     │              │     └──────────────────┘
│              │     │      │       │
│              │     │      │       │────<┌──────────────────┐
│              │     │      │       │     │ escalas_mensais  │
└──────────────┘     │      │       │     └──────────────────┘
       │             │      │       │
       │             │      │       │────<┌──────────────────┐
       │             └──────┼───────┘     │ timecard_edits   │
       │                    │             └──────────────────┘
       │                    │
       ├────<┌──────────────┴───┐
       │     │   departments   │
       │     └─────────────────┘
       │
       ├────<┌─────────────────┐
       │     │    funcoes      │
       │     └─────────────────┘
       │
       ├────<┌─────────────────┐
       │     │   schedules     │
       │     └─────────────────┘
       │
       ├────<┌─────────────────┐
       │     │   holidays      │
       │     └─────────────────┘
       │
       └────<┌─────────────────┐
             │ justificativas  │
             └─────────────────┘

┌─────────────────┐     ┌─────────────────┐
│  abonos         │     │  assinaturas    │
└─────────────────┘     └─────────────────┘

┌─────────────────┐
│  audit_logs     │
└─────────────────┘
```

## Tabelas e Campos (SQL)

### 1. companies (Empresas)

| Campo | Tipo | Restricao | Descricao |
|-------|------|-----------|-----------|
| id | uuid PK | DEFAULT gen_random_uuid() | Identificador unico |
| nome | text | NOT NULL | Razao social |
| tipo_documento | text | NOT NULL, CHECK ('CNPJ','CPF') | Tipo de documento |
| cnpj | text | NOT NULL | CNPJ ou CPF |
| inscricao | text | NOT NULL DEFAULT '' | Inscricao estadual |
| endereco | text | NOT NULL DEFAULT '' | Logradouro completo |
| bairro | text | NOT NULL DEFAULT '' | Bairro |
| cidade | text | NOT NULL DEFAULT '' | Cidade |
| cep | text | NOT NULL DEFAULT '' | CEP |
| estado | text | NOT NULL DEFAULT '' | UF (2 caracteres) |
| pais | text | NOT NULL DEFAULT 'Brasil' | Pais |
| telefone | text | | Telefone |
| fax | text | | Fax |
| cei | text | | CEI |
| numero_folha | text | | Numero da folha |
| responsavel_nome | text | NOT NULL | Nome do responsavel |
| responsavel_cargo | text | NOT NULL | Cargo do responsavel |
| responsavel_email | text | | Email do responsavel |
| logotipo_base64 | text | | Logo em Base64 |
| rep_c | boolean | NOT NULL DEFAULT false | Portaria 671 REP-C |
| rep_a | boolean | NOT NULL DEFAULT false | Portaria 671 REP-A |
| rep_p | boolean | NOT NULL DEFAULT false | Portaria 671 REP-P |
| rep_config | jsonb | | Config REP-P (foto, geo, tolerancia) |
| created_at | timestamptz | NOT NULL DEFAULT now() | Data criacao |

### 2. departments (Departamentos)

| Campo | Tipo | Restricao | Descricao |
|-------|------|-----------|-----------|
| id | uuid PK | DEFAULT gen_random_uuid() | |
| codigo | integer | NOT NULL | Codigo sequencial |
| descricao | text | NOT NULL | Nome do departamento (uppercase) |
| n_folha | text | DEFAULT '' | Numero da folha |
| empresa_id | uuid FK | REFERENCES companies(id) ON DELETE CASCADE | Empresa vinculada |
| created_at | timestamptz | NOT NULL DEFAULT now() | |

### 3. funcoes (Funcoes/Cargos)

| Campo | Tipo | Restricao | Descricao |
|-------|------|-----------|-----------|
| id | uuid PK | DEFAULT gen_random_uuid() | |
| codigo | integer | NOT NULL | Codigo sequencial |
| descricao | text | NOT NULL | Nome da funcao (uppercase) |
| cbo | text | DEFAULT '' | Classificacao Brasileira de Ocupacoes |
| empresa_id | uuid FK | REFERENCES companies(id) ON DELETE CASCADE | |
| created_at | timestamptz | NOT NULL DEFAULT now() | |

### 4. schedules (Horarios)

| Campo | Tipo | Restricao | Descricao |
|-------|------|-----------|-----------|
| id | uuid PK | DEFAULT gen_random_uuid() | |
| numero | text | NOT NULL | Numero identificador |
| descricao | text | NOT NULL | Descricao do horario |
| tipo | text | NOT NULL, CHECK ('SEMANAL','CICLICO','MENSAL') | Tipo de escala |
| empresa_id | uuid FK | REFERENCES companies(id) ON DELETE SET NULL | Empresa (obrigatorio para MENSAL) |
| desativado | boolean | NOT NULL DEFAULT false | Horario desativado |
| config | jsonb | NOT NULL | Configuracao completa (dias/tipos_dia) |
| horas_extras_config | jsonb | | Configuracao de horas extras |
| created_at | timestamptz | NOT NULL DEFAULT now() | |

### 5. employees (Funcionarios)

| Campo | Tipo | Restricao | Descricao |
|-------|------|-----------|-----------|
| id | uuid PK | DEFAULT gen_random_uuid() | |
| nome | text | NOT NULL | Nome completo |
| cpf | text | NOT NULL UNIQUE | CPF (com mascara) |
| numero_folha | text | | Numero na folha |
| pis_pasep | text | | PIS/PASEP |
| numero_identificador | text | | Numero identificador REP |
| foto_base64 | text | | Foto em Base64 |
| empresa_id | uuid FK | NOT NULL REFERENCES companies(id) | Empresa |
| horario_id | uuid FK | NOT NULL REFERENCES schedules(id) | Horario vinculado |
| funcao | text | | Funcao/Cargo |
| departamento | text | | Departamento |
| estrutura | text | | Estrutura organizacional |
| data_admissao | date | | Data de admissao |
| data_demissao | date | | Data de demissao |
| motivo_demissao | text | | Motivo da demissao |
| ctps | text | | CTPS |
| observacoes | text | | Observacoes |
| matricula | text | NOT NULL UNIQUE | Matricula |
| facial_enabled | boolean | NOT NULL DEFAULT false | Biometria facial ativa |
| ativo | boolean | NOT NULL DEFAULT true | Status ativo/inativo |
| created_at | timestamptz | NOT NULL DEFAULT now() | |
| updated_at | timestamptz | NOT NULL DEFAULT now() | |

### 6. punches (Batidas)

| Campo | Tipo | Restricao | Descricao |
|-------|------|-----------|-----------|
| id | uuid PK | DEFAULT gen_random_uuid() | |
| employee_id | uuid FK | NOT NULL REFERENCES employees(id) ON DELETE CASCADE | Funcionario |
| timestamp | timestamptz | NOT NULL | Data/hora da batida |
| type | text | NOT NULL, CHECK ('ENTRADA','SAIDA','INICIO_INTERVALO','FIM_INTERVALO') | Tipo |
| lat | double precision | | Latitude GPS |
| lng | double precision | | Longitude GPS |
| hash | text | NOT NULL | Hash SHA-256 integridade |
| foto_base64 | text | | Foto no momento da batida |
| synced | boolean | NOT NULL DEFAULT true | Sincronizado com servidor |
| device_id | text | | ID do dispositivo |
| locked | boolean | NOT NULL DEFAULT false | Periodo fechado (Portaria 671) |
| locked_at | timestamptz | | Data do travamento |
| created_at | timestamptz | NOT NULL DEFAULT now() | |

**Indice**: `CREATE INDEX idx_punches_employee_timestamp ON punches(employee_id, timestamp);`

### 7. holidays (Feriados)

| Campo | Tipo | Restricao | Descricao |
|-------|------|-----------|-----------|
| id | uuid PK | DEFAULT gen_random_uuid() | |
| data | date | NOT NULL | Data do feriado |
| descricao | text | NOT NULL | Descricao |
| empresa_id | uuid FK | REFERENCES companies(id) ON DELETE CASCADE | NULL = nacional |
| created_at | timestamptz | NOT NULL DEFAULT now() | |

### 8. escalas_mensais (Escalas Mensais por Funcionario)

| Campo | Tipo | Restricao | Descricao |
|-------|------|-----------|-----------|
| id | uuid PK | DEFAULT gen_random_uuid() | |
| employee_id | uuid FK | NOT NULL REFERENCES employees(id) ON DELETE CASCADE | |
| horario_id | uuid FK | NOT NULL REFERENCES schedules(id) | Escala mensal vinculada |
| ano | integer | NOT NULL | Ano |
| mes | integer | NOT NULL, CHECK (1-12) | Mes |
| dias | jsonb | NOT NULL | Array de 31 posicoes com IDs de TipoDia |
| created_at | timestamptz | NOT NULL DEFAULT now() | |
| updated_at | timestamptz | NOT NULL DEFAULT now() | |

**Unique**: `UNIQUE(employee_id, horario_id, ano, mes)`

### 9. justificativas (Justificativas de Ausencia)

| Campo | Tipo | Restricao | Descricao |
|-------|------|-----------|-----------|
| id | uuid PK | DEFAULT gen_random_uuid() | |
| funcionario_id | uuid FK | NOT NULL REFERENCES employees(id) ON DELETE CASCADE | |
| funcionario | text | NOT NULL | Nome (desnormalizado para consultas rapidas) |
| motivo | text | NOT NULL | Atestado, Ferias, Licenca, Folga, Abono, Outros |
| data_inicio | date | NOT NULL | Data inicio |
| data_fim | date | NOT NULL | Data fim |
| status | text | NOT NULL DEFAULT 'PENDENTE', CHECK ('PENDENTE','APROVADO','REJEITADO') | |
| observacao | text | | Observacoes |
| created_at | timestamptz | NOT NULL DEFAULT now() | |

### 10. abonos (Abonos e Compensacoes)

| Campo | Tipo | Restricao | Descricao |
|-------|------|-----------|-----------|
| id | uuid PK | DEFAULT gen_random_uuid() | |
| funcionario_id | uuid FK | NOT NULL REFERENCES employees(id) ON DELETE CASCADE | |
| funcionario | text | NOT NULL | Nome (desnormalizado) |
| tipo | text | NOT NULL, CHECK ('ABONO','COMPENSACAO') | Tipo |
| data | date | NOT NULL | Data |
| horas | text | NOT NULL | Quantidade de horas (HH:MM) |
| motivo | text | | Motivo |
| created_at | timestamptz | NOT NULL DEFAULT now() | |

### 11. timecard_edits (Edicoes Manuais do Cartao Ponto)

| Campo | Tipo | Restricao | Descricao |
|-------|------|-----------|-----------|
| id | uuid PK | DEFAULT gen_random_uuid() | |
| employee_id | uuid FK | NOT NULL REFERENCES employees(id) ON DELETE CASCADE | |
| year | integer | NOT NULL | Ano |
| month | integer | NOT NULL, CHECK (1-12) | Mes |
| manual_edits | jsonb | NOT NULL DEFAULT '[]' | Array de edicoes de horario |
| flag_overrides | jsonb | NOT NULL DEFAULT '[]' | Array de overrides de flags |
| justificativas | jsonb | NOT NULL DEFAULT '[]' | Array de justificativas por dia |
| updated_at | timestamptz | NOT NULL DEFAULT now() | |

**Unique**: `UNIQUE(employee_id, year, month)`

### 12. assinaturas (Assinaturas Digitais do Espelho)

| Campo | Tipo | Restricao | Descricao |
|-------|------|-----------|-----------|
| id | uuid PK | DEFAULT gen_random_uuid() | |
| employee_id | uuid FK | NOT NULL REFERENCES employees(id) ON DELETE CASCADE | |
| ano | integer | NOT NULL | Ano |
| mes | integer | NOT NULL, CHECK (1-12) | Mes |
| hash | text | NOT NULL | Hash do espelho assinado |
| assinatura_base64 | text | | Imagem da assinatura |
| ip | text | | IP do assinante |
| timestamp | timestamptz | NOT NULL DEFAULT now() | Data da assinatura |

**Unique**: `UNIQUE(employee_id, ano, mes)`

### 13. audit_logs (Logs de Auditoria - Portaria 671)

| Campo | Tipo | Restricao | Descricao |
|-------|------|-----------|-----------|
| id | uuid PK | DEFAULT gen_random_uuid() | |
| action | text | NOT NULL | Acao realizada (CREATE, UPDATE, DELETE, LOCK, SIGN) |
| entity_type | text | NOT NULL | Tipo da entidade (employee, punch, schedule...) |
| entity_id | text | NOT NULL | ID da entidade afetada |
| user_id | uuid | | Usuario que realizou a acao |
| details | jsonb | NOT NULL DEFAULT '{}' | Detalhes da alteracao (old/new values) |
| timestamp | timestamptz | NOT NULL DEFAULT now() | |

**Indice**: `CREATE INDEX idx_audit_entity ON audit_logs(entity_type, entity_id);`

### 14. extra_config (Configuracao de Extras Global)

| Campo | Tipo | Restricao | Descricao |
|-------|------|-----------|-----------|
| id | uuid PK | DEFAULT gen_random_uuid() | |
| empresa_id | uuid FK | REFERENCES companies(id) ON DELETE CASCADE | |
| config | jsonb | NOT NULL | Configuracao de extras |
| updated_at | timestamptz | NOT NULL DEFAULT now() | |

**Unique**: `UNIQUE(empresa_id)`

## Indices Adicionais para Performance

```text
idx_employees_empresa      -> employees(empresa_id)
idx_employees_horario      -> employees(horario_id)
idx_employees_ativo        -> employees(ativo)
idx_punches_employee_ts    -> punches(employee_id, timestamp)
idx_punches_locked         -> punches(locked) WHERE locked = false
idx_escalas_employee_mes   -> escalas_mensais(employee_id, ano, mes)
idx_holidays_data          -> holidays(data)
idx_justificativas_func    -> justificativas(funcionario_id, data_inicio)
idx_abonos_func            -> abonos(funcionario_id, data)
idx_audit_entity           -> audit_logs(entity_type, entity_id)
idx_audit_timestamp        -> audit_logs(timestamp DESC)
```

## Politicas RLS (Row Level Security)

Todas as tabelas terao RLS habilitado. Para a fase inicial (sem autenticacao multi-tenant), as politicas permitirao acesso autenticado completo. Quando o sistema evoluir para multi-empresa, as politicas serao refinadas por `empresa_id`.

## Detalhamento Tecnico

### Campos JSONB Detalhados

**schedules.config** (tipo SEMANAL):
```json
{
  "dias": [
    {
      "dia": 1,
      "entrada1": "08:00", "saida1": "12:00",
      "entrada2": "13:00", "saida2": "18:00",
      "entrada3": "", "saida3": "",
      "tempo_mais_menos": "",
      "tolerancia_extra": 5,
      "tolerancia_falta": 5,
      "almoco_livre": true,
      "compensado": false,
      "neutro": false,
      "fechamento": "0",
      "grupo_extra": "",
      "somar_t": false,
      "carga": "09:00",
      "is_extra": false
    }
  ]
}
```

**schedules.config** (tipo MENSAL):
```json
{
  "tipos_dia": [
    {
      "id": "uuid",
      "sigla": "T1",
      "nome": "Turno Manha",
      "cor": "#4CAF50",
      "entrada1": "06:00", "saida1": "14:00",
      "entrada2": "", "saida2": "",
      "entrada3": "", "saida3": "",
      "carga": "08:00",
      "is_folga": false,
      "is_extra": false,
      "almoco_livre": false,
      "compensado": false,
      "neutro": false,
      "somar_t": false
    }
  ],
  "escala_padrao": ["id1", "id1", "id1", "id1", "id1", "id2", "id2", ...]
}
```

**companies.rep_config**:
```json
{
  "permitir_foto": true,
  "permitir_geolocalizacao": true,
  "tolerancia_minutos": 10
}
```

### Migracoes Necessarias

Sera criada **1 migracao unica** com todas as tabelas, indices e constraints. A migracao inclui:

1. Criacao das 14 tabelas na ordem correta de dependencias
2. Criacao de todos os indices
3. Habilitacao de RLS em todas as tabelas
4. Politicas basicas de acesso

### Ordem de Criacao (Dependencias)

```text
1. companies         (sem dependencias)
2. departments       (depende de companies)
3. funcoes            (depende de companies)
4. schedules          (depende de companies)
5. employees          (depende de companies, schedules)
6. punches            (depende de employees)
7. holidays           (depende de companies)
8. escalas_mensais    (depende de employees, schedules)
9. justificativas     (depende de employees)
10. abonos            (depende de employees)
11. timecard_edits    (depende de employees)
12. assinaturas       (depende de employees)
13. audit_logs        (independente)
14. extra_config      (depende de companies)
```

## Resumo

| Tabela | Registros Estimados | Crescimento |
|--------|--------------------:|-------------|
| companies | 1-10 | Baixo |
| departments | 5-20 | Baixo |
| funcoes | 10-50 | Baixo |
| schedules | 5-20 | Baixo |
| employees | 30-500 | Medio |
| punches | 1000+ /mes | Alto |
| holidays | 10-30 /ano | Baixo |
| escalas_mensais | 30-500 /mes | Medio |
| justificativas | 10-50 /mes | Medio |
| abonos | 5-30 /mes | Baixo |
| timecard_edits | 30-500 /mes | Medio |
| assinaturas | 30-500 /mes | Medio |
| audit_logs | 500+ /mes | Alto |
| extra_config | 1-10 | Baixo |

