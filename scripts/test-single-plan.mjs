import assert from 'node:assert/strict';

// Runs inside the disposable PGlite fixture used by validate-migrations.
export async function testSinglePlan(db) {
  if (!db.exec) db.exec = sql => db.query(sql);
  const owner='10000000-0000-4000-8000-000000000141';
  const finance='10000000-0000-4000-8000-000000000142';
  const companyAdmin='10000000-0000-4000-8000-000000000143';
  const outsider='10000000-0000-4000-8000-000000000144';
  const org='20000000-0000-4000-8000-000000000141';
  const trial='20000000-0000-4000-8000-000000000142';
  const archived='20000000-0000-4000-8000-000000000143';
  const later='20000000-0000-4000-8000-000000000144';
  const plan='30000000-0000-4000-8000-000000000141';
  const version='40000000-0000-4000-8000-000000000141';

  await db.exec('BEGIN; RESET ROLE');
  await db.query("INSERT INTO auth.users(id,email) VALUES ($1,'single-owner@example.test'),($2,'single-finance@example.test'),($3,'single-company@example.test'),($4,'single-other@example.test')",[owner,finance,companyAdmin,outsider]);
  await db.query("INSERT INTO master_private.staff(user_id,display_name,role) VALUES($1,'Owner','owner'),($2,'Finance','finance')",[owner,finance]);
  await db.query("INSERT INTO public.organizations(id,nome,slug) VALUES($1,'Teste Único A','single-a'),($2,'Teste Único Avaliação','single-trial'),($3,'Teste Único Arquivado','single-archived')",[org,trial,archived]);
  await db.query("INSERT INTO public.organization_subscriptions(organization_id,plan,status) VALUES($1,'pro','active'),($2,'trial','trialing'),($3,'pro','suspended')",[org,trial,archived]);
  await db.query("INSERT INTO master_private.archived_organizations(organization_id,archived_by,reason,previous_state) VALUES($1,$2,'Teste arquivado','{}')",[archived,owner]);
  await db.query("INSERT INTO master_private.plans(id,code,name,created_by) VALUES($1,'single-test','Legado',$2)",[plan,owner]);
  await db.query("INSERT INTO master_private.plan_versions(id,plan_id,version,monthly_cents,created_by) VALUES($1,$2,1,15900,$3)",[version,plan,owner]);
  await db.query("INSERT INTO master_private.subscription_terms(organization_id,plan_version_id,monthly_cents,starts_on,created_by) VALUES($1,$2,15900,((now() AT TIME ZONE 'America/Sao_Paulo')::date-31),$3)",[org,version,owner]);
  await db.query("INSERT INTO public.organization_memberships(organization_id,user_id,role) VALUES($1,$2,'owner')",[org,companyAdmin]);
  const company=(await db.query("INSERT INTO public.companies(organization_id,nome,tipo_documento,cnpj,responsavel_nome,responsavel_cargo) VALUES($1,'Empresa Teste','CNPJ','00000000000999','Pessoa Teste','Direção') RETURNING id",[org])).rows[0].id;
  const schedule=(await db.query("INSERT INTO public.schedules(organization_id,numero,descricao,tipo,empresa_id,config) VALUES($1,'C1','Horário','SEMANAL',$2,'{}') RETURNING id",[org,company])).rows[0].id;
  const employee=(await db.query("INSERT INTO public.employees(organization_id,nome,cpf,matricula,empresa_id,horario_id) VALUES($1,'Funcionário Teste','00000000999','FUNC-UNICO',$2,$3) RETURNING id",[org,company,schedule])).rows[0].id;

  const asUser=async id=>{await db.exec('SET ROLE authenticated');await db.query("SELECT set_config('request.jwt.claim.sub',$1,false)",[id]);};
  const denied=async fn=>{await db.exec('SAVEPOINT denied_single');await assert.rejects(fn());await db.exec('ROLLBACK TO SAVEPOINT denied_single');};
  const save=(price,expected)=>db.query("SELECT public.master_single_plan('save',$1,$2) AS result",[price,expected]);
  const get=()=>db.query("SELECT public.master_single_plan('get') AS result");
  const overview=search=>db.query("SELECT public.master_finance_usage($1,25,0) AS result",[search]);

  await asUser(outsider);
  await denied(()=>get());
  await denied(()=>overview('Teste Único'));
  await db.exec('RESET ROLE');
  await asUser(finance);
  await denied(()=>save(699,null));
  await db.exec('RESET ROLE');
  await asUser(owner);
  const saved=(await save(699,null)).rows[0].result;
  assert.equal(saved.unit_cents,699);
  await denied(()=>save(799,null));
  const initial=(await overview('Teste Único')).rows[0].result.items;
  assert.equal(initial.some(row=>row.id===archived),false,'archived tenant listed');
  const profits=(await db.query("SELECT public.master_profitability_overview() AS result")).rows[0].result.items;
  assert.equal(Number(profits.find(row=>row.organization_id===org).monthly_cents),699);
  const initialCompany=initial.find(row=>row.id===org);
  assert.equal(Number(initialCompany.active_employees),1);
  assert.equal(Number(initialCompany.estimate_cents),699);
  assert.equal(initialCompany.schedule_enabled,true);
  const initialTrial=initial.find(row=>row.id===trial);
  assert.equal(initialTrial.subscription_status,'trialing');
  assert.equal(initialTrial.schedule_enabled,null);
  assert.equal(initialTrial.unit_cents,699);

  await db.exec('RESET ROLE');
  const scheduled=(await db.query("SELECT next_due,billing_day,lead_days,gateway_auto_issue FROM master_private.billing_schedules WHERE organization_id=$1",[org])).rows[0];
  assert.equal(scheduled.lead_days,0);
  assert.equal(scheduled.gateway_auto_issue,false);
  const dates=(await db.query("SELECT next_due>=((now() AT TIME ZONE 'America/Sao_Paulo')::date) AS future, billing_day=extract(day FROM t.starts_on) AS anchor FROM master_private.billing_schedules b JOIN master_private.subscription_terms t USING (organization_id) WHERE b.organization_id=$1",[org])).rows[0];
  assert.deepEqual(dates,{future:true,anchor:true});

  // Adding future customers and activating them enrolls and schedules them.
  await db.query("INSERT INTO public.organizations(id,nome,slug) VALUES($1,'Teste Único Futuro','single-later')",[later]);
  await db.query("INSERT INTO public.organization_subscriptions(organization_id,plan,status) VALUES($1,'trial','trialing')",[later]);
  await db.query("INSERT INTO master_private.subscription_terms(organization_id,plan_version_id,monthly_cents,starts_on,created_by) VALUES($1,$2,0,(now() AT TIME ZONE 'America/Sao_Paulo')::date,$3)",[later,version,owner]);
  assert.equal(Number((await db.query("SELECT count(*) FROM master_private.billing_schedules WHERE organization_id=$1",[later])).rows[0].count),0);
  await db.query("UPDATE public.organization_subscriptions SET status='active' WHERE organization_id=$1",[later]);
  assert.equal(Number((await db.query("SELECT count(*) FROM master_private.billing_schedules WHERE organization_id=$1 AND enabled",[later])).rows[0].count),1);

  // A manual invoice in the same month must stop recurring issuance for review.
  await db.query("INSERT INTO master_private.invoices(organization_id,description,amount_cents,due_on,request_id,created_by) VALUES($1,'Mensalidade manual',123,(now() AT TIME ZONE 'America/Sao_Paulo')::date,gen_random_uuid(),$2)",[later,owner]);
  // The actual employee trigger changes the preview, but not a previously issued invoice.
  await db.query("UPDATE master_private.billing_schedules SET next_due=(now() AT TIME ZONE 'America/Sao_Paulo')::date WHERE organization_id=$1",[org]);
  await db.query("SELECT master_private.run_billing_automation()");
  const invoice=(await db.query("SELECT i.id,i.amount_cents,u.quantity,u.unit_cents FROM master_private.usage_invoices u JOIN master_private.invoices i ON i.id=u.invoice_id WHERE u.organization_id=$1",[org])).rows[0];
  const duplicate=(await db.query("SELECT attempts,last_error FROM master_private.billing_schedules WHERE organization_id=$1",[later])).rows[0];
  assert.equal(duplicate.attempts,1);
  assert.match(duplicate.last_error,/fatura neste mês/);
  assert.equal(Number((await db.query("SELECT count(*) FROM master_private.invoices WHERE organization_id=$1",[later])).rows[0].count),1);

  assert.equal(Number(invoice.quantity),1);assert.equal(Number(invoice.amount_cents),699);
  await asUser(owner);
  const revenueBefore=(await db.query("SELECT public.master_revenue_estimate() AS result")).rows[0].result;
  await db.exec('RESET ROLE');
  await db.query("UPDATE public.employees SET ativo=false WHERE id=$1",[employee]);
  await db.query("INSERT INTO master_private.global_user_rates(effective_on,unit_cents,created_by) VALUES((now() AT TIME ZONE 'America/Sao_Paulo')::date+30,999,$1)",[owner]);
  await asUser(owner);
  const after=(await overview('Teste Único A')).rows[0].result.items.find(row=>row.id===org);
  assert.equal(Number(after.active_employees),0);assert.equal(Number(after.estimate_cents),0);
  const revenueAfter=(await db.query("SELECT public.master_revenue_estimate() AS result")).rows[0].result;
  assert.equal(Number(revenueBefore.monthly_cents)-Number(revenueAfter.monthly_cents),699);
  await save(799,699);
  assert.equal((await get()).rows[0].result.unit_cents,799);
  await db.exec('RESET ROLE');
  assert.equal(Number((await db.query("SELECT amount_cents FROM master_private.invoices WHERE id=$1",[invoice.id])).rows[0].amount_cents),699);
  assert.equal(Number((await db.query("SELECT count(*) FROM master_private.global_user_rate_cancellations WHERE unit_cents=999")).rows[0].count),1);
  assert.equal(Number((await db.query("SELECT count(*) FROM master_private.global_user_rates WHERE effective_on>(now() AT TIME ZONE 'America/Sao_Paulo')::date")).rows[0].count),0);
  const futureRates=(await db.query("SELECT master_private.user_rate($1,(now() AT TIME ZONE 'America/Sao_Paulo')::date) AS a,master_private.user_rate($2,(now() AT TIME ZONE 'America/Sao_Paulo')::date) AS b",[org,trial])).rows[0];
  assert.deepEqual(futureRates,{a:799,b:799});

  await asUser(companyAdmin);
  const own=(await db.query("SELECT public.client_plan_usage($1) AS result",[org])).rows[0].result;
  assert.equal(own.unit_cents,799);
  await denied(()=>db.query("SELECT public.client_plan_usage($1)",[trial]));
  await denied(()=>overview(''));
  await denied(()=>db.query('SELECT public.master_profitability_overview()'));
  await db.exec('RESET ROLE; ROLLBACK');
  console.log('single plan, scheduled billing, employee changes and isolation validated');
}
