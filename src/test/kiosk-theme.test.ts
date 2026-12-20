import { describe, expect, it } from 'vitest';
import { kioskAccent } from '@/components/kiosk/kioskTheme';

describe('cor da identidade no quiosque',()=>{
  it('mantém o grafite padrão quando a aparência não foi personalizada',()=>{
    expect(kioskAccent('210 10% 26%')).toBeUndefined();
  });
  it('preserva uma cor escura e ajusta uma cor muito clara para manter contraste',()=>{
    expect(kioskAccent('220 80% 30%')).toBe('hsl(220 80% 30%)');
    expect(kioskAccent('0 0% 100%')).toBe('hsl(0 0% 46%)');
  });
  it('recusa configurações inválidas',()=>{
    expect(kioskAccent('999 100% 50%')).toBeUndefined();
    expect(kioskAccent('0 101% 50%')).toBeUndefined();
    expect(kioskAccent('red')).toBeUndefined();
  });
});
