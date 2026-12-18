import React, { useState } from 'react';
import { Copy, ExternalLink, MonitorSmartphone, ShieldCheck } from 'lucide-react';
import { tenantUrl, validTenantSlug } from '@/services/tenantLinks';
import './tenant-access.css';

export function TenantAccessLinks({ slug }: { slug: string }) {
  const [message, setMessage] = useState('');
  if (!validTenantSlug(slug)) return <p role="alert">Os endereços desta empresa ainda não estão disponíveis. Verifique o identificador no cadastro.</p>;
  const links = [
    { name: 'Painel da empresa', hint: 'Para gestores e pessoas autorizadas', icon: ShieldCheck, href: tenantUrl(slug, 'gestao') },
    { name: 'Quiosque', hint: 'Para o aparelho vinculado à empresa', icon: MonitorSmartphone, href: tenantUrl(slug, 'quiosque') },
  ];
  async function copy(value: string, name: string) {
    try { await navigator.clipboard.writeText(value); setMessage(`Endereço de ${name.toLowerCase()} copiado.`); }
    catch { setMessage('Não foi possível copiar. Selecione e copie o endereço.'); }
  }
  return <div className="tenant-access">
    <div className="tenant-access__intro"><h3>Endereços de acesso</h3><p>Cada acesso exige as permissões correspondentes. O quiosque precisa ser vinculado ao aparelho.</p></div>
    <div className="tenant-access__items">{links.map(({name,hint,icon:Icon,href}) => <section className="tenant-access__item" key={name}>
      <span className="tenant-access__icon"><Icon size={19}/></span><div className="tenant-access__body"><strong>{name}</strong><span>{hint}</span><input aria-label={`Endereço de ${name.toLowerCase()}`} readOnly value={href} onFocus={event=>event.currentTarget.select()}/></div>
      <div className="tenant-access__actions"><button type="button" aria-label={`Copiar endereço de ${name.toLowerCase()}`} onClick={()=>void copy(href,name)}><Copy size={16}/> Copiar</button><a href={href} target="_blank" rel="noreferrer" aria-label={`Abrir ${name.toLowerCase()} em nova aba`}><ExternalLink size={16}/> Abrir</a></div>
    </section>)}</div><p role="status" className="tenant-access__status">{message}</p>
  </div>;
}
