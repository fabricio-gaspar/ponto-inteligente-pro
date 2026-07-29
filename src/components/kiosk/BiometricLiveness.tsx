import React, { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Loader2, ShieldCheck, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { supabase } from '@/integrations/supabase/client';
import { requireActiveOrganizationId } from '@/services/organizationScope';
import '@aws-amplify/ui-react-liveness/styles.css';
import { kioskDeviceHeaders } from '@/services/kioskDeviceService';

const FaceLivenessDetectorCore = lazy(() =>
  import('@aws-amplify/ui-react-liveness').then((module) => ({
    default: module.FaceLivenessDetectorCore,
  })));

interface TemporaryCredentials {
  accessKeyId: string;
  secretAccessKey: string;
  sessionToken: string;
  expiration?: string;
}

interface CreatedSession {
  sessionId: string;
  providerSessionId: string;
  region: string;
  expiresAt: string;
  credentials: TemporaryCredentials;
}

interface BiometricLivenessProps {
  employeeId: string;
  employeeName: string;
  onVerified: (
    sessionId: string,
    scores: { livenessConfidence: number; faceConfidence: number },
  ) => Promise<void> | void;
  onCancel: () => void;
}

export function BiometricLiveness({
  employeeId,
  employeeName,
  onVerified,
  onCancel,
}: BiometricLivenessProps) {
  const [session, setSession] = useState<CreatedSession | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);

  useEffect(() => {
    let active = true;
    const createSession = async () => {
      try {
        const organizationId = requireActiveOrganizationId();
        const { data, error: invocationError } =
          await supabase.functions.invoke<CreatedSession>('biometric-session', {
            headers: kioskDeviceHeaders(),
            body: {
              action: 'create',
              organizationId,
              employeeId,
            },
          });
        if (invocationError || !data?.sessionId) {
          throw new Error(
            invocationError?.message || 'O provedor biométrico não iniciou a sessão.',
          );
        }
        if (active) setSession(data);
      } catch (cause) {
        if (active) {
          setError(cause instanceof Error
            ? cause.message
            : 'Não foi possível iniciar a prova de vida.');
        }
      }
    };
    void createSession();
    return () => { active = false; };
  }, [employeeId]);

  const credentialProvider = useMemo(() => {
    if (!session) return undefined;
    return async () => ({
      accessKeyId: session.credentials.accessKeyId,
      secretAccessKey: session.credentials.secretAccessKey,
      sessionToken: session.credentials.sessionToken,
      expiration: session.credentials.expiration
        ? new Date(session.credentials.expiration)
        : undefined,
    });
  }, [session]);

  const handleAnalysisComplete = useCallback(async () => {
    if (!session || checking) return;
    setChecking(true);
    setError(null);
    try {
      const organizationId = requireActiveOrganizationId();
      const { data, error: invocationError } = await supabase.functions.invoke<{
        passed: boolean;
        sessionId: string;
        livenessConfidence: number;
        faceConfidence: number;
      }>('biometric-session', {
        headers: kioskDeviceHeaders(),
        body: {
          action: 'result',
          organizationId,
          sessionId: session.sessionId,
        },
      });
      if (invocationError || !data?.passed) {
        throw new Error(
          invocationError?.message
          || 'A prova de vida ou a comparação facial não foi aprovada.',
        );
      }
      await onVerified(session.sessionId, {
        livenessConfidence: data.livenessConfidence,
        faceConfidence: data.faceConfidence,
      });
    } catch (cause) {
      setChecking(false);
      setError(cause instanceof Error
        ? cause.message
        : 'Não foi possível validar a biometria.');
    }
  }, [checking, onVerified, session]);

  if (error) {
    return (
      <div className="space-y-5 text-center">
        <AlertTriangle className="mx-auto h-14 w-14 text-destructive" />
        <div>
          <h2 className="text-xl font-semibold text-white">Validação não concluída</h2>
          <p className="mt-2 whitespace-pre-line text-sm text-white/70">{error}</p>
        </div>
        <Button className="w-full" variant="outline" onClick={onCancel}>
          <X className="mr-2 h-4 w-4" /> Voltar
        </Button>
      </div>
    );
  }

  if (!session || checking || !credentialProvider) {
    return (
      <div className="flex min-h-72 flex-col items-center justify-center gap-4 text-center">
        {checking
          ? <ShieldCheck className="h-14 w-14 animate-pulse text-primary" />
          : <Loader2 className="h-12 w-12 animate-spin text-primary" />}
        <div>
          <h2 className="text-xl font-semibold text-white">
            {checking ? 'Validando no servidor' : 'Preparando prova de vida'}
          </h2>
          <p className="mt-1 text-sm text-white/60">{employeeName}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="font-semibold text-white">Prova de vida</h2>
          <p className="text-xs text-white/60">{employeeName}</p>
        </div>
        <Button size="icon" variant="ghost" onClick={onCancel} aria-label="Cancelar">
          <X className="h-4 w-4" />
        </Button>
      </div>
      <div className="overflow-hidden rounded-xl bg-white text-slate-950">
        <Suspense fallback={(
          <div className="flex min-h-72 items-center justify-center">
            <Loader2 className="h-10 w-10 animate-spin" />
          </div>
        )}>
          <FaceLivenessDetectorCore
            sessionId={session.providerSessionId}
            region={session.region}
            onAnalysisComplete={handleAnalysisComplete}
            onUserCancel={onCancel}
            onError={(livenessError) => {
              setError(
                livenessError.error?.message
                || 'A câmera não concluiu a prova de vida.',
              );
            }}
            config={{ credentialProvider }}
          />
        </Suspense>
      </div>
    </div>
  );
}
