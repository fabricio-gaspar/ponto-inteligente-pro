export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.1"
  }
  public: {
    Tables: {
      abonos: {
        Row: {
          created_at: string
          data: string
          funcionario: string
          funcionario_id: string
          horas: string
          id: string
          motivo: string | null
          tipo: string
        }
        Insert: {
          created_at?: string
          data: string
          funcionario: string
          funcionario_id: string
          horas: string
          id?: string
          motivo?: string | null
          tipo: string
        }
        Update: {
          created_at?: string
          data?: string
          funcionario?: string
          funcionario_id?: string
          horas?: string
          id?: string
          motivo?: string | null
          tipo?: string
        }
        Relationships: [
          {
            foreignKeyName: "abonos_funcionario_id_fkey"
            columns: ["funcionario_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
        ]
      }
      assinaturas: {
        Row: {
          ano: number
          assinatura_base64: string | null
          employee_id: string
          hash: string
          id: string
          ip: string | null
          mes: number
          timestamp: string
        }
        Insert: {
          ano: number
          assinatura_base64?: string | null
          employee_id: string
          hash: string
          id?: string
          ip?: string | null
          mes: number
          timestamp?: string
        }
        Update: {
          ano?: number
          assinatura_base64?: string | null
          employee_id?: string
          hash?: string
          id?: string
          ip?: string | null
          mes?: number
          timestamp?: string
        }
        Relationships: [
          {
            foreignKeyName: "assinaturas_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
        ]
      }
      audit_logs: {
        Row: {
          action: string
          details: Json
          entity_id: string
          entity_type: string
          id: string
          timestamp: string
          user_id: string | null
        }
        Insert: {
          action: string
          details?: Json
          entity_id: string
          entity_type: string
          id?: string
          timestamp?: string
          user_id?: string | null
        }
        Update: {
          action?: string
          details?: Json
          entity_id?: string
          entity_type?: string
          id?: string
          timestamp?: string
          user_id?: string | null
        }
        Relationships: []
      }
      biometric_consents: {
        Row: {
          admin_email: string | null
          admin_id: string | null
          created_at: string
          data_aceite: string
          employee_id: string
          hash_termo: string
          id: string
          ip: string | null
          versao_termo: string
        }
        Insert: {
          admin_email?: string | null
          admin_id?: string | null
          created_at?: string
          data_aceite?: string
          employee_id: string
          hash_termo: string
          id?: string
          ip?: string | null
          versao_termo?: string
        }
        Update: {
          admin_email?: string | null
          admin_id?: string | null
          created_at?: string
          data_aceite?: string
          employee_id?: string
          hash_termo?: string
          id?: string
          ip?: string | null
          versao_termo?: string
        }
        Relationships: [
          {
            foreignKeyName: "biometric_consents_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
        ]
      }
      companies: {
        Row: {
          bairro: string
          cei: string | null
          cep: string
          cidade: string
          cnpj: string
          created_at: string
          endereco: string
          estado: string
          fax: string | null
          id: string
          inscricao: string
          logotipo_base64: string | null
          nome: string
          numero_folha: string | null
          pais: string
          rep_a: boolean
          rep_c: boolean
          rep_config: Json | null
          rep_p: boolean
          responsavel_cargo: string
          responsavel_email: string | null
          responsavel_nome: string
          telefone: string | null
          tipo_documento: string
        }
        Insert: {
          bairro?: string
          cei?: string | null
          cep?: string
          cidade?: string
          cnpj: string
          created_at?: string
          endereco?: string
          estado?: string
          fax?: string | null
          id?: string
          inscricao?: string
          logotipo_base64?: string | null
          nome: string
          numero_folha?: string | null
          pais?: string
          rep_a?: boolean
          rep_c?: boolean
          rep_config?: Json | null
          rep_p?: boolean
          responsavel_cargo: string
          responsavel_email?: string | null
          responsavel_nome: string
          telefone?: string | null
          tipo_documento: string
        }
        Update: {
          bairro?: string
          cei?: string | null
          cep?: string
          cidade?: string
          cnpj?: string
          created_at?: string
          endereco?: string
          estado?: string
          fax?: string | null
          id?: string
          inscricao?: string
          logotipo_base64?: string | null
          nome?: string
          numero_folha?: string | null
          pais?: string
          rep_a?: boolean
          rep_c?: boolean
          rep_config?: Json | null
          rep_p?: boolean
          responsavel_cargo?: string
          responsavel_email?: string | null
          responsavel_nome?: string
          telefone?: string | null
          tipo_documento?: string
        }
        Relationships: []
      }
      departments: {
        Row: {
          codigo: number
          created_at: string
          descricao: string
          empresa_id: string | null
          id: string
          n_folha: string | null
        }
        Insert: {
          codigo: number
          created_at?: string
          descricao: string
          empresa_id?: string | null
          id?: string
          n_folha?: string | null
        }
        Update: {
          codigo?: number
          created_at?: string
          descricao?: string
          empresa_id?: string | null
          id?: string
          n_folha?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "departments_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      employee_documents: {
        Row: {
          created_at: string
          descricao: string | null
          employee_id: string
          file_name: string | null
          file_url: string | null
          id: string
          recebimento_confirmado: boolean
          recebimento_data: string | null
          recebimento_ip: string | null
          referencia: string | null
          tipo: string
          titulo: string
        }
        Insert: {
          created_at?: string
          descricao?: string | null
          employee_id: string
          file_name?: string | null
          file_url?: string | null
          id?: string
          recebimento_confirmado?: boolean
          recebimento_data?: string | null
          recebimento_ip?: string | null
          referencia?: string | null
          tipo: string
          titulo: string
        }
        Update: {
          created_at?: string
          descricao?: string | null
          employee_id?: string
          file_name?: string | null
          file_url?: string | null
          id?: string
          recebimento_confirmado?: boolean
          recebimento_data?: string | null
          recebimento_ip?: string | null
          referencia?: string | null
          tipo?: string
          titulo?: string
        }
        Relationships: [
          {
            foreignKeyName: "employee_documents_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
        ]
      }
      employee_leaves: {
        Row: {
          cid: string | null
          created_at: string
          crm: string | null
          data_fim: string | null
          data_inicio: string
          documento_numero: string | null
          employee_id: string
          id: string
          medico_nome: string | null
          motivo: string | null
          observacoes: string | null
          tipo: string
        }
        Insert: {
          cid?: string | null
          created_at?: string
          crm?: string | null
          data_fim?: string | null
          data_inicio: string
          documento_numero?: string | null
          employee_id: string
          id?: string
          medico_nome?: string | null
          motivo?: string | null
          observacoes?: string | null
          tipo: string
        }
        Update: {
          cid?: string | null
          created_at?: string
          crm?: string | null
          data_fim?: string | null
          data_inicio?: string
          documento_numero?: string | null
          employee_id?: string
          id?: string
          medico_nome?: string | null
          motivo?: string | null
          observacoes?: string | null
          tipo?: string
        }
        Relationships: [
          {
            foreignKeyName: "employee_leaves_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
        ]
      }
      employees: {
        Row: {
          agencia: string | null
          ativo: boolean
          bairro: string | null
          banco: string | null
          celular: string | null
          cep: string | null
          cidade: string | null
          conta: string | null
          cor_cabelo: string | null
          cpf: string
          created_at: string
          ctps: string | null
          data_admissao: string | null
          data_demissao: string | null
          data_nascimento: string | null
          departamento: string | null
          email: string | null
          empresa_id: string
          endereco: string | null
          escolaridade: string | null
          estado: string | null
          estado_civil: string | null
          estrutura: string | null
          facial_enabled: boolean
          foto_base64: string | null
          funcao: string | null
          horario_id: string
          id: string
          matricula: string
          motivo_demissao: string | null
          nacionalidade: string | null
          naturalidade: string | null
          nome: string
          nome_mae: string | null
          nome_pai: string | null
          numero_folha: string | null
          numero_identificador: string | null
          observacoes: string | null
          pis_pasep: string | null
          pix: string | null
          portal_nivel: string
          portal_senha: string | null
          reservista: string | null
          rg: string | null
          rg_orgao: string | null
          sexo: string | null
          telefone: string | null
          titulo_eleitor: string | null
          updated_at: string
          usa_oculos: boolean | null
        }
        Insert: {
          agencia?: string | null
          ativo?: boolean
          bairro?: string | null
          banco?: string | null
          celular?: string | null
          cep?: string | null
          cidade?: string | null
          conta?: string | null
          cor_cabelo?: string | null
          cpf: string
          created_at?: string
          ctps?: string | null
          data_admissao?: string | null
          data_demissao?: string | null
          data_nascimento?: string | null
          departamento?: string | null
          email?: string | null
          empresa_id: string
          endereco?: string | null
          escolaridade?: string | null
          estado?: string | null
          estado_civil?: string | null
          estrutura?: string | null
          facial_enabled?: boolean
          foto_base64?: string | null
          funcao?: string | null
          horario_id: string
          id?: string
          matricula: string
          motivo_demissao?: string | null
          nacionalidade?: string | null
          naturalidade?: string | null
          nome: string
          nome_mae?: string | null
          nome_pai?: string | null
          numero_folha?: string | null
          numero_identificador?: string | null
          observacoes?: string | null
          pis_pasep?: string | null
          pix?: string | null
          portal_nivel?: string
          portal_senha?: string | null
          reservista?: string | null
          rg?: string | null
          rg_orgao?: string | null
          sexo?: string | null
          telefone?: string | null
          titulo_eleitor?: string | null
          updated_at?: string
          usa_oculos?: boolean | null
        }
        Update: {
          agencia?: string | null
          ativo?: boolean
          bairro?: string | null
          banco?: string | null
          celular?: string | null
          cep?: string | null
          cidade?: string | null
          conta?: string | null
          cor_cabelo?: string | null
          cpf?: string
          created_at?: string
          ctps?: string | null
          data_admissao?: string | null
          data_demissao?: string | null
          data_nascimento?: string | null
          departamento?: string | null
          email?: string | null
          empresa_id?: string
          endereco?: string | null
          escolaridade?: string | null
          estado?: string | null
          estado_civil?: string | null
          estrutura?: string | null
          facial_enabled?: boolean
          foto_base64?: string | null
          funcao?: string | null
          horario_id?: string
          id?: string
          matricula?: string
          motivo_demissao?: string | null
          nacionalidade?: string | null
          naturalidade?: string | null
          nome?: string
          nome_mae?: string | null
          nome_pai?: string | null
          numero_folha?: string | null
          numero_identificador?: string | null
          observacoes?: string | null
          pis_pasep?: string | null
          pix?: string | null
          portal_nivel?: string
          portal_senha?: string | null
          reservista?: string | null
          rg?: string | null
          rg_orgao?: string | null
          sexo?: string | null
          telefone?: string | null
          titulo_eleitor?: string | null
          updated_at?: string
          usa_oculos?: boolean | null
        }
        Relationships: [
          {
            foreignKeyName: "employees_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employees_horario_id_fkey"
            columns: ["horario_id"]
            isOneToOne: false
            referencedRelation: "schedules"
            referencedColumns: ["id"]
          },
        ]
      }
      escalas_mensais: {
        Row: {
          ano: number
          created_at: string
          dias: Json
          employee_id: string
          horario_id: string
          id: string
          mes: number
          updated_at: string
        }
        Insert: {
          ano: number
          created_at?: string
          dias: Json
          employee_id: string
          horario_id: string
          id?: string
          mes: number
          updated_at?: string
        }
        Update: {
          ano?: number
          created_at?: string
          dias?: Json
          employee_id?: string
          horario_id?: string
          id?: string
          mes?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "escalas_mensais_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "escalas_mensais_horario_id_fkey"
            columns: ["horario_id"]
            isOneToOne: false
            referencedRelation: "schedules"
            referencedColumns: ["id"]
          },
        ]
      }
      export_logs: {
        Row: {
          created_at: string
          empresa_id: string | null
          hash_arquivo: string | null
          id: string
          periodo_fim: string | null
          periodo_inicio: string | null
          tipo: string
          usuario_email: string | null
          usuario_id: string | null
        }
        Insert: {
          created_at?: string
          empresa_id?: string | null
          hash_arquivo?: string | null
          id?: string
          periodo_fim?: string | null
          periodo_inicio?: string | null
          tipo: string
          usuario_email?: string | null
          usuario_id?: string | null
        }
        Update: {
          created_at?: string
          empresa_id?: string | null
          hash_arquivo?: string | null
          id?: string
          periodo_fim?: string | null
          periodo_inicio?: string | null
          tipo?: string
          usuario_email?: string | null
          usuario_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "export_logs_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      extra_config: {
        Row: {
          config: Json
          empresa_id: string | null
          id: string
          updated_at: string
        }
        Insert: {
          config: Json
          empresa_id?: string | null
          id?: string
          updated_at?: string
        }
        Update: {
          config?: Json
          empresa_id?: string | null
          id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "extra_config_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: true
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      funcoes: {
        Row: {
          cbo: string | null
          codigo: number
          created_at: string
          descricao: string
          empresa_id: string | null
          id: string
        }
        Insert: {
          cbo?: string | null
          codigo: number
          created_at?: string
          descricao: string
          empresa_id?: string | null
          id?: string
        }
        Update: {
          cbo?: string | null
          codigo?: number
          created_at?: string
          descricao?: string
          empresa_id?: string | null
          id?: string
        }
        Relationships: [
          {
            foreignKeyName: "funcoes_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      holidays: {
        Row: {
          created_at: string
          data: string
          descricao: string
          empresa_id: string | null
          id: string
        }
        Insert: {
          created_at?: string
          data: string
          descricao: string
          empresa_id?: string | null
          id?: string
        }
        Update: {
          created_at?: string
          data?: string
          descricao?: string
          empresa_id?: string | null
          id?: string
        }
        Relationships: [
          {
            foreignKeyName: "holidays_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      justificativas: {
        Row: {
          created_at: string
          data_fim: string
          data_inicio: string
          funcionario: string
          funcionario_id: string
          id: string
          motivo: string
          observacao: string | null
          status: string
        }
        Insert: {
          created_at?: string
          data_fim: string
          data_inicio: string
          funcionario: string
          funcionario_id: string
          id?: string
          motivo: string
          observacao?: string | null
          status?: string
        }
        Update: {
          created_at?: string
          data_fim?: string
          data_inicio?: string
          funcionario?: string
          funcionario_id?: string
          id?: string
          motivo?: string
          observacao?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "justificativas_funcionario_id_fkey"
            columns: ["funcionario_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          avatar_url: string | null
          created_at: string
          email: string
          id: string
          nome: string
          user_id: string
        }
        Insert: {
          avatar_url?: string | null
          created_at?: string
          email?: string
          id?: string
          nome?: string
          user_id: string
        }
        Update: {
          avatar_url?: string | null
          created_at?: string
          email?: string
          id?: string
          nome?: string
          user_id?: string
        }
        Relationships: []
      }
      punches: {
        Row: {
          cancelado_em: string | null
          cancelado_por: string | null
          created_at: string
          device_id: string | null
          employee_id: string
          foto_base64: string | null
          hash: string
          hash_anterior: string | null
          id: string
          lat: number | null
          lng: number | null
          locked: boolean
          locked_at: string | null
          motivo_cancelamento: string | null
          nsr: number
          status: string
          synced: boolean
          timestamp: string
          type: string
        }
        Insert: {
          cancelado_em?: string | null
          cancelado_por?: string | null
          created_at?: string
          device_id?: string | null
          employee_id: string
          foto_base64?: string | null
          hash: string
          hash_anterior?: string | null
          id?: string
          lat?: number | null
          lng?: number | null
          locked?: boolean
          locked_at?: string | null
          motivo_cancelamento?: string | null
          nsr?: number
          status?: string
          synced?: boolean
          timestamp: string
          type: string
        }
        Update: {
          cancelado_em?: string | null
          cancelado_por?: string | null
          created_at?: string
          device_id?: string | null
          employee_id?: string
          foto_base64?: string | null
          hash?: string
          hash_anterior?: string | null
          id?: string
          lat?: number | null
          lng?: number | null
          locked?: boolean
          locked_at?: string | null
          motivo_cancelamento?: string | null
          nsr?: number
          status?: string
          synced?: boolean
          timestamp?: string
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "punches_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
        ]
      }
      schedules: {
        Row: {
          config: Json
          created_at: string
          desativado: boolean
          descricao: string
          empresa_id: string | null
          horas_extras_config: Json | null
          id: string
          numero: string
          tipo: string
        }
        Insert: {
          config: Json
          created_at?: string
          desativado?: boolean
          descricao: string
          empresa_id?: string | null
          horas_extras_config?: Json | null
          id?: string
          numero: string
          tipo: string
        }
        Update: {
          config?: Json
          created_at?: string
          desativado?: boolean
          descricao?: string
          empresa_id?: string | null
          horas_extras_config?: Json | null
          id?: string
          numero?: string
          tipo?: string
        }
        Relationships: [
          {
            foreignKeyName: "schedules_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      timecard_edits: {
        Row: {
          employee_id: string
          flag_overrides: Json
          id: string
          justificativas: Json
          manual_edits: Json
          month: number
          updated_at: string
          year: number
        }
        Insert: {
          employee_id: string
          flag_overrides?: Json
          id?: string
          justificativas?: Json
          manual_edits?: Json
          month: number
          updated_at?: string
          year: number
        }
        Update: {
          employee_id?: string
          flag_overrides?: Json
          id?: string
          justificativas?: Json
          manual_edits?: Json
          month?: number
          updated_at?: string
          year?: number
        }
        Relationships: [
          {
            foreignKeyName: "timecard_edits_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
        ]
      }
      user_roles: {
        Row: {
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Insert: {
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      get_user_role: {
        Args: { _user_id: string }
        Returns: Database["public"]["Enums"]["app_role"]
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
    }
    Enums: {
      app_role: "admin" | "gestor" | "operador"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_role: ["admin", "gestor", "operador"],
    },
  },
} as const
