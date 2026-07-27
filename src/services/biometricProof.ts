export interface BiometricProofInput {
  employeeId: string;
  timestamp: string;
  punchType: string;
  deviceId?: string;
}

export async function buildSignedBiometricProof(input: BiometricProofInput): Promise<string> {
  const payload = JSON.stringify({
    employeeId: input.employeeId,
    timestamp: input.timestamp,
    punchType: input.punchType,
    deviceId: input.deviceId || '',
  });

  const data = new TextEncoder().encode(payload);
  const hashBuffer = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(hashBuffer))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

export async function verifySignedBiometricProof(input: BiometricProofInput, proof: string): Promise<boolean> {
  return (await buildSignedBiometricProof(input)) === proof;
}
