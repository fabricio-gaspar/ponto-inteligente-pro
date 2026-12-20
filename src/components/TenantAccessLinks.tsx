import React, { useState } from 'react';
import { Copy, ExternalLink, MonitorSmartphone, ShieldCheck } from 'lucide-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { tenantUrl, validTenantSlug } from '@/services/tenantLinks';
import { validPublicTenantSlug } from '@/services/tenantHostname';
import { supabase } from '@/integrations/supabase/client';
import './tenant-access.css';

type DomainSettings = { slug: string; domain_slug: string | null; display_name: string | null };
async function domainSettings(id: string, save = false, domain: string | null = null, name: string | null = null) {
  const rpc = supabase.rpc.bind(supabase) as unknown as (
    fn: string, args: Record<string, unknown>
  ) => Promise<{ data: DomainSettings | null; error: { message: string } | null }>;
  const { data, error } = await rpc('master_tenant_domain', {
    p_organization_id: id, p_save: save, p_domain_slug: domain, p_display_name: name,
  });
  if (error || !data) throw new Error(error?.message || 'Configuração indisponível.');
  return data;
}

export function TenantAccessLinks({ slug, organizationId, canEdit = false }: {
  slug: string; organizationId?: string; canEdit?: boolean;
}) {
  const client = useQueryClient();
  const [message, setMessage] = useState('');
  const [editing, setEditing] = useState(false);
  const [domain, setDomain] = useState('');
  const [name, setName] = useState('');
  const settings = useQuery({ queryKey: ['tenant-domain', organizationId], queryFn: () => domainSettings(organizationId!), enabled: Boolean(organizationId) });
  const save = useMutation({
    mutationFn: () => domainSettings(organizationId!, true, domain.trim() || null, name.trim() || null),
    onSuccess: () => {
      setEditing(false); setMessage('Endereço e nome comercial salvos.');
      void client.invalidateQueries({ queryKey: ['tenant-domain', organizationId] });
    },
    onError: (error: Error) => setMessage(error.message),
  });
  if (organizationId && settings.isLoading) return <p role="status">Carregando endereços...</p>;
  if (settings.error) return <p role="alert">Não foi possível consultar o endereço da empresa.</p>;
  const hostLabel = window.location.hostname.endsWith('.wfponto.com.br') ? window.location.hostname.split('.')[0] : null;
  const label = settings.data?.domain_slug || (!organizationId && hostLabel ? hostLabel : slug);
  if (!validTenantSlug(label) || !validPublicTenantSlug(label)) return <p role="alert">Defina um endereço válido para esta empresa.</p>;
  const links = [
    { name: 'Painel da empresa', hint: 'Para gestores e pessoas autorizadas', icon: ShieldCheck, href: tenantUrl(label, 'gestao') },
    { name: 'Quiosque', hint: 'Para o aparelho vinculado à empresa', icon: MonitorSmartphone, href: tenantUrl(label, 'quiosque') },
  ];
  async function copy(value: string, title: string) {
    try { await navigator.clipboard.writeText(value); setMessage(`Endereço de ${title.toLowerCase()} copiado.`); }
    catch { setMessage('Não foi possível copiar. Selecione e copie o endereço.'); }
  }
  return <div className="tenant-access">
    <div className="tenant-access__intro"><h3>Endereços de acesso</h3><p>Cada acesso exige as permissões correspondentes.</p></div>
    <div className="tenant-access__items">{links.map(({name: title,hint,icon:Icon,href}) => <section className="tenant-access__item" key={title}>
      <span className="tenant-access__icon"><Icon size={19}/></span><div className="tenant-access__body"><strong>{title}</strong><span>{hint}</span><input aria-label={`Endereço de ${title.toLowerCase()}`} readOnly value={href} onFocus={event=>event.currentTarget.select()}/></div>
      <div className="tenant-access__actions"><button type="button" onClick={()=>void copy(href,title)}><Copy size={16}/> Copiar</button><a href={href} target="_blank" rel="noreferrer"><ExternalLink size={16}/> Abrir</a></div>
    </section>)}</div>
    {canEdit && <button type="button" className="master-button master-button--secondary" onClick={() => {
      setDomain(settings.data?.domain_slug || slug); setName(settings.data?.display_name || ''); setEditing(!editing);
    }}>Configurar endereço e nome comercial</button>}
    {editing && <form className="master-form" onSubmit={e => { e.preventDefault(); save.mutate(); }}>
      <label htmlFor="tenant-domain">Subdomínio</label><input id="tenant-domain" required maxLength={54} pattern="[a-z0-9]+(-[a-z0-9]+)*" value={domain} onChange={e=>setDomain(e.target.value.toLowerCase())}/>
      <small>{domain}.wfponto.com.br</small>
      <label htmlFor="tenant-display-name">Nome comercial exibido</label><input id="tenant-display-name" maxLength={120} value={name} onChange={e=>setName(e.target.value)}/>
      <button type="submit" className="master-button master-button--primary" disabled={save.isPending || !validPublicTenantSlug(domain)}>Salvar</button>
    </form>}
    <p role="status" className="tenant-access__status">{message}</p>
  </div>;
}
