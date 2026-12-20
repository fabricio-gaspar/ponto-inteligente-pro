import { serviceClient } from '../_shared/access.ts';
import { errorResponse, handlePreflight, HttpError, json, requirePost } from '../_shared/http.ts';

const reserved = new Set(['www', 'api', 'admin', 'mail', 'app', 'status']);

Deno.serve(async (req) => {
  const preflight = handlePreflight(req);
  if (preflight) return preflight;
  try {
    requirePost(req);
    const match = /^Bearer\s+(\S+)$/i.exec(req.headers.get('authorization') || '');
    if (!match) throw new HttpError(401, 'Autenticação necessária.');
    const db = serviceClient();
    const { data: auth, error: authError } = await db.auth.getUser(match[1]);
    if (authError || !auth.user) throw new HttpError(401, 'Sessão inválida.');
    const { data: admin, error: adminError } = await db.from('platform_administrators')
      .select('user_id').eq('user_id', auth.user.id).maybeSingle();
    if (adminError) throw adminError;
    if (!admin) throw new HttpError(403, 'Acesso exclusivo da administração da plataforma.');
    const body = await req.json();
    if (body.action === 'list') {
      const { data, error } = await db.from('organizations')
        .select('id,nome,slug,status,timezone').order('nome');
      if (error) throw error;
      return json(req, data);
    }
    if (body.action === 'create') {
      const nome = typeof body.nome === 'string' ? body.nome.trim() : '';
      const slug = typeof body.slug === 'string' ? body.slug.trim().toLowerCase() : '';
      if (!nome || nome.length > 160 || reserved.has(slug) ||
          !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(slug)) {
        throw new HttpError(400, 'Informe um nome e endereço válidos.');
      }
      const { data, error } = await db.from('organizations')
        .insert({ nome, slug, status: 'active' }).select('id,nome,slug,status,timezone').single();
      if (error?.code === '23505') throw new HttpError(409, 'Este endereço já está em uso.');
      if (error) throw error;
      const { error: auditError } = await db.from('audit_logs').insert({ organization_id: data.id,
        user_id: auth.user.id, action: 'ORGANIZATION_CREATED', entity_type: 'organization', entity_id: data.id,
        details: { slug } });
      if (auditError) console.error('Falha ao registrar auditoria de criação', auditError.code);
      return json(req, data, 201);
    }
    if (body.action === 'status') {
      if (typeof body.id !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(body.id) ||
          !['active', 'suspended'].includes(body.status)) throw new HttpError(400, 'Dados inválidos.');
      const { data, error } = await db.from('organizations').update({ status: body.status })
        .eq('id', body.id).neq('status', 'cancelled').select('id,nome,slug,status,timezone').maybeSingle();
      if (error) throw error;
      if (!data) throw new HttpError(404, 'Empresa indisponível.');
      const { error: auditError } = await db.from('audit_logs').insert({ organization_id: data.id,
        user_id: auth.user.id, action: 'ORGANIZATION_STATUS_CHANGED', entity_type: 'organization',
        entity_id: data.id, details: { status: data.status } });
      if (auditError) console.error('Falha ao registrar auditoria de status', auditError.code);
      return json(req, data);
    }
    throw new HttpError(400, 'Ação inválida.');
  } catch (cause) {
    return errorResponse(req, cause);
  }
});
