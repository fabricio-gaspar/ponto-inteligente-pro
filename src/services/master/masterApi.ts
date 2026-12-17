import { supabase } from '@/integrations/supabase/client';
import type { Json } from '@/integrations/supabase/types';

export type MasterRole = 'owner' | 'admin' | 'finance' | 'sales' | 'support' | 'operations' | 'auditor' | 'viewer';
export interface MasterSession { user_id: string; role: MasterRole; name: string; permissions: string[] }
export interface MasterDashboard {
  organizations: number; active_organizations: number; active_subscriptions: number;
  trial_organizations: number; past_due_organizations: number; cancelled_subscriptions: number;
  companies: number; active_employees: number; kiosks: number; mrr_cents: number | null;
  receivable_cents: number | null; unpriced_organizations: number; costs_available: boolean;
  costs_month_cents: number | null;
}
export interface MasterCustomer {
  id: string; nome: string; slug: string; status: string; created_at: string;
  plan: string | null; subscription_status: string | null; employee_limit: number | null;
  employees: number; companies: number; onboarding_status: string; monthly_cents: number | null;
}
export interface MasterPlan {
  id: string; code: string; name: string; description: string; status: string;
  version_id: string | null; version: number | null; monthly_cents: number | null;
  employee_limit: number | null; created_at: string;
}
export interface MasterInvoice {
  id: string; organization_id: string; organization_name: string; description: string;
  amount_cents: number; paid_cents: number; balance_cents: number; due_on: string;
  status: string; created_at: string;
}
export interface MasterInvoiceDetail { id: string; organization_name: string; description: string; amount_cents: number; due_on: string; status: string; payments: MasterPayment[] }
export interface MasterPayment { id: string; amount_cents: number; paid_on: string; method: string; adjusted_cents: number; refundable_cents: number }
export interface MasterKiosk {
  id: string; name: string; status: string; connection_status: string;
  organization_name: string; company_name: string | null; last_seen_at: string | null;
}
export interface MasterAudit {
  id: string; action: string; entity_type: string; entity_id: string | null;
  actor_name: string | null; created_at: string;
}
export interface MasterStaff { user_id: string; display_name: string; email: string; role: MasterRole; active: boolean }
export interface MasterCompany {
  id:string; name:string; document_type:string; document:string; registration:string;
  address:string; district:string; city:string; postal_code:string; state:string; country:string;
  phone:string|null; fax:string|null; contact_email:string|null; cei:string|null; payroll_number:string|null; responsible_name:string; responsible_role:string; responsible_email:string|null; active:boolean;
}
export interface MasterCustomerDetail {
  id: string; name: string; slug: string; status: string; created_at: string; billing_email: string | null;
  onboarding_status: string; internal_notes: string; plan: string | null; subscription_status: string | null;
  employee_limit: number | null; trial_ends_at: string | null; employees: number; administrators: number;
  companies: MasterCompany[]; commercial_plan: string | null; commercial_version: number | null;
  monthly_cents: number | null; commercial_starts_on: string | null;
}
export interface MasterCost { id: string; organization_id: string | null; category: string; description: string; amount_cents: number; period_month: string; confidence: string; organization_name: string | null; updated_at: string }
export interface MasterProfitability { organization_id: string; organization_name: string; monthly_cents: number | null; cost_cents: number | null; margin_cents: number | null; cost_entries: number; estimated_entries: number }
export interface MasterLead { id: string; name: string; contact_email: string | null; stage: string; expected_employees: number | null; estimated_cents: number | null; notes: string; updated_at: string }
export interface MasterTicket { id: string; subject: string; description: string; priority: string; status: string; organization_name: string; visible_to_customer: boolean; updated_at: string }
export interface MasterTicketThread { id:string; subject:string; description:string; status:string; visible_to_customer:boolean; messages:{id:string;content:string;visibility:'public'|'internal';created_at:string;author_id:string}[] }
export interface MasterGatewayEvent { event_id: string; event_type: string; environment:string; processing_status: string; attempts:number; last_error:string|null; received_at: string }
export interface MasterClientRequest { id: string; kind: string; description: string; status: string; organization_name: string; created_at: string }
export interface MasterContract { id: string; title: string; organization_id: string; organization_name: string; created_at: string; version_id: string; version: number; status: string; content_hash: string; accepted_at: string | null }
export interface MasterContractDetail { id: string; contract_id: string; title: string; organization_name: string; version: number; content: string; content_hash: string; status: string; accepted_at: string | null }
export interface MasterCapacity { organization_id: string; employee_limit: number | null; active_count: number; enforced: boolean; plan_limit: number | null; available: number | null; excess: number | null }
export interface MasterGatewayCustomer { organization_id:string; organization_name:string; environment:'sandbox'|'production'; external_customer_id:string; linked_at:string }
export interface MasterGatewayCharge { id:string; environment:'sandbox'|'production'; external_payment_id:string|null; state:string; provider_status:string|null; invoice_url:string|null; created_at:string }
export interface MasterCoupon { id:string;code:string;name:string;kind:'percent'|'fixed';value:number;status:string;starts_on:string;ends_on:string|null;max_uses:number|null;max_per_organization:number;minimum_cents:number;eligible_plan_id:string|null;uses:number }
export interface MasterPartner { id:string;name:string;referral_code:string;contact_email:string|null;status:string;clients:number }
export interface MasterPartnerContract { id:string;partner_name:string;organization_name:string;kind:'percent'|'fixed';value:number;recurrence:string;starts_on:string;ends_on:string|null;status:string }
export interface MasterCommission { id:string;partner_name:string;organization_name:string;amount_cents:number;adjusted_cents:number;net_cents:number;status:string;created_at:string }
export interface MasterBillingSchedule { organization_id:string;organization_name:string;enabled:boolean;gateway_auto_issue:boolean;next_due:string;billing_day:number;lead_days:number;attempts:number;retry_after:string;last_error:string|null;updated_at:string;subscription_status:string;monthly_cents:number|null }
export interface MasterAutomationRun { id:string;kind:string;started_at:string;finished_at:string|null;processed:number;failed:number;status:string }
export interface MasterOperationalAlert { id:string;organization_name:string;kind:string;threshold:number|null;status:string;opened_at:string;last_seen_at:string }
export interface MasterAlertSettings { capacity_thresholds:number[];trial_warning_days:number }
export type MasterResource='employees'|'companies'|'members'|'kiosks'|'sites';
export interface MasterPlanResource {resource:MasterResource;limit:number|null;configured:boolean}
export interface MasterCustomerResource {resource:MasterResource;used:number;resource_limit:number|null;configured:boolean;enforced:boolean;plan_configured:boolean;plan_limit:number|null}
export interface MasterCustomerResources {items:MasterCustomerResource[];version_id:string|null;applied_version_id:string|null}
export interface MasterPage<T> { items: T[]; total: number; limit: number; offset: number }

