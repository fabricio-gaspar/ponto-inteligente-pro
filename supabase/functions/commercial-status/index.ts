import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { headers: corsHeaders })
  }

  try {
    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    )

    const { data: company } = await supabase.from('companies').select('id, rep_config').limit(1).maybeSingle()
    const repConfig = (company?.rep_config as Record<string, unknown>) || {}
    const plan = typeof repConfig.plan === 'string' ? repConfig.plan : 'trial'

    const { count } = await supabase.from('employees').select('*', { count: 'exact', head: true })

    return json({
      plan,
      employeesCount: count || 0,
      features: {
        biometria: plan === 'enterprise',
        gemini: plan === 'enterprise',
        kiosk: plan === 'enterprise',
        portal: plan === 'pro' || plan === 'enterprise',
        exportacao: plan === 'pro' || plan === 'enterprise',
      },
    })
  } catch (err: any) {
    return json({ error: err.message || 'Erro interno' }, 500)
  }
})
