import React, { useState, useEffect, useCallback } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Separator } from '@/components/ui/separator';
import { supabase } from '@/integrations/supabase/client';
import { useToast } from '@/hooks/use-toast';
import {
  Smartphone,
  Monitor,
  MapPin,
  RefreshCw,
  ShieldOff,
  KeyRound,
  Wifi,
  WifiOff,
  Clock,
  Activity,
  AlertTriangle,
  CheckCircle2,
  Loader2,
  Trash2,
} from 'lucide-react';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { useOrganization } from '@/contexts/OrganizationContext';
import { Input } from '@/components/ui/input';

interface TabEquipamentosProps {
  employeeId?: string;
}

interface DeviceInfo {
  device_id: string;
  last_used: string;
  total_punches: number;
  lat: number | null;
  lng: number | null;
}

interface DiagnosticInfo {
  pending_sync: number;
  total_month: number;
  last_punch: string | null;
  last_punch_type: string | null;
}

interface PortalInfo {
  portal_nivel: string;
  passwordConfigured: boolean;
  activeSessions: number;
  passwordUpdatedAt: string | null;
}

const nivelLabels: Record<string, string> = {
  nenhum: 'Sem Acesso',
  leitura: 'Somente Leitura',
  completo: 'Acesso Completo',
};

function getDeviceIcon(deviceId: string) {
  if (deviceId.includes('kiosk') || deviceId.includes('tablet')) {
    return <Smartphone className="h-4 w-4" />;
  }
  return <Monitor className="h-4 w-4" />;
}