/** The database checks the authenticated actor and permission on every action. */
export async function masterApi<T>(action: string, payload: Record<string, Json | undefined> = {}): Promise<T> {
  const { data, error } = await supabase.rpc('master_saas', { p_action: action, p_payload: payload });
  if (error) throw new Error(error.message || 'Não foi possível concluir a operação.');
  return data as T;
}

export async function capacityApi<T>(action: string, payload: Record<string, Json | undefined> = {}): Promise<T> {
  const { data, error } = await supabase.rpc('master_capacity', { p_action: action, p_payload: payload });
  if (error) throw new Error(error.message || 'Não foi possível consultar os limites.');
  return data as T;
}

export async function editMasterLead(payload: Record<string, Json | undefined>): Promise<void> {
  const { error } = await supabase.rpc('master_lead_edit', { p_payload: payload });
  if (error) throw new Error(error.message || 'Não foi possível atualizar a oportunidade.');
}

export async function customerPlanNames(ids: string[]): Promise<Record<string, string>> {
  const { data, error } = await supabase.rpc('master_customer_plan_names', { p_organization_ids: ids });
  if (error) throw new Error(error.message || 'Não foi possível consultar os planos.');
  return data as Record<string, string>;
}

export async function planCatalogApi<T>(action: string, payload: Record<string, Json | undefined> = {}): Promise<T> {
  const { data, error } = await supabase.rpc('master_plan_catalog', { p_action: action, p_payload: payload });
  if (error) throw new Error(error.message || 'Não foi possível atualizar os planos.');
  return data as T;
}

