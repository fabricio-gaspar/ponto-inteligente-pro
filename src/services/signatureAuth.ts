import { supabase } from '@/integrations/supabase/client';

export async function validateSignaturePassword(employeeId: string, password: string): Promise<boolean> {
  const { data, error } = await supabase
    .from('employees')
    .select('portal_senha')
    .eq('id', employeeId)
    .maybeSingle();

  if (error || !data?.portal_senha) {
    return false;
  }

  const storedPassword = data.portal_senha as string;
  if (!storedPassword) return false;

  if (storedPassword.startsWith('$2')) {
    const { data: result, error: verifyError } = await supabase.functions.invoke('hash-portal-password', {
      body: { action: 'verify', senha: password, hash: storedPassword },
    });
    return !verifyError && Boolean(result?.valid);
  }

  return password === storedPassword;
}
