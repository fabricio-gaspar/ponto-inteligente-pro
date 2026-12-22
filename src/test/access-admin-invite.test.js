import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { TextEncoder as NodeTextEncoder } from 'node:util';
import { beforeAll, beforeEach, afterAll, describe, expect, it, vi } from 'vitest';

// Bundle the actual Edge Function and authorization helper in memory. Only the
// Supabase transport and an unrelated password library are replaced; no network
// or real environment variables are used by these tests.
const require = createRequire(import.meta.url);
const orgA = '10000000-0000-0000-0000-000000000001';
const orgB = '10000000-0000-0000-0000-000000000002';
const actorId = '20000000-0000-0000-0000-000000000001';
const targetId = '20000000-0000-0000-0000-000000000002';
const otherOwnerId = '20000000-0000-0000-0000-000000000003';
const newUserId = '20000000-0000-0000-0000-000000000004';
const targetEmail = 'pessoa@example.test';

let handler;
let state;

function membership(organizationId, userId, role, ativo = true) {
  return { organization_id: organizationId, user_id: userId, role, ativo };
}

function query(table) {
  let operation = 'select';
  let values;
  let countOnly = false;
  let returning = false;
  const filters = [];
  const matches = row => filters.every(([key, value]) => row[key] === value);

  const execute = (single = false) => {
    if (operation === 'select' && table === 'organization_memberships' && state.failMembershipRead &&
      filters.some(([key, value]) => key === 'user_id' && value === targetId)) {
      return { data: null, error: { message: 'consulta indisponível' }, count: null };
    }
    const rows = state.tables[table] || [];
    if (operation === 'select') {
      const found = rows.filter(matches);
      return { data: countOnly ? null : single ? found[0] || null : found, error: null, count: found.length };
    }
    if (table === 'organization_memberships' && state.beforeMembershipWrite) {
      const before = state.beforeMembershipWrite;
      state.beforeMembershipWrite = null;
      before(operation, values);
    }
    if (operation === 'insert' || operation === 'upsert') {
      const existing = table === 'organization_memberships'
        ? rows.find(row => row.organization_id === values.organization_id && row.user_id === values.user_id)
        : undefined;
      if (existing && operation === 'insert') return { data: null, error: { code: '23505', message: 'vínculo existente' } };
      const row = existing || { ...values };
      if (existing) Object.assign(existing, values);
      else rows.push(row);
      state.writes.push({ table, operation });
      return { data: returning ? single ? row : [row] : null, error: null };
    }
    if (operation === 'update') {
      const found = rows.filter(matches);
      found.forEach(row => Object.assign(row, values));
      if (found.length) state.writes.push({ table, operation });
      return { data: returning ? single ? found[0] || null : found : null, error: null };
    }
    throw new Error(`Operação de teste inesperada: ${operation}`);
  };
  const builder = {
    select: (_fields, options) => {
      if (operation !== 'select') returning = true;
      countOnly = Boolean(options?.head);
      return builder;
    },
    eq: (key, value) => { filters.push([key, value]); return builder; },
    insert: row => { operation = 'insert'; values = row; return builder; },
    upsert: row => { operation = 'upsert'; values = row; return builder; },
    update: row => { operation = 'update'; values = row; return builder; },
    maybeSingle: async () => execute(true),
    then: (resolvePromise, rejectPromise) => Promise.resolve(execute()).then(resolvePromise, rejectPromise),
  };
  return builder;
}

const client = {
  from: query,
  rpc: async (name, args) => {
    state.rpcCalls.push({ name, args });
    return state.rpcResult;
  },
  auth: {
    getUser: async () => ({ data: { user: { id: state.actorId } }, error: null }),
    admin: {
      listUsers: async () => ({ data: { users: state.authUsers }, error: null }),
      inviteUserByEmail: async email => {
        state.invitations.push(email);
        return { data: { user: { id: newUserId, email } }, error: null };
      },
    },
  },
};

