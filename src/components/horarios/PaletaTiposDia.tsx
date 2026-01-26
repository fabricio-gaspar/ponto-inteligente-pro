import React from 'react';
import { Button } from '@/components/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Plus, Pencil, Trash2 } from 'lucide-react';
import { TipoDia } from '@/types';

interface PaletaTiposDiaProps {
  tiposDia: TipoDia[];
  onAdd: () => void;
  onEdit: (tipoDia: TipoDia) => void;
  onDelete: (id: string) => void;
}

export default function PaletaTiposDia({ tiposDia, onAdd, onEdit, onDelete }: PaletaTiposDiaProps) {
  const formatHorarios = (tipo: TipoDia): string => {
    if (tipo.is_folga) return '-';
    
    const partes: string[] = [];
    if (tipo.entrada1 && tipo.saida1) {
      partes.push(`${tipo.entrada1}-${tipo.saida1}`);
    }
    if (tipo.entrada2 && tipo.saida2) {
      partes.push(`${tipo.entrada2}-${tipo.saida2}`);
    }
    if (tipo.entrada3 && tipo.saida3) {
      partes.push(`${tipo.entrada3}-${tipo.saida3}`);
    }
    
    return partes.length > 0 ? partes.join(' / ') : '-';
  };

  return (
    <div className="border rounded-lg overflow-hidden">
      <div className="flex items-center justify-between p-3 bg-muted/30 border-b">
        <h3 className="font-medium text-sm">TIPOS DE DIA (Paleta de Cores)</h3>
        <Button size="sm" onClick={onAdd}>
          <Plus className="w-4 h-4 mr-1" />
          Novo
        </Button>
      </div>
      
      {tiposDia.length === 0 ? (
        <div className="p-8 text-center text-muted-foreground">
          <p>Nenhum tipo de dia cadastrado.</p>
          <p className="text-sm mt-1">Clique em "Novo" para adicionar turnos, folgas, etc.</p>
        </div>
      ) : (
        <Table>
          <TableHeader>
            <TableRow className="bg-muted/20">
              <TableHead className="w-[60px] text-xs">Sigla</TableHead>
              <TableHead className="text-xs">Nome</TableHead>
              <TableHead className="w-[60px] text-xs text-center">Cor</TableHead>
              <TableHead className="text-xs">Horários</TableHead>
              <TableHead className="w-[60px] text-xs text-center">Carga</TableHead>
              <TableHead className="w-[80px] text-xs text-center">Ações</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {tiposDia.map((tipo) => (
              <TableRow key={tipo.id} className="hover:bg-muted/10">
                <TableCell className="py-2">
                  <span 
                    className="inline-block px-2 py-0.5 rounded text-xs font-bold"
                    style={{ 
                      backgroundColor: tipo.cor,
                      color: isLightColor(tipo.cor) ? '#000' : '#fff'
                    }}
                  >
                    {tipo.sigla}
                  </span>
                </TableCell>
                <TableCell className="py-2 text-sm">{tipo.nome}</TableCell>
                <TableCell className="py-2 text-center">
                  <div 
                    className="w-6 h-6 rounded mx-auto border"
                    style={{ backgroundColor: tipo.cor }}
                  />
                </TableCell>
                <TableCell className="py-2 text-sm text-muted-foreground">
                  {formatHorarios(tipo)}
                </TableCell>
                <TableCell className="py-2 text-center text-sm font-medium">
                  {tipo.carga}
                </TableCell>
                <TableCell className="py-2">
                  <div className="flex items-center justify-center gap-1">
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7"
                      onClick={() => onEdit(tipo)}
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7 text-destructive hover:text-destructive"
                      onClick={() => onDelete(tipo.id)}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </div>
  );
}

// Helper para determinar se a cor é clara ou escura
function isLightColor(hex: string): boolean {
  const c = hex.replace('#', '');
  const r = parseInt(c.substring(0, 2), 16);
  const g = parseInt(c.substring(2, 4), 16);
  const b = parseInt(c.substring(4, 6), 16);
  const brightness = (r * 299 + g * 587 + b * 114) / 1000;
  return brightness > 128;
}
