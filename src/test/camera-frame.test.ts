import { describe, expect, it, vi } from 'vitest';
import { captureFrame } from '@/components/kiosk/captureFrame';

describe('captura da câmera', () => {
  it('preserva o enquadramento inteiro e melhora a resolução em orientação retrato', () => {
    const drawImage=vi.fn();
    const video={videoWidth:720,videoHeight:1280} as HTMLVideoElement;
    const canvas={width:0,height:0,getContext:()=>({drawImage}),toDataURL:()=>`data:image/jpeg;base64,${'a'.repeat(200)}`} as unknown as HTMLCanvasElement;
    captureFrame(video,canvas);
    expect([canvas.width,canvas.height]).toEqual([540,960]);
    expect(drawImage).toHaveBeenCalledWith(video,0,0,540,960);
  });
  it('não envia uma imagem acima do limite do servidor', () => {
    const video={videoWidth:720,videoHeight:960} as HTMLVideoElement;
    const canvas={getContext:()=>({drawImage:vi.fn()}),toDataURL:()=>`data:image/jpeg;base64,${'a'.repeat(334_000)}`} as unknown as HTMLCanvasElement;
    expect(()=>captureFrame(video,canvas)).toThrow('Não foi possível preparar a imagem da câmera.');
  });
});
