import { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { SCHEDULE_TEMPLATES, type ScheduleTemplate } from '@/services/scheduleTemplates';

interface ScheduleTemplatePickerProps {
  onApply: (template: ScheduleTemplate) => void;
}

export default function ScheduleTemplatePicker({ onApply }: ScheduleTemplatePickerProps) {
  const [selectedId, setSelectedId] = useState('');
  const selected = SCHEDULE_TEMPLATES.find((template) => template.id === selectedId);

  return (
    <div className="rounded-md border border-primary/20 bg-primary/5 p-3 space-y-2 max-w-2xl">
      <div className="flex flex-wrap items-end gap-2">
        <div className="space-y-1 flex-1 min-w-[240px]">
          <Label className="text-xs font-semibold">Começar com um template</Label>
          <Select value={selectedId} onValueChange={setSelectedId}>
            <SelectTrigger className="h-8 text-xs bg-background">
              <SelectValue placeholder="Selecione uma escala pronta" />
            </SelectTrigger>
            <SelectContent>
              {SCHEDULE_TEMPLATES.map((template) => (
                <SelectItem key={template.id} value={template.id}>{template.label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <Button
          type="button"
          size="sm"
          className="h-8"
          disabled={!selected}
          onClick={() => selected && onApply(selected)}
        >
          <Copy className="mr-2 h-3.5 w-3.5" /> Aplicar template
        </Button>
      </div>
      {selected && (
        <p className="text-[11px] text-muted-foreground flex items-start gap-1">
          <Check className="mt-0.5 h-3 w-3 text-primary shrink-0" />
          {selected.description}{selected.notes ? ` ${selected.notes}` : ''}
        </p>
      )}
    </div>
  );
}
