import { useEffect, useRef, useState } from 'react';
import { Camera, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { supabase } from '@/integrations/supabase/client';
import { useToast } from '@/hooks/use-toast';

interface Props {
  organizationId: string;
  employeeId: string;
  employeeName: string;
}

export function BiometricReferenceCapture({ organizationId, employeeId, employeeName }: Props) {
  const [open, setOpen] = useState(false);
  const [ready, setReady] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const videoRef = useRef<HTMLVideoElement>(null);
  const { toast } = useToast();

  useEffect(() => {
    if (!open) return;
    let active = true;
    let stream: MediaStream | null = null;
    setMessage('');
    const start = async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error('A câmera não está disponível neste navegador.');
        stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: 'user', width: { ideal: 640, max: 1280 }, height: { ideal: 480, max: 960 } },
        });
        if (!active) { stream.getTracks().forEach((track) => track.stop()); return; }
        if (!videoRef.current) throw new Error('Não foi possível abrir a prévia da câmera.');
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
        if (active) setReady(true);
      } catch (error) {
        if (active) setMessage(error instanceof Error ? error.message : 'Não foi possível abrir a câmera.');
      }
    };
    void start();
    return () => {
      active = false;
      stream?.getTracks().forEach((track) => track.stop());
      setReady(false);
    };
  }, [open]);

  const capture = async () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) {
      setMessage('Aguarde a câmera ficar pronta.');
      return;
    }
    setSaving(true);
    setMessage('');
    try {
      const canvas = document.createElement('canvas');
      const scale = Math.min(640 / video.videoWidth, 480 / video.videoHeight, 1);
      canvas.width = Math.max(64, Math.round(video.videoWidth * scale));
      canvas.height = Math.max(64, Math.round(video.videoHeight * scale));
      const context = canvas.getContext('2d', { alpha: false });
      if (!context) throw new Error('Não foi possível capturar a imagem.');
      context.drawImage(video, 0, 0, canvas.width, canvas.height);
      let quality = 0.82;
      let frame = canvas.toDataURL('image/jpeg', quality);
      while (frame.length > 333_000 && quality > 0.45) {
        quality -= 0.08;
        frame = canvas.toDataURL('image/jpeg', quality);
      }
      if (frame.length > 333_000) throw new Error('A imagem excedeu o limite permitido.');
      const { data, error } = await supabase.functions.invoke<{ enrolled: boolean }>('biometric-session', {
        body: { action: 'enroll', organizationId, employeeId, frame },
      });
      if (error || !data?.enrolled) {
        let errorMessage = 'Não foi possível cadastrar a referência facial.';
        try {
          const response = (error as { context?: Response } | null)?.context;
          const details = await response?.clone().json() as { error?: unknown } | undefined;
          if (typeof details?.error === 'string') errorMessage = details.error;
        } catch { /* Keep the generic message. */ }
        throw new Error(errorMessage);
      }
      setOpen(false);
      toast({ title: 'Referência facial cadastrada', description: `A nova referência foi vinculada a ${employeeName}.` });
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Não foi possível cadastrar a referência facial.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <Button type="button" variant="outline" className="w-full" onClick={() => setOpen(true)}>
        <Camera className="mr-2 h-4 w-4" /> Adicionar referência facial
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Nova referência facial</DialogTitle>
            <DialogDescription>Confirme que a pessoa na câmera é {employeeName}.</DialogDescription>
          </DialogHeader>
          <video ref={videoRef} className="aspect-video w-full rounded-lg bg-black object-cover" playsInline muted autoPlay
            aria-label="Câmera para cadastrar referência facial" />
          <p className="text-sm text-muted-foreground">Olhe para a câmera em um local bem iluminado. A foto de cadastro será mantida.</p>
          {message && <p role="alert" className="text-sm text-destructive">{message}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={saving}>Cancelar</Button>
            <Button type="button" onClick={() => void capture()} disabled={!ready || saving}>
              {saving ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Salvando</> : 'Capturar e cadastrar'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
