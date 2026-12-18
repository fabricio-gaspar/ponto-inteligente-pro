import { describe, expect, it } from 'vitest';
import { employeeStatus } from '@/services/employeeStatus';

describe('classificação do funcionário', () => {
  it('distingue ativos, desligados e inativos sem desligamento', () => {
    expect(employeeStatus({ ativo: true, data_demissao: null })).toBe('ativo');
    expect(employeeStatus({ ativo: false, data_demissao: '2026-01-01' })).toBe('desligado');
    expect(employeeStatus({ ativo: false, data_demissao: null })).toBe('inativo');
  });
  it('classifica registro legado contraditório pelo campo ativo', () => {
    expect(employeeStatus({ ativo: true, data_demissao: '2020-01-01' })).toBe('ativo');
  });
});
