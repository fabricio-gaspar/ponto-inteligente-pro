/**
 * hash-portal-password — Edge Function
 * Recebe uma senha em texto plano e retorna o hash bcrypt.
 * Também verifica se um hash bate com uma senha (ação 'verify').
 * Conformidade LGPD: senhas do portal não são armazenadas em texto plano.
 */
import * as bcrypt from 'https://deno.land/x/bcrypt@v0.4.1/mod.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version',
};

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const body = await req.json();
    const { action, senha, hash } = body;

    if (action === 'hash') {
      if (!senha) return json({ error: 'senha é obrigatória' }, 400);
      const hashed = await bcrypt.hash(senha, await bcrypt.genSalt(12));
      return json({ hash: hashed });
    }

    if (action === 'verify') {
      if (!senha || !hash) return json({ error: 'senha e hash são obrigatórios' }, 400);
      // Detecta se o hash é bcrypt (começa com $2) ou texto plano (legado)
      if (hash.startsWith('$2')) {
        const valid = await bcrypt.compare(senha, hash);
        return json({ valid });
      } else {
        // Compatibilidade legado: comparação direta (senhas antigas em texto)
        return json({ valid: senha === hash, legacy: true });
      }
    }

    return json({ error: 'action deve ser "hash" ou "verify"' }, 400);
  } catch (err) {
    return json({ error: err.message || 'Erro interno' }, 500);
  }
});
