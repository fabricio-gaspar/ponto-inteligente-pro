import React, { useCallback, useEffect, useState } from 'react';
import { usePortal } from '@/contexts/PortalContext';
import { FileText, Download, CheckCircle2, Loader2, AlertCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { useToast } from '@/hooks/use-toast';

interface Doc {
  id: string;
  titulo: string;
  tipo: string;
  descricao?: string;
  referencia?: string;
  file_url?: string;
  file_name?: string;
  recebimento_confirmado: boolean;
  recebimento_data?: string;
  created_at: string;
}

export default function PortalDocumentos() {
  const { employee, portalFetch } = usePortal();
  const { toast } = useToast();
  const [docs, setDocs] = useState<Doc[]>([]);
  const [loading, setLoading] = useState(true);
  const [confirming, setConfirming] = useState<string | null>(null);

  const loadDocs = useCallback(async () => {
    if (!employee) return;
    try {
      const data = await portalFetch<Doc[]>('documentos', { employee_id: employee.id });
      setDocs(data || []);
    } catch {
      setDocs([]);
    } finally {
      setLoading(false);
    }
  }, [employee, portalFetch]);

  useEffect(() => {
    void loadDocs();
  }, [loadDocs]);

  const confirmReceipt = async (docId: string) => {
    setConfirming(docId);
    try {
      await portalFetch('confirmar-recebimento', { doc_id: docId, employee_id: employee!.id });
      setDocs(docs.map(d => d.id === docId ? { ...d, recebimento_confirmado: true, recebimento_data: new Date().toISOString() } : d));
      toast({ title: 'Recebimento confirmado', description: 'Documento marcado como recebido.' });
    } catch (err: any) {
      toast({ title: 'Erro', description: err.message, variant: 'destructive' });
    } finally {
      setConfirming(null);
    }
  };

  const tipoLabel: Record<string, string> = {
    HOLERITE: 'Holerite',
    INFORME: 'Informe de Rendimentos',
    ADVERTENCIA: 'Advertência',
    OUTRO: 'Documento',
    CONTRATO: 'Contrato',
  };

  const tipoBadgeColor: Record<string, string> = {
    HOLERITE: 'bg-[hsl(200,98%,39%,0.15)] text-[hsl(198,93%,65%)]',
    INFORME: 'bg-[hsl(152,60%,40%,0.15)] text-[hsl(152,55%,55%)]',
    ADVERTENCIA: 'bg-[hsl(0,72%,50%,0.15)] text-[hsl(0,84%,65%)]',
    OUTRO: 'bg-[hsl(215,20%,30%)] text-[hsl(215,20%,65%)]',
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="w-8 h-8 animate-spin text-[hsl(200,98%,39%)]" />
      </div>
    );
  }

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <h1 className="text-xl font-bold flex items-center gap-2">
        <FileText className="w-5 h-5 text-[hsl(200,98%,39%)]" />
        Documentos
      </h1>

      {docs.length === 0 ? (
        <div className="text-center py-20 text-[hsl(215,20%,50%)]">
          <FileText className="w-12 h-12 mx-auto mb-3 opacity-40" />
          <p>Nenhum documento disponível.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {docs.map((doc) => (
            <div
              key={doc.id}
              className="bg-[hsl(220,25%,15%)] border border-[hsl(215,20%,22%)] rounded-xl p-4 flex flex-col sm:flex-row sm:items-center gap-3"
            >
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="font-medium text-sm truncate">{doc.titulo}</h3>
                  <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${tipoBadgeColor[doc.tipo] || tipoBadgeColor.OUTRO}`}>
                    {tipoLabel[doc.tipo] || doc.tipo}
                  </span>
                  {!doc.recebimento_confirmado && (
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[hsl(38,90%,50%,0.2)] text-[hsl(38,90%,60%)]">
                      Novo
                    </span>
                  )}
                </div>
                {doc.descricao && (
                  <p className="text-xs text-[hsl(215,20%,50%)] mt-1">{doc.descricao}</p>
                )}
                <p className="text-[10px] text-[hsl(215,20%,40%)] mt-1">
                  {doc.referencia && `Ref: ${doc.referencia} · `}
                  {new Date(doc.created_at).toLocaleDateString('pt-BR')}
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {doc.file_url && (
                  <a
                    href={doc.file_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs text-[hsl(200,98%,55%)] hover:underline"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Baixar
                  </a>
                )}

                {doc.recebimento_confirmado ? (
                  <span className="inline-flex items-center gap-1 text-xs text-[hsl(152,55%,55%)]">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Recebido
                  </span>
                ) : (
                  <Button
                    size="sm"
                    variant="outline"
                    className="text-xs h-8 border-[hsl(200,98%,39%,0.4)] text-[hsl(200,98%,55%)] hover:bg-[hsl(200,98%,39%,0.1)]"
                    disabled={confirming === doc.id}
                    onClick={() => confirmReceipt(doc.id)}
                  >
                    {confirming === doc.id ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      'Confirmar Recebimento'
                    )}
                  </Button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
