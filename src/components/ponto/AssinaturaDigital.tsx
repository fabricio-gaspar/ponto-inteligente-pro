import React, { useRef, useState, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { CheckCircle2, PenTool, Trash2, AlertCircle } from 'lucide-react';
import { generatePunchHash } from '@/services/calculationEngine';
import { validateSignaturePassword } from '@/services/signatureAuth';
import { cn } from '@/lib/utils';

interface AssinaturaDigitalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  employeeId: string;
  employeeName: string;
  mes: number;
  ano: number;
  espelhoData: string; // JSON string do espelho para hash
  onSign: (hash: string, assinaturaBase64?: string) => void;
}

export function AssinaturaDigital({
  open,
  onOpenChange,
  employeeId,
  employeeName,
  mes,
  ano,
  espelhoData,
  onSign,
}: AssinaturaDigitalProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [isDrawing, setIsDrawing] = useState(false);
  const [hasSignature, setHasSignature] = useState(false);
  const [senha, setSenha] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);
  const [error, setError] = useState('');

  // Meses em português
  const meses = [
    'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
    'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'
  ];

  useEffect(() => {
    if (open && canvasRef.current) {
      const canvas = canvasRef.current;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#f8fafc';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.strokeStyle = '#e2e8f0';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(20, canvas.height - 30);
        ctx.lineTo(canvas.width - 20, canvas.height - 30);
        ctx.stroke();
      }
    }
  }, [open]);

  const getMousePos = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    };
  };

  const getTouchPos = (e: React.TouchEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const touch = e.touches[0];
    return {
      x: touch.clientX - rect.left,
      y: touch.clientY - rect.top,
    };
  };

  const startDrawing = (pos: { x: number; y: number }) => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!ctx) return;

    setIsDrawing(true);
    ctx.beginPath();
    ctx.moveTo(pos.x, pos.y);
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
  };

  const draw = (pos: { x: number; y: number }) => {
    if (!isDrawing) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!ctx) return;

    ctx.lineTo(pos.x, pos.y);
    ctx.stroke();
    setHasSignature(true);
  };

  const stopDrawing = () => {
    setIsDrawing(false);
  };

  const clearSignature = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!ctx || !canvas) return;

    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(20, canvas.height - 30);
    ctx.lineTo(canvas.width - 20, canvas.height - 30);
    ctx.stroke();
    setHasSignature(false);
    setError('');
  };

  const handleSign = async () => {
    if (!hasSignature) {
      setError('Por favor, assine no campo acima.');
      return;
    }

    if (!senha.trim()) {
      setError('Digite sua senha para confirmar.');
      return;
    }

    setIsProcessing(true);
    setError('');

    try {
      // Gerar hash do espelho + timestamp + employee
      const dataToHash = `${espelhoData}|${employeeId}|${ano}-${mes}|${new Date().toISOString()}`;
      const hash = await generatePunchHash(dataToHash);

      // Capturar assinatura como base64
      const canvas = canvasRef.current;
      const assinaturaBase64 = canvas?.toDataURL('image/png');

      const passwordValid = await validateSignaturePassword(employeeId, senha);
      if (!passwordValid) {
        setError('Senha inválida para confirmação do espelho.');
        return;
      }

      onSign(hash, assinaturaBase64);
      onOpenChange(false);
      setSenha('');
      clearSignature();
    } catch (err) {
      setError('Erro ao processar assinatura. Tente novamente.');
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[500px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <PenTool className="w-5 h-5 text-primary" />
            Assinatura Digital do Espelho
          </DialogTitle>
          <DialogDescription>
            Assine abaixo para confirmar o espelho de ponto de {meses[mes - 1]}/{ano}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-4">
          {/* Informações do funcionário */}
          <div className="bg-muted/50 rounded-lg p-3">
            <p className="text-sm font-medium">{employeeName}</p>
            <p className="text-xs text-muted-foreground">
              Período: {meses[mes - 1]} de {ano}
            </p>
          </div>

          {/* Área de assinatura */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label>Assinatura</Label>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={clearSignature}
                disabled={!hasSignature}
              >
                <Trash2 className="w-4 h-4 mr-1" />
                Limpar
              </Button>
            </div>
            <div className="border rounded-lg overflow-hidden">
              <canvas
                ref={canvasRef}
                width={450}
                height={150}
                className="cursor-crosshair touch-none"
                onMouseDown={(e) => startDrawing(getMousePos(e))}
                onMouseMove={(e) => draw(getMousePos(e))}
                onMouseUp={stopDrawing}
                onMouseLeave={stopDrawing}
                onTouchStart={(e) => {
                  e.preventDefault();
                  startDrawing(getTouchPos(e));
                }}
                onTouchMove={(e) => {
                  e.preventDefault();
                  draw(getTouchPos(e));
                }}
                onTouchEnd={stopDrawing}
              />
            </div>
            <p className="text-xs text-muted-foreground text-center">
              Desenhe sua assinatura na área acima
            </p>
          </div>

          {/* Campo de senha */}
          <div className="space-y-2">
            <Label htmlFor="senha">Senha de Confirmação</Label>
            <Input
              id="senha"
              type="password"
              value={senha}
              onChange={(e) => setSenha(e.target.value)}
              placeholder="Digite sua senha"
              disabled={isProcessing}
            />
          </div>

          {/* Erro */}
          {error && (
            <div className="flex items-center gap-2 text-destructive text-sm">
              <AlertCircle className="w-4 h-4" />
              {error}
            </div>
          )}

          {/* Aviso legal */}
          <div className="bg-primary/5 border border-primary/20 rounded-lg p-3">
            <p className="text-xs text-muted-foreground">
              <strong>Aviso:</strong> Ao assinar, você declara que revisou todas as marcações 
              e concorda com os dados apresentados neste espelho de ponto, conforme 
              Portaria MTE 671/2021.
            </p>
          </div>
        </div>

        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={isProcessing}
          >
            Cancelar
          </Button>
          <Button
            onClick={handleSign}
            disabled={isProcessing || !hasSignature || !senha.trim()}
            className={cn(hasSignature && senha.trim() && 'bg-success hover:bg-success/90')}
          >
            {isProcessing ? (
              'Processando...'
            ) : (
              <>
                <CheckCircle2 className="w-4 h-4 mr-2" />
                Confirmar Assinatura
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export default AssinaturaDigital;
