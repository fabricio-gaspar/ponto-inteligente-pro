import { useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { isRecoveryCallback, recoveryDestination } from '@/services/passwordRecovery';

// Capture only the validity of the callback before the auth client clears the fragment.
const validCallback = isRecoveryCallback(window.location.href);

export default function RecoveryCallback() {
  useEffect(() => {
    let active = true;
    async function finish() {
      try {
        const { error } = await supabase.auth.initialize();
        const { data, error: sessionError } = await supabase.auth.getSession();
        if (active) window.location.replace(recoveryDestination(
          validCallback && !error && !sessionError && Boolean(data.session),
        ));
      } catch {
        if (active) window.location.replace(recoveryDestination(false));
      }
    }
    void finish();
    return () => { active = false; };
  }, []);

  return <main role="status" className="min-h-screen grid place-items-center">Verificando o link de recuperação...</main>;
}
