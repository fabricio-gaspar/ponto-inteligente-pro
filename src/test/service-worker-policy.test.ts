import { describe, expect, it } from 'vitest';
import { allowApplicationWorker } from '@/services/serviceWorkerPolicy';
describe('atualização sem cache de preview', () => {
  it.each(['id-preview--project.lovable.app', 'preview-v2--project.lovable.app', 'project--id-dev.lovable.app', 'my.lovableproject.com', 'beta.lovable.dev'])('não registra em %s', host => {
    expect(allowApplicationWorker(host, '', false)).toBe(false);
  });
  it('preserva publicação e domínio próprio', () => {
    expect(allowApplicationWorker('anjolav-ponto.lovable.app', '', false)).toBe(true);
    expect(allowApplicationWorker('ponto.example.com', '', false)).toBe(true);
  });
  it('respeita preview incorporado e opção explícita de desligar', () => {
    expect(allowApplicationWorker('ponto.example.com', '', true)).toBe(false);
    expect(allowApplicationWorker('ponto.example.com', '?sw=off', false)).toBe(false);
  });
});