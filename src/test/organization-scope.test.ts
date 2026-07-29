import { beforeEach, describe, expect, it } from 'vitest';
import {
  getActiveOrganizationId,
  organizationStorageKey,
  requireActiveOrganizationId,
  setActiveOrganizationId,
} from '@/services/organizationScope';

describe('isolamento da organização ativa', () => {
  beforeEach(() => localStorage.clear());

  it('mantém a seleção separada por usuário', () => {
    setActiveOrganizationId('org-a', 'user-a');
    setActiveOrganizationId('org-b', 'user-b');

    expect(getActiveOrganizationId('user-a')).toBe('org-a');
    expect(getActiveOrganizationId('user-b')).toBe('org-b');
  });

  it('gera chaves de cache segregadas por organização', () => {
    setActiveOrganizationId('org-a');
    expect(organizationStorageKey('offline-employees')).toBe('offline-employees:org-a');
  });

  it('recusa operações sem organização selecionada', () => {
    expect(() => requireActiveOrganizationId()).toThrow(
      'Nenhuma organização ativa foi selecionada.',
    );
  });
});