export function TabEquipamentos({ employeeId }: TabEquipamentosProps) {
  const { toast } = useToast();
  const { activeOrganizationId } = useOrganization();
  const [loading, setLoading] = useState(true);
  const [devices, setDevices] = useState<DeviceInfo[]>([]);
  const [diagnostic, setDiagnostic] = useState<DiagnosticInfo>({
    pending_sync: 0,
    total_month: 0,
    last_punch: null,
    last_punch_type: null,
  });
  const [portalInfo, setPortalInfo] = useState<PortalInfo>({
    portal_nivel: 'leitura',
    passwordConfigured: false,
    activeSessions: 0,
    passwordUpdatedAt: null,
  });
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [newPortalPassword, setNewPortalPassword] = useState('');

  const loadData = useCallback(async () => {
    if (!employeeId || !activeOrganizationId) return;
    setLoading(true);

    try {
      // 1. Devices - get recent punches grouped by device
      const { data: punchesRaw } = await supabase
        .from('punches')
        .select('device_id, timestamp, lat, lng')
        .eq('organization_id', activeOrganizationId)
        .eq('employee_id', employeeId)
        .not('device_id', 'is', null)
        .order('timestamp', { ascending: false })
        .limit(500);

      if (punchesRaw) {
        const deviceMap = new Map<string, DeviceInfo>();
        for (const p of punchesRaw) {
          if (!p.device_id) continue;
          const existing = deviceMap.get(p.device_id);
          if (existing) {
            existing.total_punches++;
          } else {
            deviceMap.set(p.device_id, {
              device_id: p.device_id,
              last_used: p.timestamp,
              total_punches: 1,
              lat: p.lat,
              lng: p.lng,
            });
          }
        }
        setDevices(Array.from(deviceMap.values()));
      }

      // 2. Diagnostic - sync status
      const now = new Date();
      const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1).toISOString();

      const { data: allPunches } = await supabase
        .from('punches')
        .select('synced, timestamp, type')
        .eq('organization_id', activeOrganizationId)
        .eq('employee_id', employeeId)
        .gte('timestamp', startOfMonth)
        .order('timestamp', { ascending: false });

      if (allPunches) {
        const pending = allPunches.filter((p) => !p.synced).length;
        setDiagnostic({
          pending_sync: pending,
          total_month: allPunches.length,
          last_punch: allPunches[0]?.timestamp || null,
          last_punch_type: allPunches[0]?.type || null,
        });
      }

      // 3. Portal info
      const { data: portalStatus, error: portalError } =
        await supabase.functions.invoke<{
          portalLevel: string;
          passwordConfigured: boolean;
          activeSessions: number;
          passwordUpdatedAt: string | null;
        }>('access-admin', {
          body: {
            action: 'portal-status',
            organizationId: activeOrganizationId,
            employeeId,
          },
        });
      if (portalError) throw portalError;
      if (portalStatus) {
        setPortalInfo({
          portal_nivel: portalStatus.portalLevel,
          passwordConfigured: portalStatus.passwordConfigured,
          activeSessions: portalStatus.activeSessions,
          passwordUpdatedAt: portalStatus.passwordUpdatedAt,
        });
      }
    } catch (err) {
      console.error('Erro ao carregar equipamentos:', err);
    } finally {
      setLoading(false);
    }
  }, [activeOrganizationId, employeeId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleSetPassword = async () => {
    if (!employeeId || !activeOrganizationId) return;
    if (newPortalPassword.length < 10) {
      toast({
        title: 'Senha muito curta',
        description: 'Use ao menos 10 caracteres.',
        variant: 'destructive',
      });
      return;
    }
    setActionLoading('reset');
    try {
      const { error } = await supabase.functions.invoke('access-admin', {
        body: {
          action: 'portal-set-password',
          organizationId: activeOrganizationId,
          employeeId,
          password: newPortalPassword,
        },
      });
      if (error) throw error;
      setNewPortalPassword('');
      toast({
        title: 'Senha inicial definida',
        description: 'As sessões anteriores foram revogadas; o funcionário deverá trocar a senha no portal.',
      });
      await loadData();
    } catch (cause) {
      toast({
        title: 'Erro',
        description: cause instanceof Error ? cause.message : 'Falha ao definir senha.',
        variant: 'destructive',
      });
    } finally {
      setActionLoading(null);
    }
  };

  const handleForceDisconnect = async () => {
    if (!employeeId || !activeOrganizationId) return;
    setActionLoading('disconnect');
    try {
      const { error } = await supabase.functions.invoke('access-admin', {
        body: {
          action: 'portal-disconnect',
          organizationId: activeOrganizationId,
          employeeId,
        },
      });
      if (error) throw error;
      toast({ title: 'Sessões encerradas', description: 'O funcionário precisará autenticar-se novamente.' });
      await loadData();
    } catch (cause) {
      toast({
        title: 'Erro',
        description: cause instanceof Error ? cause.message : 'Falha ao encerrar sessões.',
        variant: 'destructive',
      });
    } finally {
      setActionLoading(null);
    }
  };

  if (!employeeId) {
    return (
      <div className="text-center py-12 text-muted-foreground">
        <p>Salve o funcionário primeiro para visualizar os equipamentos.</p>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* DISPOSITIVOS RECENTES */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between">
            <CardTitle className="text-sm font-semibold uppercase tracking-wider flex items-center gap-2">
              <Smartphone className="h-4 w-4" />
              Dispositivos Recentes
            </CardTitle>
            <Button type="button" variant="ghost" size="sm" onClick={loadData}>
              <RefreshCw className="h-4 w-4" />
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          {devices.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-4">
              Nenhum dispositivo registrado nas batidas.
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Dispositivo</TableHead>
                  <TableHead>Última Batida</TableHead>
                  <TableHead>Localização</TableHead>
                  <TableHead className="text-center">Batidas</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {devices.map((device) => (
                  <TableRow key={device.device_id}>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        {getDeviceIcon(device.device_id)}
                        <span className="text-sm font-mono">{device.device_id}</span>
                      </div>
                    </TableCell>
                    <TableCell className="text-sm">
                      {format(new Date(device.last_used), "dd/MM/yyyy HH:mm", { locale: ptBR })}
                    </TableCell>
                    <TableCell>
                      {device.lat && device.lng ? (
                        <a
                          href={`https://maps.google.com/?q=${device.lat},${device.lng}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex items-center gap-1 text-sm text-primary hover:underline"
                        >
                          <MapPin className="h-3 w-3" />
                          {device.lat.toFixed(4)}, {device.lng.toFixed(4)}
                        </a>
                      ) : (
                        <span className="text-sm text-muted-foreground">—</span>
                      )}
                    </TableCell>
                    <TableCell className="text-center">
                      <Badge variant="secondary">{device.total_punches}</Badge>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {/* PORTAL DO FUNCIONÁRIO */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-sm font-semibold uppercase tracking-wider flex items-center gap-2">
            <Monitor className="h-4 w-4" />
            Portal do Funcionário
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center gap-4 flex-wrap">
            <div className="flex items-center gap-2">
              <span className="text-sm text-muted-foreground">Nível de Acesso:</span>
              <Badge variant={portalInfo.portal_nivel === 'nenhum' ? 'destructive' : 'secondary'}>
                {nivelLabels[portalInfo.portal_nivel] || portalInfo.portal_nivel}
              </Badge>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-sm text-muted-foreground">Senha Customizada:</span>
              <Badge variant={portalInfo.passwordConfigured ? 'default' : 'outline'}>
                {portalInfo.passwordConfigured ? 'Configurada' : 'Não configurada'}
              </Badge>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-sm text-muted-foreground">Sessões ativas:</span>
              <Badge variant="outline">{portalInfo.activeSessions}</Badge>
            </div>
          </div>

          <Separator />

          <div className="flex items-center gap-3 flex-wrap">
            <Input
              type="password"
              value={newPortalPassword}
              onChange={(event) => setNewPortalPassword(event.target.value)}
              placeholder="Senha inicial (mín. 10 caracteres)"
              className="max-w-xs"
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleSetPassword}
              disabled={actionLoading !== null}
            >
              {actionLoading === 'reset' ? (
                <Loader2 className="h-4 w-4 animate-spin mr-1" />
              ) : (
                <KeyRound className="h-4 w-4 mr-1" />
              )}
              Definir senha inicial
            </Button>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              onClick={handleForceDisconnect}
              disabled={actionLoading !== null}
            >
              {actionLoading === 'disconnect' ? (
                <Loader2 className="h-4 w-4 animate-spin mr-1" />
              ) : (
                <ShieldOff className="h-4 w-4 mr-1" />
              )}
              Forçar Desconexão
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* DIAGNÓSTICO DE CONEXÃO */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-sm font-semibold uppercase tracking-wider flex items-center gap-2">
            <Activity className="h-4 w-4" />
            Diagnóstico de Conexão
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Última batida */}
            <div className="flex items-start gap-3 p-3 rounded-lg bg-muted/50">
              <Clock className="h-5 w-5 text-muted-foreground mt-0.5" />
              <div>
                <p className="text-xs text-muted-foreground uppercase font-medium">Última Batida</p>
                {diagnostic.last_punch ? (
                  <>
                    <p className="text-sm font-medium">
                      {format(new Date(diagnostic.last_punch), "dd/MM/yyyy HH:mm:ss", { locale: ptBR })}
                    </p>
                    <Badge variant="outline" className="mt-1 text-xs">
                      {diagnostic.last_punch_type}
                    </Badge>
                  </>
                ) : (
                  <p className="text-sm text-muted-foreground">Nenhuma batida neste mês</p>
                )}
              </div>
            </div>

            {/* Batidas pendentes */}
            <div className="flex items-start gap-3 p-3 rounded-lg bg-muted/50">
              {diagnostic.pending_sync > 0 ? (
                <WifiOff className="h-5 w-5 text-destructive mt-0.5" />
              ) : (
                <Wifi className="h-5 w-5 text-primary mt-0.5" />
              )}
              <div>
                <p className="text-xs text-muted-foreground uppercase font-medium">Batidas Pendentes</p>
                <p className="text-sm font-medium">{diagnostic.pending_sync}</p>
                {diagnostic.pending_sync > 0 && (
                  <p className="text-xs text-destructive mt-1 flex items-center gap-1">
                    <AlertTriangle className="h-3 w-3" />
                    Possível problema de conexão
                  </p>
                )}
              </div>
            </div>

            {/* Status Sync */}
            <div className="flex items-start gap-3 p-3 rounded-lg bg-muted/50">
              {diagnostic.pending_sync === 0 ? (
                <CheckCircle2 className="h-5 w-5 text-primary mt-0.5" />
              ) : (
                <AlertTriangle className="h-5 w-5 text-destructive mt-0.5" />
              )}
              <div>
                <p className="text-xs text-muted-foreground uppercase font-medium">Status Sincronização</p>
                <p className="text-sm font-medium">
                  {diagnostic.pending_sync === 0 ? 'OK — Tudo sincronizado' : `${diagnostic.pending_sync} pendente(s)`}
                </p>
              </div>
            </div>

            {/* Total batidas mês */}
            <div className="flex items-start gap-3 p-3 rounded-lg bg-muted/50">
              <Activity className="h-5 w-5 text-muted-foreground mt-0.5" />
              <div>
                <p className="text-xs text-muted-foreground uppercase font-medium">Total Batidas no Mês</p>
                <p className="text-sm font-medium">{diagnostic.total_month}</p>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
