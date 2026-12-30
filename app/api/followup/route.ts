import { NextRequest, NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase-admin'
import { sendWhatsApp } from '@/lib/whatsapp'
import { emailFollowup, emailUpgradeNudge } from '@/lib/email'
import { isPersonalLinkQuotaExhausted } from '@/lib/personal-link-limits'
import { processProfessionalFunnel, planNextStep, FUNNEL_WINDOW_DAYS, type ProfessionalForFunnel } from '@/lib/professional-onboarding-funnel'

export const dynamic = 'force-dynamic'

// Called by a cron job (Vercel Cron or external scheduler)
// Finds leads that are 2 or 5 days old and still active, sends follow-up email to professional

export async function GET(req: NextRequest) {
  const cronSecret = process.env.CRON_SECRET
  const header = req.headers.get('authorization') || req.headers.get('x-cron-secret') || ''
  const token = header.startsWith('Bearer ') ? header.slice(7) : header
  if (cronSecret && token !== cronSecret) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const now = new Date()

  function daysAgo(n: number) {
    const d = new Date(now)
    d.setDate(d.getDate() - n)
    return d.toISOString()
  }

  // Leads criados há exactamente 2 ou 5 dias (com margem de 1 hora)
  const targets = [2, 5]
  let totalSent = 0

  for (const days of targets) {
    const from = new Date(now); from.setDate(from.getDate() - days); from.setHours(from.getHours() - 1)
    const to = new Date(now); to.setDate(to.getDate() - days); to.setHours(to.getHours() + 1)

    const { data: leads } = await supabaseAdmin
      .from('leads')
      .select('*, professionals(name, email, phone, specialty, plan)')
      .gte('created_at', from.toISOString())
      .lte('created_at', to.toISOString())
      .not('status', 'in', '(fechado,perdido)')
      .not('professionals', 'is', null)

    if (!leads || leads.length === 0) continue

    for (const lead of leads) {
      const prof = lead.professionals
      if (!prof?.email) continue

      // Follow-up automático (email + WhatsApp) é exclusivo do plano Pro
      // (decisão de negócio) — nunca afeta o nudge de upgrade mais abaixo,
      // que é especificamente para quem está no plano free.
      // Também nunca enviar follow-up (revela nome/telefone) para um lead
      // que o profissional ainda não desbloqueou — marketplace sem
      // créditos, ou link pessoal ainda não aberto com a quota do ciclo já
      // esgotada (não seria autorizado a abri-lo agora, por isso o
      // follow-up também não pode revelar nem processar os dados).
      const isPro = prof.plan === 'pro'
      const quotaExhausted = isPro && lead.source !== 'marketplace' && !lead.opened_at
        ? await isPersonalLinkQuotaExhausted(lead.professional_id)
        : false
      const isBlocked = !isPro || !!lead.locked || quotaExhausted
      if (isBlocked) continue

      const metadata = lead.metadata || {}
      const servico = metadata.tipo_trabalho || lead.q1_tipo_trabalho || prof.specialty || 'serviço'
      const isDay5 = days === 5

      try {
        await emailFollowup({
          profName: prof.name, profEmail: prof.email, leadId: lead.id,
          leadName: lead.name, leadPhone: lead.phone, leadStatus: lead.status,
          servico, days,
        })
      } catch (err) {
        console.error(`[followup] email não enviado (lead ${lead.id}): ${err instanceof Error ? err.message : 'erro desconhecido'}`)
      }

      // WhatsApp ao profissional
      if (prof.phone) {
        const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://façoporti.com'
        const msg = isDay5
          ? `⚠️ *Lead sem resposta há 5 dias*\n\n👤 ${lead.name || '—'} · ${servico}\n📱 ${lead.phone || '—'}\n\nVer lead: ${appUrl}/leads/${lead.id}`
          : `💡 *Follow-up D+2*\n\nJá contactaste *${lead.name || 'o cliente'}*?\n📱 ${lead.phone || '—'} · ${servico}\n\nVer lead: ${appUrl}/leads/${lead.id}`
        sendWhatsApp(prof.phone, msg).then(result => {
          if (result.status !== 'sent') {
            console.warn(`[followup] WhatsApp não enviado (lead ${lead.id}): ${result.reason}`)
          }
        })
      }

      totalSent++
    }
  }

  // Nudge para free users com leads — D+1, D+3, D+7 após registo
  const nudgeDays = [1, 3, 7]
  for (const days of nudgeDays) {
    const from = new Date(now); from.setDate(from.getDate() - days); from.setHours(from.getHours() - 1)
    const to = new Date(now); to.setDate(to.getDate() - days); to.setHours(to.getHours() + 1)

    const { data: profs } = await supabaseAdmin
      .from('professionals')
      .select('id, name, email')
      .eq('plan', 'free')
      .gte('created_at', from.toISOString())
      .lte('created_at', to.toISOString())

    if (!profs) continue

    for (const prof of profs) {
      if (!prof.email) continue

      const { count } = await supabaseAdmin
        .from('leads')
        .select('id', { count: 'exact', head: true })
        .eq('professional_id', prof.id)

      const totalLeads = count || 0
      if (totalLeads === 0) continue

      await emailUpgradeNudge({ name: prof.name, email: prof.email, totalLeads, dia: days }).catch(err => {
        console.error(`[followup] nudge não enviado (prof ${prof.id}): ${err instanceof Error ? err.message : 'erro desconhecido'}`)
      })
      totalSent++
    }
  }

  // Funil de emails pós-registo (brief 2026-12-30) — atrás de uma feature
  // flag que por omissão fica desligada (ONBOARDING_FUNNEL_ENABLED=true só
  // em produção depois de confirmação explícita da lista de envios).
  //
  // P0 (2026-12-30, incidente real): a query já filtra por
  // FUNNEL_WINDOW_DAYS (defesa em profundidade — lib/professional-onboarding-funnel.ts
  // também bloqueia internamente) depois de uma primeira corrida ter
  // processado profissionais com meses, enviando "hoje é o último dia do
  // teu trial" com datas há muito ultrapassadas.
  //
  // ?dryRun=true (precisa sempre do CRON_SECRET, como o resto desta rota):
  // calcula o plano de cada profissional com planNextStep SEM nenhum efeito
  // (nunca chama processProfessionalFunnel, nunca envia, nunca grava) —
  // único caminho aprovado para pré-visualizar antes de qualquer disparo
  // manual ou de ligar a flag.
  const isDryRun = req.nextUrl?.searchParams?.get('dryRun') === 'true'
  let onboardingFunnelProcessed = 0
  let onboardingFunnelDryRun: Array<{ id: string; name: string; email: string | null; plans: unknown }> | undefined

  if (isDryRun || process.env.ONBOARDING_FUNNEL_ENABLED === 'true') {
    const windowStart = new Date(now)
    windowStart.setDate(windowStart.getDate() - FUNNEL_WINDOW_DAYS)

    const { data: profs } = await supabaseAdmin
      .from('professionals')
      .select('id, name, email, slug, plan, created_at, trial_ends_at, prices_updated_at')
      .eq('active', true)
      .gte('created_at', windowStart.toISOString())

    if (isDryRun) {
      onboardingFunnelDryRun = []
      for (const prof of (profs || []) as ProfessionalForFunnel[]) {
        const plans = await planNextStep(prof)
        if (plans.length > 0) onboardingFunnelDryRun.push({ id: prof.id, name: prof.name, email: prof.email, plans })
      }
    } else {
      for (const prof of (profs || []) as ProfessionalForFunnel[]) {
        await processProfessionalFunnel(prof)
        onboardingFunnelProcessed++
      }
    }
  }

  return NextResponse.json({
    ok: true,
    sent: totalSent,
    onboardingFunnelProcessed,
    ...(onboardingFunnelDryRun ? { onboardingFunnelDryRun } : {}),
  })
}
