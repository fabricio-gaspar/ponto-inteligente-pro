/** Keep the auth callback outside HashRouter's fragment. */
export function recoveryRedirect(origin: string): string {
  return new URL('/auth-recovery', origin).toString();
}

export function isRecoveryCallback(href: string): boolean {
  const url = new URL(href);
  if (url.pathname !== '/auth-recovery') return false;
  const fragment = new URLSearchParams(url.hash.slice(1));
  return fragment.get('type') === 'recovery' &&
    Boolean(fragment.get('access_token') && fragment.get('refresh_token')) &&
    !fragment.has('error') && !fragment.has('error_description');
}

export function recoveryDestination(valid: boolean): string {
  return valid ? '/#/auth/reset-password' : '/#/auth?recuperacao=expirada';
}
