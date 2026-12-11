import { toast as exportToast } from 'sonner';
const reportExportError = (cause: unknown) => exportToast.error(cause instanceof Error ? cause.message : 'Exportação não realizada.');
import { requireCommercialFeature } from '@/services/commercialAccessService';
import React, { useState, useEffect, useCallback } from 'react';
import { AppLayout } from '@/components/layout';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Download, Printer } from 'lucide-react';
import { getEmployees, getCompanies } from '@/services/databaseService';
import { csvRow } from '@/services/exportService';
import { generateTimecard } from '@/services/timecardService';
import { toMins, toHHMM } from '@/services/calculationEngine';
import { Employee, Company } from '@/types';
import { useToast } from '@/hooks/use-toast';
import { useSystemConfig } from '@/hooks/useSystemConfig';

interface EmpresaGroup {
  empresa: Company;
  funcionarios: {
    cod: string;
    nome: string;
    ex100: string;
    ex70: string;
    ex50: string;
    adicionalNoturno: string;
    faltasDias: number;
    valeTransporte: string;
    status?: string; // AFASTADO, FERIAS, etc.
  }[];
}

const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];

export default function ResumoEscritorio() {
  const [selectedMonth, setSelectedMonth] = useState(new Date().getMonth() + 1);
  const [selectedYear, setSelectedYear] = useState(new Date().getFullYear());
  const [groups, setGroups] = useState<EmpresaGroup[]>([]);
  const [loading, setLoading] = useState(false);
  const { toast } = useToast();
  const { config: systemConfig } = useSystemConfig();

  const load = useCallback(async () => {
      setLoading(true);
      try {
        const [allEmployees, allCompanies] = await Promise.all([getEmployees(), getCompanies()]);
        const activeEmployees = allEmployees.filter(e => e.ativo);

        const empresaMap = new Map<string, Company>();
        allCompanies.forEach(c => empresaMap.set(c.id, c));

        // Group employees by empresa_id
        const byEmpresa = new Map<string, Employee[]>();
        activeEmployees.forEach(emp => {
          const list = byEmpresa.get(emp.empresa_id) || [];
          list.push(emp);
          byEmpresa.set(emp.empresa_id, list);
        });

        const result: EmpresaGroup[] = [];

        for (const [empresaId, emps] of byEmpresa.entries()) {
          const empresa = empresaMap.get(empresaId);
          if (!empresa) continue;

          const funcionarios: EmpresaGroup['funcionarios'] = [];

          for (const emp of emps) {
            // Check status
            let status: string | undefined;
            if (emp.data_demissao) {
              const demDate = new Date(emp.data_demissao);
              const periodStart = new Date(selectedYear, selectedMonth - 1, 1);
              if (demDate < periodStart) {
                status = 'AFASTADO';
              }
            }

            if (status) {
              funcionarios.push({
                cod: emp.matricula,
                nome: emp.nome.toUpperCase(),
                ex100: status,
                ex70: '',
                ex50: '',
                adicionalNoturno: '',
                faltasDias: 0,
                valeTransporte: '',
                status,
              });
              continue;
            }

            const timecard = await generateTimecard(emp.id, selectedYear, selectedMonth);
            const summary = timecard?.summary;

            // Count faltas in days (each day with falta > 0 counts as 1)
            let faltasDias = 0;
            if (timecard) {
              timecard.rows.forEach(row => {
                if (toMins(row.faltas) > 0 && !row.folga) {
                  faltasDias++;
                }
              });
            }

            funcionarios.push({
              cod: emp.matricula,
              nome: emp.nome.toUpperCase(),
              ex100: summary?.ex100 || '',
              ex70: summary?.ex70 || '',
              ex50: summary?.ex50 || '',
              adicionalNoturno: '',
              faltasDias,
              valeTransporte: '',
            });
          }

          // Sort by cod (matricula) numerically
          funcionarios.sort((a, b) => {
            const na = parseInt(a.cod, 10);
            const nb = parseInt(b.cod, 10);
            if (!isNaN(na) && !isNaN(nb)) return na - nb;
            return a.cod.localeCompare(b.cod);
          });

          result.push({ empresa, funcionarios });
        }

        // Sort groups by company name
        result.sort((a, b) => a.empresa.nome.localeCompare(b.empresa.nome));
        setGroups(result);
      } catch (err) {
        console.error(err);
        toast({ title: 'Erro', description: 'Falha ao carregar dados.', variant: 'destructive' });
      } finally {
        setLoading(false);
      }
  }, [selectedMonth, selectedYear, toast]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleExport = async () => {
    try {
      await requireCommercialFeature('exportacao');
    const rows: string[] = [];
    groups.forEach(g => {
      rows.push(`Empresa: ${g.empresa.nome} - CNPJ: ${g.empresa.cnpj}${g.empresa.cei ? ` / CEI: ${g.empresa.cei}` : ''}`);
      rows.push(`Referência: ${MESES[selectedMonth - 1]} / ${selectedYear}`);
      rows.push(csvRow(['Cod', 'Nome', 'H.E.100%', 'H.E.70%', 'H.E.50%', 'Adicional Noturno', 'Faltas Dias', 'Vale Transporte'], ';'));
      g.funcionarios.forEach(f => {
        rows.push(csvRow([f.cod, f.nome, f.ex100, f.ex70, f.ex50, f.adicionalNoturno, f.faltasDias || '', f.valeTransporte], ';'));
      });
      rows.push('');
    });
    const csv = rows.join('\n');
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `resumo_escritorio_${MESES[selectedMonth - 1]}_${selectedYear}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast({ title: 'CSV exportado com sucesso' });
    } catch (cause) { reportExportError(cause); }
  };

  const handlePrint = () => void requireCommercialFeature('exportacao').then(() => window.print()).catch(reportExportError);

  return (
    <AppLayout>
      <div className="space-y-6 resumo-escritorio">
        {/* Print-only header with logo */}
        <div className="hidden print:block border-b-2 border-black pb-3 mb-4">
          <div className="flex items-start justify-between">
            <div className="flex items-center gap-4">
              {systemConfig.logo ? (
                <img src={systemConfig.logo} alt="Logo" className="w-16 h-16 object-contain rounded border" />
              ) : (
                <div className="w-16 h-16 bg-muted flex items-center justify-center rounded border">
                  <span className="text-xs text-muted-foreground font-bold">LOGO</span>
                </div>
              )}
              <div>
                <h1 className="text-xl font-bold uppercase tracking-wide">RESUMO ESCRITÓRIO</h1>
                <p className="text-sm text-muted-foreground">Relatório para escritório contábil</p>
              </div>
            </div>
            <div className="text-right text-xs">
              <p className="font-semibold">Período: {MESES[selectedMonth - 1]} / {selectedYear}</p>
              <p className="text-muted-foreground">Sistema de Ponto Eletrônico</p>
            </div>
          </div>
        </div>

        {/* Header - hidden on print */}
        <div className="flex items-center justify-between print:hidden">
          <div>
            <h1 className="text-2xl font-bold text-foreground">Resumo Escritório</h1>
            <p className="text-muted-foreground">Relatório simplificado para envio ao escritório contábil</p>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" onClick={handleExport}><Download className="w-4 h-4 mr-2" />Exportar CSV</Button>
            <Button variant="outline" onClick={handlePrint}><Printer className="w-4 h-4 mr-2" />Imprimir</Button>
          </div>
        </div>

        {/* Filters - hidden on print */}
        <Card className="print:hidden">
          <CardContent className="pt-4">
            <div className="flex flex-wrap gap-4 items-end">
              <div className="space-y-1.5">
                <label className="text-sm font-medium">Mês</label>
                <Select value={String(selectedMonth)} onValueChange={(v) => setSelectedMonth(Number(v))}>
                  <SelectTrigger className="w-[150px]"><SelectValue /></SelectTrigger>
                  <SelectContent>{MESES.map((mes, i) => (<SelectItem key={i} value={String(i + 1)}>{mes}</SelectItem>))}</SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <label className="text-sm font-medium">Ano</label>
                <Select value={String(selectedYear)} onValueChange={(v) => setSelectedYear(Number(v))}>
                  <SelectTrigger className="w-[100px]"><SelectValue /></SelectTrigger>
                  <SelectContent>{[2024, 2025, 2026, 2027].map(ano => (<SelectItem key={ano} value={String(ano)}>{ano}</SelectItem>))}</SelectContent>
                </Select>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Loading */}
        {loading && (
          <div className="flex justify-center py-12">
            <p className="text-muted-foreground">Carregando dados...</p>
          </div>
        )}

        {/* Report content */}
        {!loading && groups.map((group) => (
          <div key={group.empresa.id} className="print-section mb-8">
            {/* Company header */}
            <div className="border border-border bg-background p-4 print:p-2 print:border-black">
              <div className="flex justify-between items-start">
                <div>
                  <p className="text-xs text-muted-foreground print:text-black">Funcionários Gerais</p>
                  <p className="font-bold text-lg print:text-base">{group.empresa.nome}</p>
                </div>
                <div className="text-right text-sm">
                  <p>Referência: <strong>{MESES[selectedMonth - 1]} / {selectedYear}</strong></p>
                  <p className="text-muted-foreground print:text-black">
                    {group.empresa.tipo_documento === 'CNPJ' ? 'CNPJ' : 'CEI'}: {group.empresa.cnpj}
                    {group.empresa.cei && ` / CEI: ${group.empresa.cei}`}
                  </p>
                </div>
              </div>
            </div>

            {/* Table */}
            <table className="w-full border-collapse border border-border print:border-black text-sm">
              <thead>
                <tr className="bg-muted/50 print:bg-gray-200">
                  <th className="border border-border print:border-black px-2 py-1.5 text-left w-16">Cod</th>
                  <th className="border border-border print:border-black px-2 py-1.5 text-left">Nome</th>
                  <th className="border border-border print:border-black px-2 py-1.5 text-center w-20">H.E.100%</th>
                  <th className="border border-border print:border-black px-2 py-1.5 text-center w-20">H.E.70%</th>
                  <th className="border border-border print:border-black px-2 py-1.5 text-center w-20">H.E.50%</th>
                  <th className="border border-border print:border-black px-2 py-1.5 text-center w-28">Adicional Noturno</th>
                  <th className="border border-border print:border-black px-2 py-1.5 text-center w-16">Faltas<br/>Dias</th>
                  <th className="border border-border print:border-black px-2 py-1.5 text-center w-24">Vale<br/>Transporte</th>
                </tr>
              </thead>
              <tbody>
                {group.funcionarios.map((f, idx) => (
                  <tr key={idx} className="hover:bg-muted/30 print:hover:bg-transparent">
                    <td className="border border-border print:border-black px-2 py-1 text-center">{f.cod}</td>
                    <td className="border border-border print:border-black px-2 py-1 font-medium">{f.nome}</td>
                    <td className="border border-border print:border-black px-2 py-1 text-center">{f.status ? f.status : f.ex100}</td>
                    <td className="border border-border print:border-black px-2 py-1 text-center">{f.status ? '' : f.ex70}</td>
                    <td className="border border-border print:border-black px-2 py-1 text-center">{f.status ? '' : f.ex50}</td>
                    <td className="border border-border print:border-black px-2 py-1 text-center">{f.adicionalNoturno}</td>
                    <td className="border border-border print:border-black px-2 py-1 text-center">{f.status ? '' : (f.faltasDias > 0 ? f.faltasDias : '')}</td>
                    <td className="border border-border print:border-black px-2 py-1 text-center">{f.valeTransporte}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}

        {!loading && groups.length === 0 && (
          <div className="flex items-center justify-center py-12 text-muted-foreground">
            <p>Nenhum funcionário ativo encontrado.</p>
          </div>
        )}
      </div>

      {/* Print styles */}
      <style>{`
        @media print {
          body { background: white !important; }
          .print\\:hidden { display: none !important; }
          .resumo-escritorio { padding: 0 !important; }
          .print-section { page-break-inside: avoid; margin-bottom: 20px; }
          table { font-size: 11px; }
          th, td { padding: 3px 6px !important; }
          thead { display: table-header-group; }
          @page { size: A4 landscape; margin: 10mm; }
        }
      `}</style>
    </AppLayout>
  );
}
