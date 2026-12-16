import { requiresBiometrics } from "../../../supabase/functions/_shared/biometric-policy";
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  House,
  Loader2,
  LogOut,
  MapPin,
  ScanFace,
  ShieldCheck,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { EmployeeHome } from '@/components/ponto/EmployeeHome';
import { supabase } from '@/integrations/supabase/client';
import type { Employee, Punch, PunchType } from '@/types';
import { useSystemConfig } from '@/hooks/useSystemConfig';
import { useOrganization } from '@/contexts/OrganizationContext';
import { useOrganizationCompanies } from '@/hooks/useOrganizationCompanies';
import {
  cacheEmployee,
  getConfig,
  getEmployeeByMatricula as getOfflineEmployee,
  getSyncStatus,
  getTodayPunches as getOfflinePunches,
  getUnsyncedPunches,
  saveConfig,
} from '@/services/offlineStorage';
import { cacheAllEmployees, startSyncLoop, stopSyncLoop } from '@/services/syncService';
import { kioskDeviceHeaders } from '@/services/kioskDeviceService';
import { workdayKey, zonedTime } from '@/services/workdayService';
import {
  queueOfflinePunch,
  recordSecurePunch,
  type SecurePunchResult,
} from '@/services/securePunchService';
import { BiometricLiveness } from './BiometricLiveness';
import { FacialIdentification, type IdentifiedEmployee } from './FacialIdentification';

type KioskView = 'identify' | 'processing' | 'face-identify' | 'liveness' | 'success' | 'error';
type KioskEmployee = Pick<Employee, 'id' | 'nome' | 'empresa_id'> &
  Partial<Pick<Employee, 'facial_enabled' | 'foto_base64'>>;
type DayPunch = Pick<Punch, 'id' | 'timestamp' | 'type' | 'idempotency_key'>;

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

function timelineLabel(type: PunchType): string {
  if (type === 'INICIO_INTERVALO') return 'Intervalo';
  if (type === 'FIM_INTERVALO') return 'Retorno';
  return punchLabel(type);
}

