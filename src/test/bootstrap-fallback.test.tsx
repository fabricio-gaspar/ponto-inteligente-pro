import React from 'react';
import { readFileSync } from 'node:fs';
import { act } from '@testing-library/react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it } from 'vitest';

describe('mensagem inicial do sistema', () => {
  it('orienta quando o navegador não inicia o aplicativo e é substituída após a inicialização', () => {
    const html = readFileSync('index.html', 'utf8');
    const parsed = new DOMParser().parseFromString(html, 'text/html');
    const placeholder = parsed.getElementById('root');
    expect(placeholder).not.toBeNull();
    expect(placeholder?.textContent).toContain('atualize o navegador');
    expect(placeholder?.querySelector('a')?.getAttribute('href'))
      .toBe('https://play.google.com/store/apps/details?id=com.android.chrome');

    document.body.appendChild(placeholder!);
    const root = createRoot(placeholder!);
    act(() => root.render(<p>Aplicativo carregado</p>));
    expect(placeholder?.textContent).toBe('Aplicativo carregado');
    act(() => root.unmount());
    placeholder?.remove();
  });
});
