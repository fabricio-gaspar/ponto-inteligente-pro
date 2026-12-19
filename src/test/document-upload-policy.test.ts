import { expect, it } from 'vitest';
import { documentUploadExtension, MAX_DOCUMENT_BYTES } from '@/services/documentUploadPolicy';

it('limita tipos e tamanhos e usa uma extensão controlada', () => {
  expect(documentUploadExtension({ type: 'application/pdf', size: MAX_DOCUMENT_BYTES })).toBe('pdf');
  expect(() => documentUploadExtension({ type: 'text/html', size: 100 })).toThrow();
  expect(() => documentUploadExtension({ type: 'image/png', size: MAX_DOCUMENT_BYTES + 1 })).toThrow();
  expect(() => documentUploadExtension({ type: 'image/png', size: 0 })).toThrow();
});
