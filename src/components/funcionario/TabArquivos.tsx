import { DOCUMENT_MIME_EXTENSIONS, documentUploadExtension } from '@/services/documentUploadPolicy';
import React, { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from '@/components/ui/dialog';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Plus, CheckCircle, Clock, Download, Trash2, Loader2 } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useToast } from '@/hooks/use-toast';
import { format } from 'date-fns';
import { useOrganization } from '@/contexts/OrganizationContext';

const TIPOS_DOCUMENTO = [
  { value: 'HOLERITE', label: 'Holerite' },
  { value: 'INFORME_RENDIMENTOS', label: 'Informe de Rendimentos' },
  { value: 'CONTRATO', label: 'Contrato' },
  { value: 'ADVERTENCIA', label: 'Advertência' },
  { value: 'FERIAS', label: 'Férias' },
  { value: 'OUTRO', label: 'Outro' },
];

interface Doc {
  id: string;
  tipo: string;
  titulo: string;
  descricao: string | null;
  referencia: string | null;
  file_url: string | null;
  download_url?: string | null;
  file_name: string | null;
  recebimento_confirmado: boolean;
  recebimento_data: string | null;
  recebimento_ip: string | null;
  created_at: string;
}

interface TabArquivosProps {
  employeeId?: string;
}

export function TabArquivos({ employeeId }: TabArquivosProps) {
  const { toast } = useToast();
  const { activeOrganizationId } = useOrganization();
  const [docs, setDocs] = useState<Doc[]>([]);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [form, setForm] = useState({ tipo: '', titulo: '', descricao: '', referencia: '' });
  const [selectedFile, setSelectedFile] = useState<File | null>(null);

  const loadDocs = useCallback(async () => {
    if (!employeeId || !activeOrganizationId) return;
    const { data } = await supabase
      .from('employee_documents')
      .select('*')
      .eq('organization_id', activeOrganizationId)
      .eq('employee_id', employeeId)
      .order('created_at', { ascending: false });
    const documents = ((data as Doc[]) || []);
    setDocs(documents);
  }, [activeOrganizationId, employeeId]);

  useEffect(() => {
    void loadDocs();
  }, [loadDocs]);

  const handleDownload = async (doc: Doc) => {
    try {
      const { data, error } = await supabase.functions.invoke<Blob>('access-admin', { body: { action: 'document-download', organizationId: activeOrganizationId, documentId: doc.id } });
      if (error || !(data instanceof Blob)) throw new Error('Sessão encerrada ou arquivo indisponível.');
      const url = URL.createObjectURL(data); const a = document.createElement('a'); a.href = url; a.download = doc.file_name || 'documento'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 30000);
    } catch (cause) { toast({ title: 'Download não realizado', description: cause instanceof Error ? cause.message : 'Falha no arquivo', variant: 'destructive' }); }
  };

  const handleUpload = async () => {
    if (!employeeId || !form.tipo || !form.titulo) {
      toast({ title: 'Preencha tipo e título', variant: 'destructive' });
      return;
    }
    setSaving(true);
    try {
      let fileUrl: string | null = null;
      let fileName: string | null = null;

      if (selectedFile) {
        setUploading(true);
        const ext = documentUploadExtension(selectedFile);
        const path = `${activeOrganizationId}/${employeeId}/${crypto.randomUUID()}.${ext}`;
        const { error: uploadError } = await supabase.storage
          .from('employee-documents')
          .upload(path, selectedFile);
        if (uploadError) throw uploadError;

        fileUrl = path;
        fileName = selectedFile.name;
        setUploading(false);
      }

      const { error } = await supabase.from('employee_documents').insert({
        organization_id: activeOrganizationId!,
        employee_id: employeeId,
        tipo: form.tipo,
        titulo: form.titulo,
        descricao: form.descricao || null,
        referencia: form.referencia || null,
        file_url: fileUrl,
        file_name: fileName,
      });
      if (error) throw error;

      toast({ title: 'Documento adicionado' });
      setDialogOpen(false);
      setForm({ tipo: '', titulo: '', descricao: '', referencia: '' });
      setSelectedFile(null);
      void loadDocs();
    } catch (err: any) {
      toast({ title: 'Erro', description: err.message, variant: 'destructive' });
    } finally {
      setSaving(false);
      setUploading(false);
    }
  };

  const handleDelete = async (doc: Doc) => {
    if (!confirm('Excluir este documento?')) return;
    const { error } = await supabase
      .from('employee_documents')
      .delete()
      .eq('organization_id', activeOrganizationId!)
      .eq('id', doc.id);
    if (error) {
      toast({ title: 'Erro ao excluir', variant: 'destructive' });
    } else {
      if (doc.file_url && !/^https?:\/\//.test(doc.file_url)) {
        await supabase.storage.from('employee-documents').remove([doc.file_url]);
      }
      toast({ title: 'Documento excluído' });
      void loadDocs();
    }
  };

  const tipoLabel = (tipo: string) => TIPOS_DOCUMENTO.find(t => t.value === tipo)?.label || tipo;

  if (!employeeId) {
    return (
      <div className="text-center py-12 text-muted-foreground">
        <p>Salve o funcionário primeiro para gerenciar arquivos.</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex justify-between items-center">
        <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider">
          Arquivos / Documentos
        </h3>
        <Button size="sm" type="button" onClick={() => { setForm({ tipo: '', titulo: '', descricao: '', referencia: '' }); setSelectedFile(null); setDialogOpen(true); }}>
          <Plus className="h-4 w-4 mr-1" /> Adicionar Documento
        </Button>
      </div>

      {docs.length === 0 ? (
        <div className="text-center py-8 text-muted-foreground border rounded-lg">
          <p>Nenhum documento registrado.</p>
        </div>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Tipo</TableHead>
              <TableHead>Título</TableHead>
              <TableHead>Referência</TableHead>
              <TableHead>Data</TableHead>
              <TableHead>Recebimento</TableHead>
              <TableHead className="w-[120px]">Ações</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {docs.map((doc) => (
              <TableRow key={doc.id}>
                <TableCell className="font-medium">{tipoLabel(doc.tipo)}</TableCell>
                <TableCell>{doc.titulo}</TableCell>
                <TableCell>{doc.referencia || '—'}</TableCell>
                <TableCell>{format(new Date(doc.created_at), 'dd/MM/yyyy')}</TableCell>
                <TableCell>
                  {doc.recebimento_confirmado ? (
                    <Badge className="bg-green-600 hover:bg-green-700">
                      <CheckCircle className="h-3 w-3 mr-1" /> Confirmado
                    </Badge>
                  ) : (
                    <Badge variant="secondary">
                      <Clock className="h-3 w-3 mr-1" /> Aguardando funcionário
                    </Badge>
                  )}
                </TableCell>
                <TableCell>
                  <div className="flex gap-1">
                    {doc.file_url && (
                      <Button variant="ghost" size="icon" className="h-7 w-7" type="button" aria-label={`Baixar ${doc.titulo}`} onClick={() => void handleDownload(doc)}>
                        <Download className="h-3.5 w-3.5" />
                      </Button>
                    )}
                    <Button variant="ghost" size="icon" className="h-7 w-7 text-destructive" type="button" onClick={() => handleDelete(doc)}>
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Adicionar Documento</DialogTitle>
            <DialogDescription>Faça upload de um documento para o funcionário.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-3">
            <div>
              <Label>Tipo <span className="text-destructive">*</span></Label>
              <Select value={form.tipo} onValueChange={(v) => setForm({ ...form, tipo: v })}>
                <SelectTrigger><SelectValue placeholder="Selecione..." /></SelectTrigger>
                <SelectContent>
                  {TIPOS_DOCUMENTO.map(t => (
                    <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Título <span className="text-destructive">*</span></Label>
              <Input value={form.titulo} onChange={(e) => setForm({ ...form, titulo: e.target.value })} placeholder="Ex: Holerite Janeiro 2025" />
            </div>
            <div>
              <Label>Referência (Mês/Ano)</Label>
              <Input value={form.referencia} onChange={(e) => setForm({ ...form, referencia: e.target.value })} placeholder="01/2025" />
            </div>
            <div>
              <Label>Descrição</Label>
              <Textarea value={form.descricao} onChange={(e) => setForm({ ...form, descricao: e.target.value })} rows={2} />
            </div>
            <div>
              <Label>Arquivo</Label>
              <Input type="file" accept={Object.keys(DOCUMENT_MIME_EXTENSIONS).join(',')} onChange={(e) => setSelectedFile(e.target.files?.[0] || null)} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" type="button" onClick={() => setDialogOpen(false)}>Cancelar</Button>
            <Button type="button" onClick={handleUpload} disabled={saving}>
              {(saving || uploading) && <Loader2 className="h-4 w-4 mr-1 animate-spin" />}
              Salvar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