beforeAll(async () => {
  // esbuild requires TextEncoder to return a Uint8Array from this jsdom realm.
  vi.stubGlobal('TextEncoder', class extends NodeTextEncoder {
    encode(value) { return Uint8Array.from(super.encode(value)); }
  });
  const { build } = await import('esbuild');
  vi.stubGlobal('__accessAdminTestClient', client);
  vi.stubGlobal('Deno', {
    serve: callback => { handler = callback; },
    env: { get: () => 'synthetic-test-value' },
  });
  const bundle = await build({
    entryPoints: [resolve('supabase/functions/access-admin/index.ts')],
    bundle: true,
    write: false,
    format: 'cjs',
    platform: 'node',
    plugins: [{
      name: 'access-admin-test-transport',
      setup(builder) {
        builder.onResolve({ filter: /^npm:zod@4\.6\.6$/ }, () => ({ path: require.resolve('zod') }));
        builder.onResolve({ filter: /^npm:bcryptjs@3\.0\.3$/ }, () => ({ path: 'bcrypt', namespace: 'synthetic' }));
        builder.onResolve({ filter: /^https:\/\/esm\.sh\/@supabase\/supabase-js@2$/ }, () => ({ path: 'supabase', namespace: 'synthetic' }));
        builder.onLoad({ filter: /^bcrypt$/, namespace: 'synthetic' }, () => ({ contents: 'export default {}', loader: 'js' }));
        builder.onLoad({ filter: /^supabase$/, namespace: 'synthetic' }, () => ({
          contents: 'export const createClient = () => globalThis.__accessAdminTestClient;', loader: 'js',
        }));
      },
    }],
  });
  const module = { exports: {} };
  new Function('module', 'exports', bundle.outputFiles[0].text)(module, module.exports);
});

afterAll(() => vi.unstubAllGlobals());

beforeEach(() => {
  state = {
    actorId,
    authUsers: [{ id: actorId, email: 'admin@example.test' }, { id: targetId, email: targetEmail }],
    tables: {
      platform_administrators: [],
      organization_memberships: [membership(orgA, actorId, 'admin'), membership(orgA, targetId, 'owner')],
      audit_logs: [],
    },
    writes: [],
    invitations: [],
    failMembershipRead: false,
    beforeMembershipWrite: null,
    rpcCalls: [],
    rpcResult: { data: true, error: null },
  };
});