export async function gatewayApi<T>(action: string, payload: Record<string, Json | undefined> = {}): Promise<T> {
  const { data, error } = await supabase.rpc('master_gateway', { p_action: action, p_payload: payload });
  if (error) throw new Error(error.message || 'Não foi possível concluir a operação de cobrança.');
  return data as T;
}

export async function commercialManageApi<T>(action: string, payload: Record<string, Json | undefined> = {}): Promise<T> {
  const { data, error } = await supabase.rpc('master_commercial_manage', { p_action: action, p_payload: payload });
  if (error) throw new Error(error.message || 'Não foi possível atualizar o cadastro.');
  return data as T;
}

export async function masterRecordApi<T>(action: string, payload: Record<string, Json | undefined> = {}): Promise<T> {
  const { data, error } = await supabase.rpc('master_record_management', { p_action: action, p_payload: payload });
  if (error) throw new Error(error.message || 'Não foi possível atualizar o cadastro.');
  return data as T;
}

export async function masterInvoiceApi<T>(action: string, payload: Record<string, Json | undefined> = {}): Promise<T> {
  const { data, error } = await supabase.rpc('master_invoice_management', { p_action: action, p_payload: payload });
  if (error) throw new Error(error.message || 'Não foi possível atualizar a fatura.');
  return data as T;
}

export async function commercialApi<T>(action: string, payload: Record<string, Json | undefined> = {}): Promise<T> {
  const { data, error } = await supabase.rpc('master_commercial', { p_action: action, p_payload: payload });
  if (error) throw new Error(error.message || 'Não foi possível concluir a operação comercial.');
  return data as T;
}

export async function automationApi<T>(action: string, payload: Record<string, Json | undefined> = {}): Promise<T> {
  const { data, error } = await supabase.rpc('master_automation', { p_action: action, p_payload: payload });
  if (error) throw new Error(error.message || 'Não foi possível concluir a automação.');
  return data as T;
}

export async function alertsApi<T>(action: string, payload: Record<string, Json | undefined> = {}): Promise<T> {
  const { data, error } = await supabase.rpc('master_alerts', { p_action: action, p_payload: payload });
  if (error) throw new Error(error.message || 'Não foi possível consultar os alertas.');
  return data as T;
}

export async function resourcesApi<T>(action: string, payload: Record<string, Json | undefined> = {}): Promise<T> {
  const { data, error } = await supabase.rpc('master_resources', { p_action: action, p_payload: payload });
  if (error) throw new Error(error.message || 'Não foi possível concluir a configuração dos limites.');
  return data as T;
}

export function canMaster(session: MasterSession, permission: string): boolean {
  return session.permissions.includes('*') || session.permissions.includes(permission);
}

export function money(cents: number | null | undefined): string {
  if (cents == null) return 'Não informado';
  if (!Number.isSafeInteger(cents)) return 'Valor indisponível';
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(cents / 100);
}

/** Parse a user-entered BRL amount without using floating-point arithmetic. */
export function parseMoneyToCents(input: string): number | null {
  const value = input.trim().replace(/\s/g, '').replace(/^R\$/, '');
  if (!value) return null;
  const match = /^(\d{1,12})(?:[,.](\d{1,2}))?$/.exec(value);
  if (!match) return null;
  const result = Number(match[1]) * 100 + Number((match[2] || '').padEnd(2, '0'));
  return Number.isSafeInteger(result) ? result : null;
}

export function displayDate(value: string | null | undefined): string {
  if (!value) return 'Não informado';
  const date = value.length === 10 ? new Date(`${value}T12:00:00`) : new Date(value);
  return Number.isNaN(date.getTime()) ? 'Não informado' : date.toLocaleDateString('pt-BR');
}
