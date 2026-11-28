import { requiresBiometrics } from "../../../supabase/functions/_shared/biometric-policy";
import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  History,
  Loader2,
  LogOut,
  MapPin,
  ShieldCheck,
  User,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { supabase } from '@/integrations/supabase/client';
import type { Employee, Punch, PunchType } from '@/types';
import { useSystemConfig } from '@/hooks/useSystemConfig';
import { useOrganization } from '@/contexts/OrganizationContext';
import {
  cacheEmployee,
  getConfig,
  getEmployeeByMatricula as getOfflineEmployee,
  getSyncStatus,
  getTodayPunches as getOfflinePunches,
  saveConfig,
} from '@/services/offlineStorage';
import { cacheAllEmployees, startSyncLoop, stopSyncLoop } from '@/services/syncService';
import {
  queueOfflinePunch,
  recordSecurePunch,
  type SecurePunchResult,
} from '@/services/securePunchService';
import { BiometricLiveness } from './BiometricLiveness';
import { KioskHistory } from './KioskHistory';

type KioskView = 'identify' | 'processing' | 'liveness' | 'success' | 'error';

interface CompanyPunchConfig {
  validacaoBiometrica?: boolean;
  biometriaAtiva?: boolean;
  biometriaObrigatoria?: boolean;
  permitir_geolocalizacao?: boolean;
}

function nextPunchType(count: number): PunchType {
  return count % 2 === 0 ? 'ENTRADA' : 'SAIDA';
}

function punchLabel(type: PunchType): string {
  return type === 'ENTRADA' || type === 'FIM_INTERVALO' ? 'Entrada' : 'Saída';
}

async function location(): Promise<{ latitude?: number; longitude?: number }> {
  if (!navigator.geolocation) return {};
  try {
    const position = await new Promise<GeolocationPosition>((resolve, reject) =>
      navigator.geolocation.getCurrentPosition(resolve, reject, {
        enableHighAccuracy: true,
        timeout: 7_000,
        maximumAge: 30_000,
      }));
    return {
      latitude: position.coords.latitude,
      longitude: position.coords.longitude,
    };
  } catch {
    return {};
  }
}

