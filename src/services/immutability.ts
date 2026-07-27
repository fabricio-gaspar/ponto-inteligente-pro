export interface ImmutabilityState {
  locked?: boolean;
  lockedAt?: string;
  signedAt?: string;
}

export function isPunchImmutableForPeriod(state: ImmutabilityState): boolean {
  return Boolean(state.locked || state.lockedAt || state.signedAt);
}
