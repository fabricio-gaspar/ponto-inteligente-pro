// Uses only a disposable local backend and synthetic employees.
import assert from 'node:assert/strict';
const base = process.env.PONTO_TEST_HTTP_URL;
if (process.env.PONTO_TEST_DISPOSABLE !== '1' || !base ||
    !['127.0.0.1', 'localhost'].includes(new URL(base).hostname)) throw new Error('Ambiente HTTP descartável não indicado');
const company = '40000000-0000-4000-8000-000000000001';
const wrongCompany = '40000000-0000-4000-8000-000000000002';
const original = 'senha-sintetica-123';
const replacement = 'nova-senha-sintetica-456';
async function request(body, token) {
  const res = await fetch(base, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { 'x-portal-token': token } : {}) }, body: JSON.stringify(body), signal: AbortSignal.timeout(15000) });
  return { status: res.status, data: await res.json() };
}
const login = async (targetCompany, password = original) => request({ action: 'login', organizationSlug: 'qa', identificador: '9001', senha: password, sessionScope: 'kiosk_biometric', companyId: targetCompany });
assert.equal((await request({ action: 'login', organizationSlug: 'qa', identificador: '9001', senha: original })).status, 401);
assert.equal((await login(wrongCompany)).status, 401);
const session = await login(company);
assert.equal(session.status, 200);
assert.equal(session.data.employee.must_change_password, true);
assert.ok(Date.parse(session.data.expiresAt) - Date.now() <= 5 * 60_000);
const token = session.data.token;
assert.equal((await request({ action: 'dados' }, token)).status, 403);
assert.equal((await request({ action: 'consentimento' }, token)).status, 403);
assert.equal((await request({ action: 'alterar-senha', senha: original, novaSenha: replacement }, token)).status, 200);
const term = await request({ action: 'consentimento' }, token);
assert.equal(term.status, 200);
assert.match(term.data.termHash, /^[0-9a-f]{64}$/);
assert.equal((await request({ action: 'consentir-biometria', senha: replacement, confirmed: true, termVersion: 'antiga', termHash: term.data.termHash }, token)).status, 409);
assert.equal((await request({ action: 'consentir-biometria', senha: replacement, confirmed: true, termVersion: term.data.version, termHash: 'f'.repeat(64) }, token)).status, 409);
assert.equal((await request({ action: 'consentir-biometria', senha: 'incorreta', confirmed: true, termVersion: term.data.version, termHash: term.data.termHash }, token)).status, 401);
assert.equal((await request({ action: 'consentir-biometria', senha: replacement, confirmed: true, termVersion: term.data.version, termHash: term.data.termHash }, token)).status, 200);
assert.equal((await request({ action: 'logout' }, token)).status, 200);
assert.equal((await request({ action: 'consentimento' }, token)).status, 401);
console.log('Serviço HTTP: identificação, escopo, troca de senha, versão, aceite e logout validados.');