function validTimezone(timezone?: string): string {
  try {
    const value = timezone || 'America/Sao_Paulo';
    new Intl.DateTimeFormat('pt-BR', { timeZone: value });
    return value;
  } catch {
    return 'America/Sao_Paulo';
  }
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
  const { activeCompany, activeCompanyId, loading: loadingCompany } = useOrganizationCompanies();
  const [now, setNow] = useState(new Date());
  const [view, setView] = useState<KioskView>('identify');
  const [registration, setRegistration] = useState('');
  const [employee, setEmployee] = useState<KioskEmployee | null>(null);
  const [faceStream, setFaceStream] = useState<MediaStream | null>(null);
  const faceStreamRef = useRef<MediaStream | null>(null);
  const faceAttemptRef = useRef(0);
  const resetTimerRef = useRef<number | null>(null);
  const [biometricsRequired, setRequiresBiometrics] = useState(false);
  const [lastPunch, setLastPunch] = useState<Punch | null>(null);
  const [receipt, setReceipt] = useState<SecurePunchResult['receipt'] | null>(null);
  const [matchScore, setMatchScore] = useState<number | null>(null);
  const [message, setMessage] = useState('');
  const [online, setOnline] = useState(navigator.onLine);
  const [pendingSync, setPendingSync] = useState(0);
  const [dayPunches, setDayPunches] = useState<DayPunch[] | null>(null);
  const [dayPunchNotice, setDayPunchNotice] = useState<string | null>(null);
  const requireRegistration = activeCompany?.rep_config?.exigirMatriculaQuiosque !== false;
  const timezone = validTimezone(activeOrganization?.timezone || systemConfig.timezone);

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
    if (!activeOrganizationId || loadingCompany) return undefined;
    if (requireRegistration) void cacheAllEmployees();
    startSyncLoop(() => undefined, { refreshEmployees: requireRegistration });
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
  }, [activeOrganizationId, loadingCompany, requireRegistration]);

  const reset = useCallback(() => {
    if (resetTimerRef.current !== null) window.clearTimeout(resetTimerRef.current);
    resetTimerRef.current = null;
    faceAttemptRef.current += 1;
    faceStreamRef.current?.getTracks().forEach((track) => track.stop());
    faceStreamRef.current = null;
    setFaceStream(null);
    setView('identify');
    setRegistration('');
    setEmployee(null);
    setRequiresBiometrics(false);
    setLastPunch(null);
    setReceipt(null);
    setMatchScore(null);
    setMessage('');
    setDayPunches(null);
    setDayPunchNotice(null);
  }, []);

  const scopeRef = useRef(`${activeOrganizationId || ''}:${activeCompanyId || ''}`);
  useEffect(() => {
    const scope = `${activeOrganizationId || ''}:${activeCompanyId || ''}`;
    if (scopeRef.current !== scope) {
      scopeRef.current = scope;
      reset();
    }
  }, [activeOrganizationId, activeCompanyId, reset]);

  useEffect(() => () => {
    if (resetTimerRef.current !== null) window.clearTimeout(resetTimerRef.current);
    faceAttemptRef.current += 1;
    faceStreamRef.current?.getTracks().forEach((track) => track.stop());
  }, []);

  useEffect(() => {
    if (view !== 'success' || !employee || !lastPunch || !activeOrganizationId) return undefined;
    let active = true;
    const loadDayPunches = async () => {
      const referenceDay = workdayKey(lastPunch.timestamp, timezone, 0);
      const center = new Date(lastPunch.timestamp).getTime();
      const from = new Date(center - 36 * 60 * 60 * 1000).toISOString();
      const until = new Date(center + 36 * 60 * 60 * 1000).toISOString();
      let serverPunches: DayPunch[] = [];
      let localPunches: Punch[] = [];
      let notice: string | null = null;
      if (navigator.onLine) {
        try {
          const { data, error } = await supabase.from('punches')
            .select('id, timestamp, type, idempotency_key')
            .eq('organization_id', activeOrganizationId)
            .eq('employee_id', employee.id)
            .eq('status', 'ATIVO')
            .gte('timestamp', from)
            .lt('timestamp', until)
            .order('timestamp', { ascending: true });
          if (error) throw error;
          serverPunches = (data || []).map((punch) => ({ ...punch, type: punch.type as PunchType }));
        } catch {
          notice = 'Ponto registrado. Não foi possível carregar as demais marcações do dia.';
        }
      } else {
        notice = 'Sem conexão: outras marcações podem não estar disponíveis neste dispositivo.';
      }
      try {
        localPunches = (await getUnsyncedPunches()).filter((punch) =>
          punch.employee_id === employee.id && punch.organization_id === activeOrganizationId);
      } catch {
        notice ||= 'Algumas marcações pendentes podem não estar disponíveis neste dispositivo.';
      }
      const unique = new Map<string, DayPunch>();
      for (const punch of [...serverPunches, ...localPunches, lastPunch]) {
        if (workdayKey(punch.timestamp, timezone, 0) === referenceDay) {
          unique.set(punch.idempotency_key || punch.id, punch);
        }
      }
      if (active) {
        setDayPunches([...unique.values()].sort((a, b) => a.timestamp.localeCompare(b.timestamp)));
        setDayPunchNotice(notice);
      }
    };
    void loadDayPunches();
    return () => { active = false; };
  }, [view, employee, lastPunch, activeOrganizationId, timezone]);

  const handleFaceStart = async () => {
    if (!activeCompanyId || !activeCompany) {
      setMessage('Selecione um estabelecimento para usar o quiosque.');
      setView('error');
      return;
    }
    if (!navigator.onLine) {
      setMessage('O reconhecimento facial requer conexão com o servidor.');
      setView('error');
      return;
    }
    if (!requiresBiometrics(activeCompany.rep_config || {})) {
      setMessage('A biometria precisa estar habilitada nas configurações do estabelecimento.');
      setView('error');
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setMessage('Este dispositivo não oferece acesso seguro à câmera.');
      setView('error');
      return;
    }
    const attempt = ++faceAttemptRef.current;
    try {
      const camera = navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { facingMode: 'user', width: { ideal: 640, max: 1280 }, height: { ideal: 480, max: 960 } },
      });
      setMessage('Abrindo a câmera...');
      setView('processing');
      const stream = await camera;
      if (faceAttemptRef.current !== attempt) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      faceStreamRef.current = stream;
      setFaceStream(stream);
      setView('face-identify');
    } catch (cause) {
      if (faceAttemptRef.current !== attempt) return;
      setMessage(cause instanceof DOMException && cause.name === 'NotAllowedError'
        ? 'Permita o acesso à câmera para iniciar o reconhecimento facial.'
        : 'Não foi possível abrir a câmera. Verifique a conexão e a permissão do dispositivo.');
      setView('error');
    }
  };

  const handleFaceIdentified = useCallback((identified: IdentifiedEmployee) => {
    setEmployee({ id: identified.employeeId, nome: identified.employeeName, empresa_id: identified.companyId });
    setRequiresBiometrics(true);
    setView('liveness');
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
    selectedEmployee: KioskEmployee,
    biometricSessionId?: string,
    faceConfidence?: number,
    learningFrame?: string,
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
        if (activeOrganizationId && biometricSessionId && learningFrame) {
          void supabase.functions.invoke('biometric-session', {
            headers: kioskDeviceHeaders(),
            body: {
              action: 'learn', organizationId: activeOrganizationId,
              sessionId: biometricSessionId, frame: learningFrame,
            },
          }).then(({ error }) => {
            if (error) console.warn('Não foi possível atualizar a referência facial.');
          }).catch(() => console.warn('Não foi possível atualizar a referência facial.'));
        }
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
      resetTimerRef.current = window.setTimeout(reset, 15_000);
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

  if (view === 'identify' || (view === 'success' && employee && lastPunch)) {
    const identified = view === 'success' && employee && lastPunch;
    const startRegistration = () => {
      if (loadingCompany) return;
      if (requireRegistration) document.getElementById('kiosk-registration')?.focus();
      else void handleFaceStart();
    };
    const leaveKiosk = () => navigate('/dashboard');
    const date = new Intl.DateTimeFormat('pt-BR', {
      timeZone: timezone, weekday: 'long', day: 'numeric', month: 'long',
    }).format(now);
    const time = new Intl.DateTimeFormat('pt-BR', {
      timeZone: timezone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    }).format(now);
    const steps = identified
      ? (dayPunches || [lastPunch]).map((punch) => ({
        id: punch.id,
        label: timelineLabel(punch.type),
        time: zonedTime(punch.timestamp, timezone),
      }))
      : null;

    return (
      <EmployeeHome
        brand={systemConfig.systemTitle}
        logo={systemConfig.logo}
        employeeName={identified ? employee.nome : undefined}
        date={date.charAt(0).toLocaleUpperCase('pt-BR') + date.slice(1)}
        time={time}
        status={identified ? 'Ponto registrado' : loadingCompany ? 'Preparando quiosque' : 'Aguardando identificação'}
        steps={steps}
        timelineMessage={identified ? undefined : 'Toque para registrar seu ponto.'}
        location={activeCompany?.nome || activeOrganization?.nome}
        notice={identified ? dayPunches === null ? 'Carregando as demais marcações do dia…' : dayPunchNotice || undefined : !online ? `Offline • ${pendingSync} pendente(s)` : undefined}
        onRegister={identified ? reset : startRegistration}
        registerDisabled={!identified && loadingCompany}
        registerLabel={identified ? 'Concluir' : loadingCompany ? 'Carregando…' : 'Registrar ponto'}
        registerIcon={identified ? CheckCircle2 : ScanFace}
        registerAction={!identified && !loadingCompany && requireRegistration ? (
          <form className="employee-home__registration" onSubmit={(event) => { event.preventDefault(); void handleIdentify(); }}>
            <label htmlFor="kiosk-registration">Matrícula</label>
            <Input id="kiosk-registration" value={registration} onChange={(event) => setRegistration(event.target.value)}
              placeholder="Matrícula" inputMode="numeric" autoFocus />
            <button className="employee-home__register" type="submit" disabled={!registration.trim()}>Continuar</button>
          </form>
        ) : undefined}
        headerAction={!identified ? (
          <button type="button" className="employee-home__notification" onClick={leaveKiosk} aria-label="Sair do quiosque">
            <LogOut size={23} aria-hidden="true" />
          </button>
        ) : undefined}
        actions={!identified && !loadingCompany ? [
          { id: 'register', label: 'Marcar ponto', icon: ScanFace, onClick: startRegistration },
          { id: 'exit', label: 'Sair do quiosque', icon: LogOut, onClick: leaveKiosk },
        ] : []}
        navigation={!identified ? [
          { id: 'home', label: 'Início', icon: House, active: true, onClick: reset },
          { id: 'register', label: 'Registrar', icon: ScanFace, onClick: startRegistration },
          { id: 'exit', label: 'Sair', icon: LogOut, onClick: leaveKiosk },
        ] : []}
      >
        {identified && (
          <section className="employee-home__receipt" aria-label="Comprovante do registro">
            <h2><ShieldCheck size={19} aria-hidden="true" /> Comprovante</h2>
            <p>{employee.nome} · {punchLabel(lastPunch.type)} às {zonedTime(lastPunch.timestamp, timezone)}</p>
            {receipt ? (
              <>
                <p>Número: {receipt.number}</p>
                <p className="employee-home__receipt-note">Hash: {receipt.payloadHash}</p>
              </>
            ) : <p>Registro salvo offline; o comprovante será emitido na sincronização.</p>}
            {matchScore !== null && <p>Validação facial concluída</p>}
            <p className="employee-home__receipt-note">A tela volta ao início automaticamente em 15 segundos.</p>
          </section>
        )}
      </EmployeeHome>
    );
  }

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
          {view === 'processing' && (
            <div className="flex min-h-64 flex-col items-center justify-center gap-4 text-center">
              <Loader2 className="h-12 w-12 animate-spin text-primary" />
              <div>
                <h2 className="text-xl font-semibold">Processando</h2>
                <p className="mt-1 text-sm text-white/55">{message}</p>
              </div>
            </div>
          )}

          {view === 'face-identify' && faceStream && activeCompanyId && (
            <FacialIdentification
              companyId={activeCompanyId}
              stream={faceStream}
              onIdentified={handleFaceIdentified}
              onError={(error) => { setMessage(error); setView('error'); }}
              onCancel={reset}
            />
          )}

          {view === 'liveness' && employee && (
            <BiometricLiveness
              employeeId={employee.id}
              employeeName="Aguarde a validação."
              initialStream={faceStream}
              autoStart={Boolean(faceStream)}
              onCancel={reset}
              onVerified={async (sessionId, scores, learningFrame) => {
                await completePunch(employee, sessionId, scores.faceConfidence, learningFrame);
              }}
            />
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

      </main>
    </div>
  );
}

export default KioskMode;