function request(body) {
  return new Request('https://example.test/access-admin', {
    method: 'POST',
    headers: { authorization: 'Bearer synthetic-session', 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

const invite = (organizationId, role, email = targetEmail) => handler(request({
  action: 'invite', organizationId, role, email, confirmed: true,
}));
const roleChange = (organizationId, userId, role) => handler(request({
  action: 'change-role', organizationId, userId, role,
}));
const member = (organizationId, userId) => state.tables.organization_memberships.find(row =>
  row.organization_id === organizationId && row.user_id === userId);

describe('proteção de proprietário no convite', () => {
  it.each(['admin', 'manager', 'operator', 'auditor'])('impede administrador de alterar proprietário para %s', async role => {
    const response = await invite(orgA, role);
    expect(response.status).toBe(403);
    expect(member(orgA, targetId)).toMatchObject({ role: 'owner', ativo: true });
    expect(state.writes).toEqual([]);
  });

  it.each(['owner', 'platform_admin'])('protege o último proprietário contra convite por %s', async actorRole => {
    if (actorRole === 'owner') state.actorId = targetId;
    else state.tables.platform_administrators.push({ user_id: actorId });
    const response = await invite(orgA, 'operator');
    expect(response.status).toBe(409);
    expect(member(orgA, targetId).role).toBe('owner');
    expect(state.writes).toEqual([]);
  });

  it('encaminha alterações autorizadas de proprietário para a ação própria, inclusive com outros proprietários', async () => {
    member(orgA, actorId).role = 'owner';
    const response = await invite(orgA, 'manager');
    expect(response.status).toBe(409);
    expect((await response.json()).error).toMatch(/perfil|controle de acesso/i);
    expect(member(orgA, targetId).role).toBe('owner');

    const authorizedChange = await roleChange(orgA, targetId, 'manager');
    expect(authorizedChange.status).toBe(200);
    expect(state.rpcCalls).toEqual([{ name: 'manage_organization_member', args: {
      p_organization_id: orgA, p_actor_id: actorId, p_user_id: targetId, p_action: 'change-role', p_role: 'manager',
    } }]);
  });

  it('propaga a recusa transacional de último proprietário', async () => {
    state.tables.platform_administrators.push({ user_id: actorId });
    state.tables.organization_memberships.push(membership(orgB, otherOwnerId, 'owner'));
    state.rpcResult = { data: null, error: { code: 'P4105' } };
    const response = await roleChange(orgA, targetId, 'operator');
    expect(response.status).toBe(409);
    expect(member(orgA, targetId).role).toBe('owner');
    expect(member(orgB, otherOwnerId).role).toBe('owner');
  });

  it('não altera proprietário promovido enquanto o convite estava em andamento', async () => {
    member(orgA, targetId).role = 'operator';
    state.beforeMembershipWrite = () => { member(orgA, targetId).role = 'owner'; };
    const response = await invite(orgA, 'manager');
    expect(response.status).toBe(409);
    expect(member(orgA, targetId).role).toBe('owner');
    expect(state.writes).toEqual([]);
  });

  it('recusa conflito de criação em vez de sobrescrever um novo vínculo de proprietário', async () => {
    state.tables.organization_memberships = state.tables.organization_memberships.filter(row => row.user_id !== targetId);
    state.beforeMembershipWrite = () => state.tables.organization_memberships.push(membership(orgA, targetId, 'owner'));
    const response = await invite(orgA, 'operator');
    expect(response.status).toBe(409);
    expect(member(orgA, targetId).role).toBe('owner');
    expect(state.writes).toEqual([]);
  });

  it('não grava quando a consulta do vínculo falha', async () => {
    state.failMembershipRead = true;
    const response = await invite(orgA, 'operator');
    expect(response.ok).toBe(false);
    expect(member(orgA, targetId).role).toBe('owner');
    expect(state.writes).toEqual([]);
  });

  it.each(['manager', 'operator', 'auditor'])('nega convite ao perfil %s', async actorRole => {
    member(orgA, actorId).role = actorRole;
    const response = await invite(orgA, 'operator');
    expect(response.status).toBe(403);
    expect(state.writes).toEqual([]);
  });

  it('nega acesso ao tenant sem vínculo e mantém seus dados intactos', async () => {
    state.tables.organization_memberships.push(membership(orgB, targetId, 'owner'));
    const response = await invite(orgB, 'operator');
    expect(response.status).toBe(403);
    expect(member(orgB, targetId).role).toBe('owner');
    expect(state.writes).toEqual([]);
  });

  it('nega a atribuição de proprietário por administrador', async () => {
    member(orgA, targetId).role = 'operator';
    const response = await invite(orgA, 'owner');
    expect(response.status).toBe(403);
    expect(member(orgA, targetId).role).toBe('operator');
    expect(state.writes).toEqual([]);
  });

  it.each(['owner', 'platform_admin'])('permite a %s manter e reativar um proprietário', async actorRole => {
    if (actorRole === 'owner') member(orgA, actorId).role = 'owner';
    else state.tables.platform_administrators.push({ user_id: actorId });
    member(orgA, targetId).ativo = false;
    const response = await invite(orgA, 'owner');
    expect(response.status).toBe(201);
    expect(await response.json()).toMatchObject({ userId: targetId, invitationSent: false });
    expect(member(orgA, targetId)).toMatchObject({ role: 'owner', ativo: true });
  });

  it('permite ao proprietário atribuir o perfil a um vínculo existente', async () => {
    member(orgA, actorId).role = 'owner';
    member(orgA, targetId).role = 'operator';
    const response = await invite(orgA, 'owner');
    expect(response.status).toBe(201);
    expect(member(orgA, targetId)).toMatchObject({ role: 'owner', ativo: true });
  });

  it.each(['admin', 'manager', 'operator', 'auditor'])('permite ao administrador vincular o perfil %s', async role => {
    member(orgA, targetId).role = 'operator';
    const response = await invite(orgA, role);
    expect(response.status).toBe(201);
    expect(member(orgA, targetId)).toMatchObject({ role, ativo: true });
  });

  it('preserva a atualização e reativação autorizada de não proprietários, isolada por tenant', async () => {
    member(orgA, targetId).role = 'operator';
    member(orgA, targetId).ativo = false;
    state.tables.organization_memberships.push(membership(orgB, targetId, 'owner'));
    const response = await invite(orgA, 'manager');
    expect(response.status).toBe(201);
    expect(member(orgA, targetId)).toMatchObject({ role: 'manager', ativo: true });
    expect(member(orgB, targetId)).toMatchObject({ role: 'owner', ativo: true });
    expect(state.invitations).toEqual([]);
    expect(state.tables.audit_logs).toContainEqual(expect.objectContaining({
      organization_id: orgA, user_id: actorId, entity_id: targetId, action: 'ORGANIZATION_USER_INVITED',
    }));
  });

  it('exige confirmação antes de enviar qualquer convite', async () => {
    const response = await handler(request({
      action: 'invite', organizationId: orgA, role: 'operator', email: 'novo@example.test', confirmed: false,
    }));
    expect(response.status).toBe(400);
    expect(state.writes).toEqual([]);
    expect(state.invitations).toEqual([]);
  });

  it('mantém o convite de uma conta nova com envio simulado', async () => {
    const response = await invite(orgA, 'operator', 'novo@example.test');
    expect(response.status).toBe(201);
    expect(await response.json()).toMatchObject({ userId: newUserId, invitationSent: true });
    expect(member(orgA, newUserId)).toMatchObject({ role: 'operator', ativo: true });
    expect(state.invitations).toEqual(['novo@example.test']);
  });
});

describe('operações de membros pelo backend', () => {
  it('envia desativação para a transação usando o ator autenticado', async () => {
    const response = await handler(request({ action: 'deactivate', organizationId: orgA, userId: targetId }));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ success: true });
    expect(state.rpcCalls).toEqual([{ name: 'manage_organization_member', args: {
      p_organization_id: orgA, p_actor_id: actorId, p_user_id: targetId, p_action: 'deactivate', p_role: null,
    } }]);
    expect(state.writes).toEqual([]);
  });

  it.each([
    ['P4100', 400, /inválido/i], ['P4101', 403, /permissão/i],
    ['P4102', 404, /não encontrado/i], ['P4103', 403, /proprietário/i],
    ['P4104', 409, /próprio acesso/i], ['P4105', 409, /ao menos um proprietário/i],
    ['P4106', 500, /transação incompatível/i],
  ])('traduz o erro transacional %s sem simular sucesso', async (code, status, message) => {
    state.rpcResult = { data: null, error: { code } };
    const response = await handler(request({ action: 'deactivate', organizationId: orgA, userId: targetId }));
    expect(response.status).toBe(status);
    expect((await response.json()).error).toMatch(message);
  });

  it('reporta falha inesperada da transação como erro interno', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      state.rpcResult = { data: null, error: { code: '42501', message: 'falha de auditoria' } };
      const response = await roleChange(orgA, targetId, 'operator');
      expect(response.status).toBe(500);
      expect((await response.json()).code).toBe('INTERNAL_ERROR');
    } finally { log.mockRestore(); }
  });

  it('não informa sucesso se a função não confirmar a alteração', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      state.rpcResult = { data: false, error: null };
      expect((await roleChange(orgA, targetId, 'operator')).status).toBe(500);
    } finally { log.mockRestore(); }
  });

  it('não chama a transação sem permissão no tenant ou perfil válido', async () => {
    expect((await roleChange(orgB, targetId, 'operator')).status).toBe(403);
    expect((await roleChange(orgA, targetId, undefined)).status).toBe(400);
    expect(state.rpcCalls).toEqual([]);
  });
});