export function KioskMode() {
  const navigate = useNavigate();
  const { config: systemConfig } = useSystemConfig();
  const { activeOrganization, activeOrganizationId } = useOrganization();
  const [now, setNow] = useState(new Date());
  const [view, setView] = useState<KioskView>('identify');
  const [registration, setRegistration] = useState('');
  const [employee, setEmployee] = useState<Employee | null>(null);
  const [biometricsRequired, setRequiresBiometrics] = useState(false);
  const [lastPunch, setLastPunch] = useState<Punch | null>(null);
  const [receipt, setReceipt] = useState<SecurePunchResult['receipt'] | null>(null);
  const [matchScore, setMatchScore] = useState<number | null>(null);
  const [message, setMessage] = useState('');
  const [online, setOnline] = useState(navigator.onLine);
  const [pendingSync, setPendingSync] = useState(0);
  const [showHistory, setShowHistory] = useState(false);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1_000);
    const handleOnline = () => setOnline(true);
    const handleOffline = () => setOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  useEffect(() => {
    if (!activeOrganizationId) return undefined;
    void cacheAllEmployees();
    startSyncLoop(() => undefined);
    const updateStatus = async () => {
      try {
        setPendingSync((await getSyncStatus()).pending);
      } catch {
        setPendingSync(0);
      }
    };
    void updateStatus();
    const timer = window.setInterval(updateStatus, 5_000);
    return () => {
      window.clearInterval(timer);
      stopSyncLoop();
    };
  }, [activeOrganizationId]);

  const reset = useCallback(() => {
    setView('identify');
    setRegistration('');
    setEmployee(null);
    setRequiresBiometrics(false);
    setLastPunch(null);
    setReceipt(null);
    setMatchScore(null);
    setMessage('');
  }, []);

  const employeeByRegistration = async (value: string): Promise<Employee | null> => {
    if (!activeOrganizationId) return null;
    if (!navigator.onLine) return getOfflineEmployee(value);
    const { data, error } = await supabase
      .from('employees')
      .select('*')
      .eq('organization_id', activeOrganizationId)
      .eq('matricula', value)
      .eq('ativo', true)
      .maybeSingle();
    if (error) throw error;
    if (data) await cacheEmployee(data);
    return data as Employee | null;
  };

  const companyConfig = async (companyId: string): Promise<CompanyPunchConfig> => {
    const cacheKey = `kiosk-company:${companyId}`;
    if (!navigator.onLine) return (await getConfig<CompanyPunchConfig>(cacheKey)) || {};
    const { data, error } = await supabase
      .from('companies')
      .select('rep_config')
      .eq('organization_id', activeOrganizationId!)
      .eq('id', companyId)
      .single();
    if (error) throw error;
    const config = (data.rep_config || {}) as CompanyPunchConfig;
    await saveConfig(cacheKey, config);
    return config;
  };

  const todayPunchCount = async (employeeId: string): Promise<number> => {
    let serverPunches: Array<{ id: string }> = [];
    if (navigator.onLine) {
      const start = new Date();
      start.setHours(start.getHours() - 30);
      const { data } = await supabase
        .from('punches')
        .select('id')
        .eq('organization_id', activeOrganizationId!)
        .eq('employee_id', employeeId)
        .eq('status', 'ATIVO')
        .gte('timestamp', start.toISOString());
      serverPunches = data || [];
    }
    const localPunches = await getOfflinePunches(employeeId).catch(() => []);
    return serverPunches.length + localPunches.filter((punch) => !punch.synced).length;
  };

  const completePunch = async (
    selectedEmployee: Employee,
    biometricSessionId?: string,
    faceConfidence?: number,
  ) => {
    setView('processing');
    setMessage('Registrando e emitindo comprovante...');
    try {
      const type = nextPunchType(await todayPunchCount(selectedEmployee.id));
      const coordinates = await location();
      if (navigator.onLine) {
        const result = await recordSecurePunch({
          employeeId: selectedEmployee.id,
          type,
          source: 'kiosk',
          latitude: coordinates.latitude,
          longitude: coordinates.longitude,
          biometricSessionId,
        });
        setLastPunch(result.punch);
        setReceipt(result.receipt);
      } else {
        if (biometricsRequired) {
          throw new Error(
            'A biometria desta empresa exige conexão ou terminal facial autorizado.',
          );
        }
        const queued = await queueOfflinePunch({
          employeeId: selectedEmployee.id,
          type,
          source: 'offline',
          latitude: coordinates.latitude,
          longitude: coordinates.longitude,
        });
        setLastPunch(queued);
        setReceipt(null);
      }
      setMatchScore(faceConfidence ?? null);
      setView('success');
      window.setTimeout(reset, 8_000);
    } catch (cause) {
      setMessage(cause instanceof Error
        ? cause.message
        : 'Não foi possível confirmar o registro.');
      setView('error');
    }
  };

  const handleIdentify = async () => {
    if (!registration.trim()) return;
    setView('processing');
    setMessage('Localizando funcionário e regras da empresa...');
    try {
      const selectedEmployee = await employeeByRegistration(registration.trim());
      if (!selectedEmployee) throw new Error('Funcionário não encontrado ou inativo.');
      const config = await companyConfig(selectedEmployee.empresa_id);
      const biometricRequired = requiresBiometrics(config);
      setEmployee(selectedEmployee);
      setRequiresBiometrics(biometricRequired);
      if (biometricRequired) {
        if (
          !selectedEmployee.facial_enabled
          || !selectedEmployee.foto_base64
        ) {
          throw new Error(
            'A empresa exige biometria, mas o cadastro facial está incompleto.',
          );
        }
        if (!navigator.onLine) {
          throw new Error(
            'Sem conexão para prova de vida. Utilize um terminal facial autorizado.',
          );
        }
        setView('liveness');
      } else {
        await completePunch(selectedEmployee);
      }
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : 'Identificação não concluída.');
      setView('error');
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-950 via-slate-900 to-slate-950 p-4 text-white">
      <header className="mx-auto flex max-w-6xl items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-3">
          {systemConfig.logo ? (
            <img src={systemConfig.logo} alt="" className="h-11 w-11 rounded-xl object-contain" />
          ) : (
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary">
              <Clock className="h-6 w-6" />
            </div>
          )}
          <div className="min-w-0">
            <h1 className="truncate font-semibold">{systemConfig.systemTitle}</h1>
            <p className="truncate text-xs text-white/50">{activeOrganization?.nome}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span className={`flex items-center gap-1 rounded-full px-3 py-1 text-xs ${
            online ? 'bg-emerald-500/15 text-emerald-300' : 'bg-amber-500/15 text-amber-300'
          }`}>
            {online ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
            {online ? 'Online' : `Offline • ${pendingSync} pendente(s)`}
          </span>
          <Button
            size="icon"
            variant="ghost"
            title="Sair do quiosque"
            onClick={() => navigate('/dashboard')}
          >
            <LogOut className="h-4 w-4" />
          </Button>
        </div>
      </header>

      <main className="mx-auto flex min-h-[calc(100vh-5rem)] max-w-3xl flex-col items-center justify-center py-8">
        <div className="mb-8 text-center">
          <p className="font-mono text-6xl font-bold tracking-tight sm:text-8xl">
            {now.toLocaleTimeString('pt-BR', {
              hour: '2-digit',
              minute: '2-digit',
              second: '2-digit',
            })}
          </p>
          <p className="mt-2 capitalize text-white/55">
            {now.toLocaleDateString('pt-BR', {
              weekday: 'long',
              day: '2-digit',
              month: 'long',
              year: 'numeric',
            })}
          </p>
        </div>

        <section className="w-full max-w-xl rounded-3xl border border-white/10 bg-white/[0.06] p-6 shadow-2xl backdrop-blur sm:p-8">
          {view === 'identify' && (
            <div className="space-y-6 text-center">
              <div>
                <User className="mx-auto h-14 w-14 text-primary" />
                <h2 className="mt-3 text-2xl font-semibold">Registrar ponto</h2>
                <p className="mt-1 text-sm text-white/55">
                  Informe sua matrícula para aplicar as regras da sua empresa
                </p>
              </div>
              <Input
                value={registration}
                onChange={(event) => setRegistration(event.target.value)}
                onKeyDown={(event) => event.key === 'Enter' && handleIdentify()}
                placeholder="Matrícula"
                inputMode="numeric"
                autoFocus
                className="h-16 border-white/15 bg-black/20 text-center font-mono text-2xl tracking-widest text-white placeholder:text-white/30"
              />
              <Button
                size="lg"
                className="h-14 w-full text-base"
                disabled={!registration.trim()}
                onClick={handleIdentify}
              >
                Continuar
              </Button>
            </div>
          )}

          {view === 'processing' && (
            <div className="flex min-h-64 flex-col items-center justify-center gap-4 text-center">
              <Loader2 className="h-12 w-12 animate-spin text-primary" />
              <div>
                <h2 className="text-xl font-semibold">Processando</h2>
                <p className="mt-1 text-sm text-white/55">{message}</p>
              </div>
            </div>
          )}

          {view === 'liveness' && employee && (
            <BiometricLiveness
              employeeId={employee.id}
              employeeName={employee.nome}
              onCancel={reset}
              onVerified={async (sessionId, scores) => {
                await completePunch(employee, sessionId, scores.faceConfidence);
              }}
            />
          )}

          {view === 'success' && employee && lastPunch && (
            <div className="space-y-5 text-center">
              <CheckCircle2 className="mx-auto h-16 w-16 text-emerald-400" />
              <div>
                <h2 className="text-2xl font-semibold">Ponto registrado</h2>
                <p className="mt-1 text-white/60">{employee.nome}</p>
              </div>
              <div className="grid grid-cols-2 gap-3 text-left">
                <div className="rounded-xl bg-black/20 p-3">
                  <p className="text-xs text-white/45">Tipo</p>
                  <p className="font-medium">{punchLabel(lastPunch.type)}</p>
                </div>
                <div className="rounded-xl bg-black/20 p-3">
                  <p className="text-xs text-white/45">Horário</p>
                  <p className="font-mono font-medium">
                    {new Date(lastPunch.timestamp).toLocaleTimeString('pt-BR')}
                  </p>
                </div>
              </div>
              <div className="rounded-xl border border-white/10 bg-black/20 p-4 text-left text-xs">
                <div className="mb-2 flex items-center gap-2 font-semibold text-white/80">
                  <ShieldCheck className="h-4 w-4 text-primary" />
                  Comprovante
                </div>
                {receipt ? (
                  <>
                    <p>Número: <span className="font-mono">{receipt.number}</span></p>
                    <p className="mt-1 break-all text-white/45">
                      Hash: {receipt.payloadHash}
                    </p>
                  </>
                ) : (
                  <p className="text-amber-300">
                    Registro salvo offline; o comprovante será emitido na sincronização.
                  </p>
                )}
                {matchScore !== null && (
                  <p className="mt-1 text-emerald-300">
                    Correspondência facial: {matchScore.toFixed(1)}%
                  </p>
                )}
                <p className="mt-2 flex items-center gap-1 text-white/45">
                  <MapPin className="h-3.5 w-3.5" /> Evidências processadas pelo servidor
                </p>
              </div>
              <Button variant="outline" className="w-full" onClick={reset}>
                Novo registro
              </Button>
            </div>
          )}

          {view === 'error' && (
            <div className="space-y-5 text-center">
              <AlertTriangle className="mx-auto h-16 w-16 text-amber-400" />
              <div>
                <h2 className="text-xl font-semibold">Registro não concluído</h2>
                <p className="mt-2 whitespace-pre-line text-sm text-white/60">{message}</p>
              </div>
              <Button className="w-full" variant="outline" onClick={reset}>
                Tentar novamente
              </Button>
            </div>
          )}
        </section>

        <Button
          variant="ghost"
          className="mt-5 text-white/55"
          onClick={() => setShowHistory(true)}
        >
          <History className="mr-2 h-4 w-4" /> Histórico do dia
        </Button>
      </main>
      <KioskHistory open={showHistory} onClose={() => setShowHistory(false)} />
    </div>
  );
}

export default KioskMode;
