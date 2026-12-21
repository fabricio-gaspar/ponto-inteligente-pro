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
          organization_id: string
          tipo: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          data: string
          funcionario: string
          funcionario_id: string
          horas: string
          id?: string
          motivo?: string | null
          organization_id: string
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
          organization_id?: string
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
          {
            foreignKeyName: "abonos_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      assinaturas: {
        Row: {
          ano: number
          assinatura_base64: string | null
          auth_method: string | null
          employee_id: string
          hash: string
          id: string
          ip: string | null
          mes: number
          organization_id: string
          period_closure_id: string | null
          signed_payload: Json | null
          timestamp: string
        }
        ComputedFields: never
        Insert: {
          ano: number
          assinatura_base64?: string | null
          auth_method?: string | null
          employee_id: string
          hash: string
          id?: string
          ip?: string | null
          mes: number
          organization_id: string
          period_closure_id?: string | null
          signed_payload?: Json | null
          timestamp?: string
        }
        Update: {
          ano?: number
          assinatura_base64?: string | null
          auth_method?: string | null
          employee_id?: string
          hash?: string
          id?: string
          ip?: string | null
          mes?: number
          organization_id?: string
          period_closure_id?: string | null
          signed_payload?: Json | null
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
          {
            foreignKeyName: "assinaturas_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "assinaturas_period_closure_id_fkey"
            columns: ["period_closure_id"]
            isOneToOne: false
            referencedRelation: "period_closures"
            referencedColumns: ["id"]
          },
        ]
      }
      attendance_occurrences: {
        Row: {
          created_at: string
          decided_at: string | null
          decided_by: string | null
          employee_id: string
          ends_on: string
          evidence: NonNullable<Json>
          id: string
          minutes_credit: number
          occurrence_type: string
          organization_id: string
          reason: string
          requested_by: string | null
          starts_on: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          employee_id: string
          ends_on: string
          evidence?: NonNullable<Json>
          id?: string
          minutes_credit?: number
          occurrence_type: string
          organization_id: string
          reason: string
          requested_by?: string | null
          starts_on: string
          status?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          decided_at?: string | null
          decided_by?: string | null
          employee_id?: string
          ends_on?: string
          evidence?: NonNullable<Json>
          id?: string
          minutes_credit?: number
          occurrence_type?: string
          organization_id?: string
          reason?: string
          requested_by?: string | null
          starts_on?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "attendance_occurrences_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attendance_occurrences_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      audit_logs: {
        Row: {
          action: string
          details: NonNullable<Json>
          entity_id: string
          entity_type: string
          id: string
          organization_id: string | null
          timestamp: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          details?: NonNullable<Json>
          entity_id: string
          entity_type: string
          id?: string
          organization_id?: string | null
          timestamp?: string
          user_id?: string | null
        }
        Update: {
          action?: string
          details?: NonNullable<Json>
          entity_id?: string
          entity_type?: string
          id?: string
          organization_id?: string | null
          timestamp?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "audit_logs_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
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
          organization_id: string
          versao_termo: string
        }
        ComputedFields: never
        Insert: {
          admin_email?: string | null
          admin_id?: string | null
          created_at?: string
          data_aceite?: string
          employee_id: string
          hash_termo: string
          id?: string
          ip?: string | null
          organization_id: string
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
          organization_id?: string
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
          {
            foreignKeyName: "biometric_consents_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      biometric_sessions: {
        Row: {
          confidence: number | null
          consumed_at: string | null
          created_at: string
          device_id: string | null
          employee_id: string
          expires_at: string
          id: string
          liveness_score: number | null
          organization_id: string
          proof_hash: string | null
          provider: string
          provider_session_id: string
          purpose: string
          status: string
          verified_at: string | null
        }
        ComputedFields: never
        Insert: {
          confidence?: number | null
          consumed_at?: string | null
          created_at?: string
          device_id?: string | null
          employee_id: string
          expires_at: string
          id?: string
          liveness_score?: number | null
          organization_id: string
          proof_hash?: string | null
          provider: string
          provider_session_id: string
          purpose?: string
          status?: string
          verified_at?: string | null
        }
        Update: {
          confidence?: number | null
          consumed_at?: string | null
          created_at?: string
          device_id?: string | null
          employee_id?: string
          expires_at?: string
          id?: string
          liveness_score?: number | null
          organization_id?: string
          proof_hash?: string | null
          provider?: string
          provider_session_id?: string
          purpose?: string
          status?: string
          verified_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "biometric_sessions_device_id_fkey"
            columns: ["device_id"]
            isOneToOne: false
            referencedRelation: "kiosk_devices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "biometric_sessions_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "biometric_sessions_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      biometric_templates: {
        Row: {
          consent_id: string | null
          created_at: string
          employee_id: string
          id: string
          organization_id: string
          provider: string
          provider_subject_id: string
          revoked_at: string | null
          status: string
          template_version: string
        }
        ComputedFields: never
        Insert: {
          consent_id?: string | null
          created_at?: string
          employee_id: string
          id?: string
          organization_id: string
          provider: string
          provider_subject_id: string
          revoked_at?: string | null
          status?: string
          template_version: string
        }
        Update: {
          consent_id?: string | null
          created_at?: string
          employee_id?: string
          id?: string
          organization_id?: string
          provider?: string
          provider_subject_id?: string
          revoked_at?: string | null
          status?: string
          template_version?: string
        }
        Relationships: [
          {
            foreignKeyName: "biometric_templates_consent_id_fkey"
            columns: ["consent_id"]
            isOneToOne: false
            referencedRelation: "biometric_consents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "biometric_templates_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "biometric_templates_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      companies: {
        Row: {
          ativo: boolean
          bairro: string
          cei: string | null
          cep: string
          cidade: string
          cnpj: string
          created_at: string
          email_contato: string | null
          endereco: string
          estado: string
          fax: string | null
          id: string
          inscricao: string
          logotipo_base64: string | null
          nome: string
          numero_folha: string | null
          organization_id: string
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
        ComputedFields: never
        Insert: {
          ativo?: boolean
          bairro?: string
          cei?: string | null
          cep?: string
          cidade?: string
          cnpj: string
          created_at?: string
          email_contato?: string | null
          endereco?: string
          estado?: string
          fax?: string | null
          id?: string
          inscricao?: string
          logotipo_base64?: string | null
          nome: string
          numero_folha?: string | null
          organization_id: string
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
          ativo?: boolean
          bairro?: string
          cei?: string | null
          cep?: string
          cidade?: string
          cnpj?: string
          created_at?: string
          email_contato?: string | null
          endereco?: string
          estado?: string
          fax?: string | null
          id?: string
          inscricao?: string
          logotipo_base64?: string | null
          nome?: string
          numero_folha?: string | null
          organization_id?: string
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
        Relationships: [
          {
            foreignKeyName: "companies_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      company_punch_sequences: {
        Row: {
          company_id: string
          last_nsr: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          company_id: string
          last_nsr?: number
          updated_at?: string
        }
        Update: {
          company_id?: string
          last_nsr?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "company_punch_sequences_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: true
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
        ]
      }
      cost_centers: {
        Row: {
          active: boolean
          code: string
          company_id: string | null
          created_at: string
          id: string
          name: string
          organization_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          code: string
          company_id?: string | null
          created_at?: string
          id?: string
          name: string
          organization_id: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          code?: string
          company_id?: string | null
          created_at?: string
          id?: string
          name?: string
          organization_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "cost_centers_organization_id_company_id_fkey"
            columns: ["organization_id", "company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "cost_centers_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      customers: {
        Row: {
          active: boolean
          code: string
          created_at: string
          document: string | null
          id: string
          name: string
          organization_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          code: string
          created_at?: string
          document?: string | null
          id?: string
          name: string
          organization_id: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          code?: string
          created_at?: string
          document?: string | null
          id?: string
          name?: string
          organization_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "customers_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      departments: {
        Row: {
          codigo: number
          created_at: string
          descricao: string
          empresa_id: string | null
          id: string
          n_folha: string | null
          organization_id: string
        }
        ComputedFields: never
        Insert: {
          codigo: number
          created_at?: string
          descricao: string
          empresa_id?: string | null
          id?: string
          n_folha?: string | null
          organization_id: string
        }
        Update: {
          codigo?: number
          created_at?: string
          descricao?: string
          empresa_id?: string | null
          id?: string
          n_folha?: string | null
          organization_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "departments_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "departments_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      document_receipts: {
        Row: {
          acknowledged_at: string
          document_id: string
          employee_id: string
          id: string
          ip: string | null
          organization_id: string
          user_agent: string | null
        }
        ComputedFields: never
        Insert: {
          acknowledged_at?: string
          document_id: string
          employee_id: string
          id?: string
          ip?: string | null
          organization_id: string
          user_agent?: string | null
        }
        Update: {
          acknowledged_at?: string
          document_id?: string
          employee_id?: string
          id?: string
          ip?: string | null
          organization_id?: string
          user_agent?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "document_receipts_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "employee_documents"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "document_receipts_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "document_receipts_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      employee_assignments: {
        Row: {
          cost_center_id: string | null
          created_at: string
          created_by: string | null
          employee_id: string
          id: string
          organization_id: string
          project_id: string | null
          valid_from: string
          valid_to: string | null
          work_site_id: string | null
        }
        ComputedFields: never
        Insert: {
          cost_center_id?: string | null
          created_at?: string
          created_by?: string | null
          employee_id: string
          id?: string
          organization_id: string
          project_id?: string | null
          valid_from: string
          valid_to?: string | null
          work_site_id?: string | null
        }
        Update: {
          cost_center_id?: string | null
          created_at?: string
          created_by?: string | null
          employee_id?: string
          id?: string
          organization_id?: string
          project_id?: string | null
          valid_from?: string
          valid_to?: string | null
          work_site_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "employee_assignments_organization_id_cost_center_id_fkey"
            columns: ["organization_id", "cost_center_id"]
            isOneToOne: false
            referencedRelation: "cost_centers"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "employee_assignments_organization_id_employee_id_fkey"
            columns: ["organization_id", "employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "employee_assignments_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_assignments_organization_id_project_id_fkey"
            columns: ["organization_id", "project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "employee_assignments_organization_id_work_site_id_fkey"
            columns: ["organization_id", "work_site_id"]
            isOneToOne: false
            referencedRelation: "work_sites"
            referencedColumns: ["organization_id", "id"]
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
          organization_id: string
          recebimento_confirmado: boolean
          recebimento_data: string | null
          recebimento_ip: string | null
          referencia: string | null
          tipo: string
          titulo: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          descricao?: string | null
          employee_id: string
          file_name?: string | null
          file_url?: string | null
          id?: string
          organization_id: string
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
          organization_id?: string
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
          {
            foreignKeyName: "employee_documents_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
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
          organization_id: string
          tipo: string
        }
        ComputedFields: never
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
          organization_id: string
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
          organization_id?: string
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
          {
            foreignKeyName: "employee_leaves_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      employee_portal_credentials: {
        Row: {
          created_at: string
          employee_id: string
          failed_attempts: number
          locked_until: string | null
          must_change_password: boolean
          organization_id: string
          password_hash: string
          password_updated_at: string
          password_updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          employee_id: string
          failed_attempts?: number
          locked_until?: string | null
          must_change_password?: boolean
          organization_id: string
          password_hash: string
          password_updated_at?: string
          password_updated_by?: string | null
        }
        Update: {
          created_at?: string
          employee_id?: string
          failed_attempts?: number
          locked_until?: string | null
          must_change_password?: boolean
          organization_id?: string
          password_hash?: string
          password_updated_at?: string
          password_updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "employee_portal_credentials_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: true
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_portal_credentials_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      employee_portal_sessions: {
        Row: {
          created_at: string
          employee_id: string
          expires_at: string
          id: string
          ip: string | null
          last_seen_at: string
          organization_id: string
          revoked_at: string | null
          token_hash: string
          user_agent: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          employee_id: string
          expires_at: string
          id?: string
          ip?: string | null
          last_seen_at?: string
          organization_id: string
          revoked_at?: string | null
          token_hash: string
          user_agent?: string | null
        }
        Update: {
          created_at?: string
          employee_id?: string
          expires_at?: string
          id?: string
          ip?: string | null
          last_seen_at?: string
          organization_id?: string
          revoked_at?: string | null
          token_hash?: string
          user_agent?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "employee_portal_sessions_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_portal_sessions_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      employee_schedule_assignments: {
        Row: {
          cancellation_reason: string | null
          cancelled_at: string | null
          created_at: string
          created_by: string | null
          employee_id: string
          id: string
          organization_id: string
          reason: string
          schedule_id: string
          status: string
          updated_at: string
          valid_from: string
          valid_to: string | null
        }
        ComputedFields: never
        Insert: {
          cancellation_reason?: string | null
          cancelled_at?: string | null
          created_at?: string
          created_by?: string | null
          employee_id: string
          id?: string
          organization_id: string
          reason: string
          schedule_id: string
          status?: string
          updated_at?: string
          valid_from: string
          valid_to?: string | null
        }
        Update: {
          cancellation_reason?: string | null
          cancelled_at?: string | null
          created_at?: string
          created_by?: string | null
          employee_id?: string
          id?: string
          organization_id?: string
          reason?: string
          schedule_id?: string
          status?: string
          updated_at?: string
          valid_from?: string
          valid_to?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "employee_schedule_assignments_organization_id_employee_id_fkey"
            columns: ["organization_id", "employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "employee_schedule_assignments_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_schedule_assignments_organization_id_schedule_id_fkey"
            columns: ["organization_id", "schedule_id"]
            isOneToOne: false
            referencedRelation: "schedules"
            referencedColumns: ["organization_id", "id"]
          },
        ]
      }
      employee_schedule_day_overrides: {
        Row: {
          cancellation_reason: string | null
          cancelled_at: string | null
          created_at: string
          created_by: string | null
          employee_id: string
          id: string
          is_day_off: boolean
          organization_id: string
          reason: string
          schedule_id: string | null
          status: string
          updated_at: string
          work_date: string
        }
        ComputedFields: never
        Insert: {
          cancellation_reason?: string | null
          cancelled_at?: string | null
          created_at?: string
          created_by?: string | null
          employee_id: string
          id?: string
          is_day_off?: boolean
          organization_id: string
          reason: string
          schedule_id?: string | null
          status?: string
          updated_at?: string
          work_date: string
        }
        Update: {
          cancellation_reason?: string | null
          cancelled_at?: string | null
          created_at?: string
          created_by?: string | null
          employee_id?: string
          id?: string
          is_day_off?: boolean
          organization_id?: string
          reason?: string
          schedule_id?: string | null
          status?: string
          updated_at?: string
          work_date?: string
        }
        Relationships: [
          {
            foreignKeyName: "employee_schedule_day_override_organization_id_employee_id_fkey"
            columns: ["organization_id", "employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "employee_schedule_day_override_organization_id_schedule_id_fkey"
            columns: ["organization_id", "schedule_id"]
            isOneToOne: false
            referencedRelation: "schedules"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "employee_schedule_day_overrides_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      employee_employment_history: {
        Row: { id: string; organization_id: string; employee_id: string; empresa_id: string; matricula: string; data_admissao: string | null; data_demissao: string | null; motivo_demissao: string | null; ativo: boolean; source: string; recorded_at: string; recorded_by: string | null }
        Insert: never
        Update: never
        Relationships: []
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
          biometric_requested: boolean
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
          organization_id: string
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
        ComputedFields: never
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
          biometric_requested?: boolean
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
          organization_id: string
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
          biometric_requested?: boolean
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
          organization_id?: string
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
          {
            foreignKeyName: "employees_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      escalas_mensais: {
        Row: {
          ano: number
          created_at: string
          dias: NonNullable<Json>
          employee_id: string
          horario_id: string
          id: string
          mes: number
          organization_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          ano: number
          created_at?: string
          dias: NonNullable<Json>
          employee_id: string
          horario_id: string
          id?: string
          mes: number
          organization_id: string
          updated_at?: string
        }
        Update: {
          ano?: number
          created_at?: string
          dias?: NonNullable<Json>
          employee_id?: string
          horario_id?: string
          id?: string
          mes?: number
          organization_id?: string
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
          {
            foreignKeyName: "escalas_mensais_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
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
          organization_id: string | null
          periodo_fim: string | null
          periodo_inicio: string | null
          tipo: string
          usuario_email: string | null
          usuario_id: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          empresa_id?: string | null
          hash_arquivo?: string | null
          id?: string
          organization_id?: string | null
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
          organization_id?: string | null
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
          {
            foreignKeyName: "export_logs_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      extra_config: {
        Row: {
          config: NonNullable<Json>
          empresa_id: string | null
          id: string
          organization_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          config: NonNullable<Json>
          empresa_id?: string | null
          id?: string
          organization_id: string
          updated_at?: string
        }
        Update: {
          config?: NonNullable<Json>
          empresa_id?: string | null
          id?: string
          organization_id?: string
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
          {
            foreignKeyName: "extra_config_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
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
          organization_id: string
        }
        ComputedFields: never
        Insert: {
          cbo?: string | null
          codigo: number
          created_at?: string
          descricao: string
          empresa_id?: string | null
          id?: string
          organization_id: string
        }
        Update: {
          cbo?: string | null
          codigo?: number
          created_at?: string
          descricao?: string
          empresa_id?: string | null
          id?: string
          organization_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "funcoes_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "funcoes_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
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
          organization_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          data: string
          descricao: string
          empresa_id?: string | null
          id?: string
          organization_id: string
        }
        Update: {
          created_at?: string
          data?: string
          descricao?: string
          empresa_id?: string | null
          id?: string
          organization_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "holidays_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "holidays_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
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
          organization_id: string
          status: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          data_fim: string
          data_inicio: string
          funcionario: string
          funcionario_id: string
          id?: string
          motivo: string
          observacao?: string | null
          organization_id: string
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
          organization_id?: string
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
          {
            foreignKeyName: "justificativas_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      kiosk_devices: {
        Row: {
          allowed_origins: string[]
          company_id: string | null
          created_at: string
          created_by: string | null
          id: string
          last_seen_at: string | null
          name: string
          organization_id: string
          public_id: string
          secret_hash: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          allowed_origins?: string[]
          company_id?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          last_seen_at?: string | null
          name: string
          organization_id: string
          public_id?: string
          secret_hash: string
          status?: string
          updated_at?: string
        }
        Update: {
          allowed_origins?: string[]
          company_id?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          last_seen_at?: string | null
          name?: string
          organization_id?: string
          public_id?: string
          secret_hash?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "kiosk_devices_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "kiosk_devices_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      notification_outbox: {
        Row: {
          attempts: number
          channel: string
          created_at: string
          id: string
          last_error: string | null
          next_attempt_at: string
          organization_id: string
          payload: NonNullable<Json>
          recipient: string
          sent_at: string | null
          status: string
          template: string
        }
        ComputedFields: never
        Insert: {
          attempts?: number
          channel: string
          created_at?: string
          id?: string
          last_error?: string | null
          next_attempt_at?: string
          organization_id: string
          payload?: NonNullable<Json>
          recipient: string
          sent_at?: string | null
          status?: string
          template: string
        }
        Update: {
          attempts?: number
          channel?: string
          created_at?: string
          id?: string
          last_error?: string | null
          next_attempt_at?: string
          organization_id?: string
          payload?: NonNullable<Json>
          recipient?: string
          sent_at?: string | null
          status?: string
          template?: string
        }
        Relationships: [
          {
            foreignKeyName: "notification_outbox_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      occurrence_acknowledgments: {
        Row: {
          acknowledged_at: string
          employee_id: string
          id: string
          ip: string | null
          occurrence_id: string
          organization_id: string
          payload: NonNullable<Json>
          payload_hash: string
        }
        ComputedFields: never
        Insert: {
          acknowledged_at?: string
          employee_id: string
          id?: string
          ip?: string | null
          occurrence_id: string
          organization_id: string
          payload: NonNullable<Json>
          payload_hash: string
        }
        Update: {
          acknowledged_at?: string
          employee_id?: string
          id?: string
          ip?: string | null
          occurrence_id?: string
          organization_id?: string
          payload?: NonNullable<Json>
          payload_hash?: string
        }
        Relationships: [
          {
            foreignKeyName: "occurrence_acknowledgments_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "occurrence_acknowledgments_occurrence_id_fkey"
            columns: ["occurrence_id"]
            isOneToOne: false
            referencedRelation: "attendance_occurrences"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "occurrence_acknowledgments_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      organization_memberships: {
        Row: {
          ativo: boolean
          created_at: string
          id: string
          invited_by: string | null
          organization_id: string
          role: Database["public"]["Enums"]["organization_role"]
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          ativo?: boolean
          created_at?: string
          id?: string
          invited_by?: string | null
          organization_id: string
          role?: Database["public"]["Enums"]["organization_role"]
          updated_at?: string
          user_id: string
        }
        Update: {
          ativo?: boolean
          created_at?: string
          id?: string
          invited_by?: string | null
          organization_id?: string
          role?: Database["public"]["Enums"]["organization_role"]
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "organization_memberships_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      organization_subscriptions: {
        Row: {
          billing_customer_id: string | null
          created_at: string
          current_period_ends_at: string | null
          employee_limit: number
          features: NonNullable<Json>
          organization_id: string
          plan: string
          status: string
          trial_ends_at: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          billing_customer_id?: string | null
          created_at?: string
          current_period_ends_at?: string | null
          employee_limit?: number
          features?: NonNullable<Json>
          organization_id: string
          plan?: string
          status?: string
          trial_ends_at?: string | null
          updated_at?: string
        }
        Update: {
          billing_customer_id?: string | null
          created_at?: string
          current_period_ends_at?: string | null
          employee_limit?: number
          features?: NonNullable<Json>
          organization_id?: string
          plan?: string
          status?: string
          trial_ends_at?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "organization_subscriptions_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: true
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      organizations: {
        Row: {
          created_at: string
          id: string
          nome: string
          slug: string
          status: string
          timezone: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          nome: string
          slug: string
          status?: string
          timezone?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          nome?: string
          slug?: string
          status?: string
          timezone?: string
          updated_at?: string
        }
        Relationships: []
      }
      period_closures: {
        Row: {
          closed_at: string
          closed_by: string
          company_id: string | null
          ends_on: string
          id: string
          organization_id: string
          reopen_reason: string | null
          reopened_at: string | null
          reopened_by: string | null
          rules_snapshot: NonNullable<Json>
          snapshot: NonNullable<Json>
          snapshot_hash: string
          starts_on: string
          status: string
        }
        ComputedFields: never
        Insert: {
          closed_at?: string
          closed_by: string
          company_id?: string | null
          ends_on: string
          id?: string
          organization_id: string
          reopen_reason?: string | null
          reopened_at?: string | null
          reopened_by?: string | null
          rules_snapshot?: NonNullable<Json>
          snapshot: NonNullable<Json>
          snapshot_hash: string
          starts_on: string
          status?: string
        }
        Update: {
          closed_at?: string
          closed_by?: string
          company_id?: string | null
          ends_on?: string
          id?: string
          organization_id?: string
          reopen_reason?: string | null
          reopened_at?: string | null
          reopened_by?: string | null
          rules_snapshot?: NonNullable<Json>
          snapshot?: NonNullable<Json>
          snapshot_hash?: string
          starts_on?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "period_closures_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "period_closures_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      platform_administrators: {
        Row: {
          created_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          user_id?: string
        }
        Relationships: []
      }
      portal_login_attempts: {
        Row: {
          attempted_at: string
          id: string
          identifier_hash: string
          source_ip: string | null
          succeeded: boolean
        }
        ComputedFields: never
        Insert: {
          attempted_at?: string
          id?: string
          identifier_hash: string
          source_ip?: string | null
          succeeded?: boolean
        }
        Update: {
          attempted_at?: string
          id?: string
          identifier_hash?: string
          source_ip?: string | null
          succeeded?: boolean
        }
        Relationships: []
      }
      privacy_requests: {
        Row: {
          completed_at: string | null
          created_at: string
          created_by: string | null
          details: NonNullable<Json>
          due_at: string | null
          employee_id: string | null
          id: string
          organization_id: string
          request_type: string
          status: string
        }
        ComputedFields: never
        Insert: {
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          details?: NonNullable<Json>
          due_at?: string | null
          employee_id?: string | null
          id?: string
          organization_id: string
          request_type: string
          status?: string
        }
        Update: {
          completed_at?: string | null
          created_at?: string
          created_by?: string | null
          details?: NonNullable<Json>
          due_at?: string | null
          employee_id?: string | null
          id?: string
          organization_id?: string
          request_type?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "privacy_requests_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "privacy_requests_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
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
        ComputedFields: never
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
      projects: {
        Row: {
          active: boolean
          code: string
          company_id: string | null
          created_at: string
          customer_id: string | null
          ends_on: string | null
          id: string
          name: string
          organization_id: string
          starts_on: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          code: string
          company_id?: string | null
          created_at?: string
          customer_id?: string | null
          ends_on?: string | null
          id?: string
          name: string
          organization_id: string
          starts_on?: string | null
          updated_at?: string
        }
        Update: {
          active?: boolean
          code?: string
          company_id?: string | null
          created_at?: string
          customer_id?: string | null
          ends_on?: string | null
          id?: string
          name?: string
          organization_id?: string
          starts_on?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "projects_organization_id_company_id_fkey"
            columns: ["organization_id", "company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "projects_organization_id_customer_id_fkey"
            columns: ["organization_id", "customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "projects_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      punch_cancellations: {
        Row: {
          cancelled_by: string
          created_at: string
          id: string
          organization_id: string
          punch_id: string
          reason: string
        }
        ComputedFields: never
        Insert: {
          cancelled_by: string
          created_at?: string
          id?: string
          organization_id: string
          punch_id: string
          reason: string
        }
        Update: {
          cancelled_by?: string
          created_at?: string
          id?: string
          organization_id?: string
          punch_id?: string
          reason?: string
        }
        Relationships: [
          {
            foreignKeyName: "punch_cancellations_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "punch_cancellations_punch_id_fkey"
            columns: ["punch_id"]
            isOneToOne: true
            referencedRelation: "punches"
            referencedColumns: ["id"]
          },
        ]
      }
      punch_receipts: {
        Row: {
          created_at: string
          id: string
          organization_id: string
          payload: NonNullable<Json>
          payload_hash: string
          punch_id: string
          receipt_number: string
          server_signature: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          organization_id: string
          payload: NonNullable<Json>
          payload_hash: string
          punch_id: string
          receipt_number: string
          server_signature: string
        }
        Update: {
          created_at?: string
          id?: string
          organization_id?: string
          payload?: NonNullable<Json>
          payload_hash?: string
          punch_id?: string
          receipt_number?: string
          server_signature?: string
        }
        Relationships: [
          {
            foreignKeyName: "punch_receipts_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "punch_receipts_punch_id_fkey"
            columns: ["punch_id"]
            isOneToOne: true
            referencedRelation: "punches"
            referencedColumns: ["id"]
          },
        ]
      }
      punches: {
        Row: {
          biometric_proof: Json | null
          cancelado_em: string | null
          cancelado_por: string | null
          created_at: string
          device_id: string | null
          employee_id: string
          empresa_id: string
          foto_base64: string | null
          hash: string
          hash_anterior: string | null
          id: string
          idempotency_key: string | null
          integrity_version: number
          lat: number | null
          lng: number | null
          locked: boolean
          locked_at: string | null
          motivo_cancelamento: string | null
          nsr: number
          organization_id: string
          outside_operation_window: boolean
          received_at: string
          source: string
          status: string
          synced: boolean
          timestamp: string
          type: string
        }
        ComputedFields: never
        Insert: {
          biometric_proof?: Json | null
          cancelado_em?: string | null
          cancelado_por?: string | null
          created_at?: string
          device_id?: string | null
          employee_id: string
          empresa_id: string
          foto_base64?: string | null
          hash: string
          hash_anterior?: string | null
          id?: string
          idempotency_key?: string | null
          integrity_version?: number
          lat?: number | null
          lng?: number | null
          locked?: boolean
          locked_at?: string | null
          motivo_cancelamento?: string | null
          nsr?: number
          organization_id: string
          outside_operation_window?: boolean
          received_at?: string
          source?: string
          status?: string
          synced?: boolean
          timestamp: string
          type: string
        }
        Update: {
          biometric_proof?: Json | null
          cancelado_em?: string | null
          cancelado_por?: string | null
          created_at?: string
          device_id?: string | null
          employee_id?: string
          empresa_id?: string
          foto_base64?: string | null
          hash?: string
          hash_anterior?: string | null
          id?: string
          idempotency_key?: string | null
          integrity_version?: number
          lat?: number | null
          lng?: number | null
          locked?: boolean
          locked_at?: string | null
          motivo_cancelamento?: string | null
          nsr?: number
          organization_id?: string
          outside_operation_window?: boolean
          received_at?: string
          source?: string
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
          {
            foreignKeyName: "punches_empresa_id_fkey"
            columns: ["empresa_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "punches_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      schedule_versions: {
        Row: {
          created_at: string
          created_by: string | null
          id: string
          organization_id: string
          rules: NonNullable<Json>
          schedule_id: string
          timezone: string
          valid_from: string
          valid_to: string | null
          workday_cutoff: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          created_by?: string | null
          id?: string
          organization_id: string
          rules?: NonNullable<Json>
          schedule_id: string
          timezone?: string
          valid_from: string
          valid_to?: string | null
          workday_cutoff?: string
        }
        Update: {
          created_at?: string
          created_by?: string | null
          id?: string
          organization_id?: string
          rules?: NonNullable<Json>
          schedule_id?: string
          timezone?: string
          valid_from?: string
          valid_to?: string | null
          workday_cutoff?: string
        }
        Relationships: [
          {
            foreignKeyName: "schedule_versions_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "schedule_versions_schedule_id_fkey"
            columns: ["schedule_id"]
            isOneToOne: false
            referencedRelation: "schedules"
            referencedColumns: ["id"]
          },
        ]
      }
      schedules: {
        Row: {
          config: NonNullable<Json>
          created_at: string
          desativado: boolean
          descricao: string
          empresa_id: string | null
          horas_extras_config: Json | null
          id: string
          numero: string
          organization_id: string
          tipo: string
        }
        ComputedFields: never
        Insert: {
          config: NonNullable<Json>
          created_at?: string
          desativado?: boolean
          descricao: string
          empresa_id?: string | null
          horas_extras_config?: Json | null
          id?: string
          numero: string
          organization_id: string
          tipo: string
        }
        Update: {
          config?: NonNullable<Json>
          created_at?: string
          desativado?: boolean
          descricao?: string
          empresa_id?: string | null
          horas_extras_config?: Json | null
          id?: string
          numero?: string
          organization_id?: string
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
          {
            foreignKeyName: "schedules_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
      timecard_edits: {
        Row: {
          employee_id: string
          flag_overrides: NonNullable<Json>
          id: string
          justificativas: NonNullable<Json>
          manual_edits: NonNullable<Json>
          month: number
          organization_id: string
          updated_at: string
          year: number
        }
        ComputedFields: never
        Insert: {
          employee_id: string
          flag_overrides?: NonNullable<Json>
          id?: string
          justificativas?: NonNullable<Json>
          manual_edits?: NonNullable<Json>
          month: number
          organization_id: string
          updated_at?: string
          year: number
        }
        Update: {
          employee_id?: string
          flag_overrides?: NonNullable<Json>
          id?: string
          justificativas?: NonNullable<Json>
          manual_edits?: NonNullable<Json>
          month?: number
          organization_id?: string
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
          {
            foreignKeyName: "timecard_edits_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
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
        ComputedFields: never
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
      work_sites: {
        Row: {
          active: boolean
          address: string | null
          company_id: string | null
          created_at: string
          id: string
          latitude: number | null
          longitude: number | null
          name: string
          organization_id: string
          radius_meters: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          address?: string | null
          company_id?: string | null
          created_at?: string
          id?: string
          latitude?: number | null
          longitude?: number | null
          name: string
          organization_id: string
          radius_meters?: number
          updated_at?: string
        }
        Update: {
          active?: boolean
          address?: string | null
          company_id?: string | null
          created_at?: string
          id?: string
          latitude?: number | null
          longitude?: number | null
          name?: string
          organization_id?: string
          radius_meters?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "work_sites_organization_id_company_id_fkey"
            columns: ["organization_id", "company_id"]
            isOneToOne: false
            referencedRelation: "companies"
            referencedColumns: ["organization_id", "id"]
          },
          {
            foreignKeyName: "work_sites_organization_id_fkey"
            columns: ["organization_id"]
            isOneToOne: false
            referencedRelation: "organizations"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      compare_and_set_company_rep_config: {
        Args: {
          p_organization_id: string
          p_company_id: string
          p_expected: Json
          p_expected_is_sql_null: boolean
          p_next: Json
        }
        Returns: { rep_config: Json }[]
      }
      master_invoice_management: {
        Args: { p_action: string; p_payload?: Json }
        Returns: Json
      }
      master_record_management: {
        Args: { p_action: string; p_payload?: Json }
        Returns: Json
      }
      master_change_customer_plan: {
        Args: { p_org: string; p_version: string; p_amount: number; p_starts: string; p_expected: string | null; p_reason: string; p_request: string }
        Returns: Json
      }
      master_customer_diagnostics: {
        Args: { p_organization_id: string }
        Returns: Json
      }
      master_adjust_trial: {
        Args: { p_organization_id: string; p_ends_on: string; p_expected_ends_at: string | null; p_reason: string }
        Returns: Json
      }
      master_activate_subscription: {
        Args: { p_organization_id: string; p_reason: string }
        Returns: Json
      }
      master_lead_edit: {
        Args: { p_payload: Json }
        Returns: Json
      }
      master_customer_plan_names: {
        Args: { p_organization_ids: string[] }
        Returns: Json
      }
      master_plan_catalog: {
        Args: { p_action: string; p_payload?: Json }
        Returns: Json
      }
      client_capacity: {
        Args: { p_organization_id: string }
        Returns: Json
      }
      client_gateway_links: {
        Args: { p_organization_id: string }
        Returns: Json
      }
      master_capacity: {
        Args: { p_action: string; p_payload?: Json }
        Returns: Json
      }
      master_gateway: {
        Args: { p_action: string; p_payload?: Json }
        Returns: Json
      }
      master_commercial_manage: {
        Args: { p_action: string; p_payload?: Json }
        Returns: Json
      }
      master_commercial: {
        Args: { p_action: string; p_payload?: Json }
        Returns: Json
      }
      master_automation: {
        Args: { p_action: string; p_payload?: Json }
        Returns: Json
      }
      master_alerts: {
        Args: { p_action: string; p_payload?: Json }
        Returns: Json
      }
      master_resources: {
        Args: { p_action: string; p_payload?: Json }
        Returns: Json
      }
      client_subscription: {
        Args: { p_action: string; p_organization_id: string; p_payload?: Json }
        Returns: Json
      }
      master_saas: {
        Args: { p_action: string; p_payload?: Json }
        Returns: Json
      }
      assign_employee_schedule: {
        Args: {
          p_employee_id: string
          p_organization_id: string
          p_reason: string
          p_schedule_id: string
          p_valid_from: string
          p_valid_to: string
        }
        Returns: {
          cancellation_reason: string | null
          cancelled_at: string | null
          created_at: string
          created_by: string | null
          employee_id: string
          id: string
          organization_id: string
          reason: string
          schedule_id: string
          status: string
          updated_at: string
          valid_from: string
          valid_to: string | null
        }
        SetofOptions: {
          from: "*"
          to: "employee_schedule_assignments"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      can_manage_organization: {
        Args: { p_organization_id: string }
        Returns: boolean
      }
      can_view_user_role: { Args: { p_user_id: string }; Returns: boolean }
      close_period_secure: {
        Args: {
          p_actor: string
          p_company_id: string
          p_ends_on: string
          p_organization_id: string
          p_rules_snapshot: Json
          p_snapshot: Json
          p_snapshot_hash: string
          p_starts_on: string
        }
        Returns: Json
      }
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
      initialize_organization: {
        Args: {
          p_document: string
          p_document_type: string
          p_organization_name: string
          p_responsible_name: string
        }
        Returns: string
      }
      is_active_auth_session: {
        Args: { p_session_id: string }
        Returns: boolean
      }
      is_organization_member: {
        Args: { p_organization_id: string }
        Returns: boolean
      }
      is_own_employee_record: {
        Args: { p_employee_id: string; p_organization_id: string }
        Returns: boolean
      }
      is_platform_administrator: {
        Args: Record<PropertyKey, never>
        Returns: boolean
      }
      record_audit_event: {
        Args: {
          p_action: string
          p_details?: Json
          p_entity_id: string
          p_entity_type: string
          p_organization_id: string
        }
        Returns: string
      }
      record_punch_secure: {
        Args: {
          p_biometric_proof?: Json
          p_device_id: string
          p_employee_id: string
          p_idempotency_key: string
          p_lat: number
          p_lng: number
          p_organization_id: string
          p_source: string
          p_timestamp: string
          p_type: string
        }
        Returns: Json
      }
      record_verified_punch: {
        Args: {
          p_biometric_session_id?: string
          p_device_id: string
          p_employee_id: string
          p_idempotency_key: string
          p_lat: number
          p_lng: number
          p_organization_id: string
          p_source: string
          p_timestamp: string
          p_type: string
        }
        Returns: Json
      }
      reopen_period_secure: {
        Args: {
          p_actor: string
          p_closure_id: string
          p_organization_id: string
          p_reason: string
        }
        Returns: Json
      }
      safe_uuid: { Args: { value: string }; Returns: string }
      shares_organization_with: {
        Args: { p_user_id: string }
        Returns: boolean
      }
    }
    Enums: {
      app_role: "admin" | "gestor" | "operador"
      organization_role: "owner" | "admin" | "manager" | "operator" | "auditor"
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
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
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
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
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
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
      organization_role: ["owner", "admin", "manager", "operator", "auditor"],
    },
  },
} as const
