import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { TenantEntry } from '@/components/auth/TenantEntry';
import { tenantPath, tenantUrl, validTenantSlug } from '@/services/tenantLinks';

const state = vi.hoisted(() => ({ user: {} as object | null, orgs: [] as {id:string;slug:string;domain_slug?:string}[], active: 'a', switchOrg: vi.fn() }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ user: state.user, loading: false }) }));
vi.mock('@/contexts/OrganizationContext', () => ({ useOrganization: () => ({ organizations: state.orgs, activeOrganizationId: state.active, switchOrganization: state.switchOrg, loading: false, error: null }) }));
function Location() { const location = useLocation(); return <div>{location.pathname}{location.search}</div>; }
function show(path: string) { return render(<MemoryRouter initialEntries={[path]}><Routes><Route path="/empresa/:slug" element={<TenantEntry/>}/><Route path="*" element={<Location/>}/></Routes></MemoryRouter>); }

describe('endereços por empresa', () => {
  beforeEach(() => { state.user={}; state.orgs=[{id:'a',slug:'ceasa-embalagens'},{id:'b',slug:'segunda'}]; state.active='a'; state.switchOrg.mockReset(); });
  it('gera caminhos sem incluir credenciais e rejeita identificadores inválidos', () => {
    expect(tenantUrl('ceasa-embalagens','quiosque','https://ponto.exemplo')).toBe('https://ponto.exemplo/#/quiosque/ceasa-embalagens');
    expect(tenantPath('ceasa-embalagens','gestao')).toBe('/empresa/ceasa-embalagens');
    expect(validTenantSlug('../outra')).toBe(false);
    expect(()=>tenantPath('x/y','gestao')).toThrow();
  });
  it('mantém a empresa desejada ao solicitar o login', () => {
    state.user=null; show('/empresa/ceasa-embalagens');
    expect(screen.getByText('/auth?empresa=ceasa-embalagens')).toBeInTheDocument();
  });
  it('não abre a empresa solicitada quando não está entre os vínculos autorizados', () => {
    state.orgs=[{id:'a',slug:'ceasa-embalagens'}]; show('/empresa/outra');
    expect(screen.getByText('Acesso indisponível')).toBeInTheDocument();
    expect(state.switchOrg).not.toHaveBeenCalled();
  });
  it('reconhece o domínio público diferente do identificador interno entre os vínculos autorizados', () => {
    state.orgs=[{id:'a',slug:'ceasa-embalagens',domain_slug:'seasaembalagens'}];
    show('/empresa/seasaembalagens');
    expect(screen.getByText('/dashboard')).toBeInTheDocument();
    expect(state.switchOrg).not.toHaveBeenCalled();
  });
  it('só abre o painel após selecionar o vínculo autorizado', async () => {
    const view=show('/empresa/segunda');
    await waitFor(()=>expect(state.switchOrg).toHaveBeenCalledWith('b'));
    expect(screen.queryByText('/dashboard')).not.toBeInTheDocument();
    state.active='b';view.rerender(<MemoryRouter initialEntries={['/empresa/segunda']}><Routes><Route path="/empresa/:slug" element={<TenantEntry/>}/><Route path="*" element={<Location/>}/></Routes></MemoryRouter>);
    await waitFor(()=>expect(screen.getByText('/dashboard')).toBeInTheDocument());
  });
});
