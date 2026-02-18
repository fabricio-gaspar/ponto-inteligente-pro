import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'
import * as bcrypt from 'https://deno.land/x/bcrypt@v0.4.1/mod.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version',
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

    const body = await req.json()
    const { action } = body

    // ============= LOGIN =============
    if (action === 'login') {
      const { identificador, senha } = body
      if (!identificador) return json({ error: 'Identificador obrigatório' }, 400)

      const { data: employees, error } = await supabase
        .from('employees')
        .select('id, nome, cpf, matricula, numero_identificador, foto_base64, empresa_id, funcao, departamento, portal_nivel, portal_senha, ativo')
        .eq('numero_identificador', identificador)
        .eq('ativo', true)

      if (error || !employees || employees.length === 0) {
        return json({ error: 'Funcionário não encontrado ou inativo' }, 401)
      }

      const emp = employees[0]

      if (emp.portal_nivel === 'nenhum') {
        return json({ error: 'Acesso ao portal não autorizado' }, 403)
      }

      // Verificação de senha com suporte a bcrypt (LGPD) e legado (texto plano)
      const providedPass = senha || identificador
      const storedPass = emp.portal_senha || identificador

      let senhaValida = false
      if (storedPass.startsWith('$2')) {
        // Hash bcrypt — verificação segura (LGPD)
        senhaValida = await bcrypt.compare(providedPass, storedPass)
      } else {
        // Legado: texto plano (compatibilidade durante migração gradual)
        senhaValida = providedPass === storedPass
      }

      if (!senhaValida) {
        return json({ error: 'Senha incorreta' }, 401)
      }

      // Get company name
      const { data: company } = await supabase
        .from('companies')
        .select('nome')
        .eq('id', emp.empresa_id)
        .maybeSingle()

      return json({
        success: true,
        employee: {
          id: emp.id,
          nome: emp.nome,
          cpf: emp.cpf,
          matricula: emp.matricula,
          numero_identificador: emp.numero_identificador,
          foto_base64: emp.foto_base64,
          empresa_id: emp.empresa_id,
          empresa_nome: company?.nome || '',
          funcao: emp.funcao,
          departamento: emp.departamento,
          portal_nivel: emp.portal_nivel,
        },
      })
    }

    // ============= DADOS CADASTRAIS =============
    if (action === 'dados') {
      const { employee_id } = body
      if (!employee_id) return json({ error: 'employee_id obrigatório' }, 400)

      const { data: emp, error } = await supabase
        .from('employees')
        .select('*')
        .eq('id', employee_id)
        .maybeSingle()

      if (error || !emp) return json({ error: 'Funcionário não encontrado' }, 404)

      const { data: company } = await supabase
        .from('companies')
        .select('nome')
        .eq('id', emp.empresa_id)
        .maybeSingle()

      const { data: schedule } = await supabase
        .from('schedules')
        .select('descricao')
        .eq('id', emp.horario_id)
        .maybeSingle()

      return json({
        ...emp,
        empresa_nome: company?.nome || '',
        horario_descricao: schedule?.descricao || '',
      })
    }

    // ============= ASSINATURAS (meses fechados) =============
    if (action === 'assinaturas') {
      const { employee_id } = body
      if (!employee_id) return json({ error: 'employee_id obrigatório' }, 400)

      const { data, error } = await supabase
        .from('assinaturas')
        .select('id, mes, ano, timestamp, hash')
        .eq('employee_id', employee_id)
        .order('ano', { ascending: false })
        .order('mes', { ascending: false })

      if (error) return json({ error: error.message }, 500)
      return json(data || [])
    }

    // ============= CARTÃO PONTO =============
    if (action === 'cartao-ponto') {
      const { employee_id, ano, mes } = body
      if (!employee_id || !ano || !mes) return json({ error: 'employee_id, ano e mes obrigatórios' }, 400)

      // Get punches for the month (apenas batidas ATIVAS — Portaria 671)
      const startDate = `${ano}-${String(mes).padStart(2, '0')}-01T00:00:00`
      const endMonth = mes === 12 ? 1 : mes + 1
      const endYear = mes === 12 ? ano + 1 : ano
      const endDate = `${endYear}-${String(endMonth).padStart(2, '0')}-01T00:00:00`

      const { data: punches, error } = await supabase
        .from('punches')
        .select('id, timestamp, type, status')
        .eq('employee_id', employee_id)
        .eq('status', 'ATIVO')
        .gte('timestamp', startDate)
        .lt('timestamp', endDate)
        .order('timestamp', { ascending: true })

      if (error) return json({ error: error.message }, 500)

      // Get employee schedule
      const { data: emp } = await supabase
        .from('employees')
        .select('horario_id')
        .eq('id', employee_id)
        .maybeSingle()

      let schedule = null
      if (emp?.horario_id) {
        const { data: sched } = await supabase
          .from('schedules')
          .select('*')
          .eq('id', emp.horario_id)
          .maybeSingle()
        schedule = sched
      }

      // Get holidays
      const { data: holidays } = await supabase
        .from('holidays')
        .select('data, descricao')
        .gte('data', `${ano}-${String(mes).padStart(2, '0')}-01`)
        .lt('data', `${endYear}-${String(endMonth).padStart(2, '0')}-01`)

      // Get timecard edits
      const { data: edits } = await supabase
        .from('timecard_edits')
        .select('*')
        .eq('employee_id', employee_id)
        .eq('year', ano)
        .eq('month', mes)
        .maybeSingle()

      return json({ punches: punches || [], schedule, holidays: holidays || [], edits })
    }

    // ============= DOCUMENTOS =============
    if (action === 'documentos') {
      const { employee_id } = body
      if (!employee_id) return json({ error: 'employee_id obrigatório' }, 400)

      const { data, error } = await supabase
        .from('employee_documents')
        .select('*')
        .eq('employee_id', employee_id)
        .order('created_at', { ascending: false })

      if (error) return json({ error: error.message }, 500)
      return json(data || [])
    }

    // ============= CONFIRMAR RECEBIMENTO =============
    if (action === 'confirmar-recebimento') {
      const { doc_id, employee_id } = body
      if (!doc_id || !employee_id) return json({ error: 'doc_id e employee_id obrigatórios' }, 400)

      const { error } = await supabase
        .from('employee_documents')
        .update({
          recebimento_confirmado: true,
          recebimento_data: new Date().toISOString(),
        })
        .eq('id', doc_id)
        .eq('employee_id', employee_id)

      if (error) return json({ error: error.message }, 500)
      return json({ success: true })
    }

    // ============= AFASTAMENTOS =============
    if (action === 'afastamentos') {
      const { employee_id } = body
      if (!employee_id) return json({ error: 'employee_id obrigatório' }, 400)

      const { data, error } = await supabase
        .from('employee_leaves')
        .select('*')
        .eq('employee_id', employee_id)
        .order('data_inicio', { ascending: false })

      if (error) return json({ error: error.message }, 500)
      return json(data || [])
    }

    // ============= FÉRIAS =============
    if (action === 'ferias') {
      const { employee_id } = body
      if (!employee_id) return json({ error: 'employee_id obrigatório' }, 400)

      const { data: emp } = await supabase
        .from('employees')
        .select('data_admissao')
        .eq('id', employee_id)
        .maybeSingle()

      const { data: leaves } = await supabase
        .from('employee_leaves')
        .select('data_inicio, data_fim, tipo')
        .eq('employee_id', employee_id)
        .eq('tipo', 'FERIAS')
        .order('data_inicio', { ascending: false })

      return json({
        data_admissao: emp?.data_admissao,
        ferias_gozadas: leaves || [],
      })
    }

    return json({ error: 'Action não reconhecida' }, 400)
  } catch (err) {
    return json({ error: err.message || 'Erro interno' }, 500)
  }
})
