export const dynamic = 'force-dynamic'

import { NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase-admin'
import { getAuthenticatedAdmin } from '@/lib/admin-auth'
import { planNextStep, type ProfessionalForFunnel } from '@/lib/professional-onboarding-funnel'

// Só os 4 passos do funil (brief 2026-12-30) entram nos contadores/
// cruzamento por nome — 'correction' é um envio fora do motor (ver
// migration_professional_email_log_correction_step.sql) e continua a
// aparecer na lista cronológica completa, mas não faz parte do "Email 0-3".
const FUNNEL_STEPS = ['welcome', 'day2', 'day5', 'day7'] as const
type FunnelStep = typeof FUNNEL_STEPS[number]
const STEP_DUE_OFFSET_DAYS: Record<FunnelStep, number> = { welcome: 0, day2: 2, day5: 5, day7: 7 }

type LogRow = { id: string; professional_id: string; step: string; status: string; reason: string | null; subject: string | null; resend_id: string | null; created_at: string }
type ProfRow = ProfessionalForFunnel & { active: boolean | null }

function isToday(iso: string, todayStr: string) {
  return new Date(iso).toDateString() === todayStr
}

function dueDateFor(step: FunnelStep, createdAt: string): string {
  const d = new Date(createdAt)
  d.setDate(d.getDate() + STEP_DUE_OFFSET_DAYS[step])
  return d.toISOString()
}

// Página admin "Emails enviados" — só leitura, nunca dispara nada (nem
// sequer planNextStep, que é puro cálculo sem efeitos — ver
// lib/professional-onboarding-funnel.ts). Pedida depois do incidente
// 2026-12-30 para nunca mais depender de abrir ficha a ficha para saber
// quem ficou por enviar.
export async function GET() {
  const admin = await getAuthenticatedAdmin()
  if (!admin) return NextResponse.json({ error: 'Não autorizado' }, { status: 403 })

  const { data: profsData } = await supabaseAdmin
    .from('professionals')
    .select('id, name, email, slug, plan, created_at, trial_ends_at, prices_updated_at, active')
    .order('created_at', { ascending: false })
  const professionals = (profsData || []) as ProfRow[]
  const profById = Object.fromEntries(professionals.map(p => [p.id, p]))

  const { data: logsData } = await supabaseAdmin
    .from('professional_email_log')
    .select('id, professional_id, step, status, reason, subject, resend_id, created_at')
    .order('created_at', { ascending: false })
  const logs = (logsData || []) as LogRow[]

  const todayStr = new Date().toDateString()

  // ── Lista cronológica completa (todos os registos, qualquer step) ──────────
  const entries = logs.map(l => {
    const prof = profById[l.professional_id]
    return {
      id: l.id,
      professionalId: l.professional_id,
      professionalName: prof?.name ?? '—',
      professionalSlug: prof?.slug ?? null,
      step: l.step,
      status: l.status,
      reason: l.reason,
      subject: l.subject,
      createdAt: l.created_at,
    }
  })

  // ── Contadores por passo, total e hoje ──────────────────────────────────────
  const byStep: Record<FunnelStep, { sent: number; skipped: number; failed: number; today: { sent: number; skipped: number; failed: number } }> = {
    welcome: { sent: 0, skipped: 0, failed: 0, today: { sent: 0, skipped: 0, failed: 0 } },
    day2: { sent: 0, skipped: 0, failed: 0, today: { sent: 0, skipped: 0, failed: 0 } },
    day5: { sent: 0, skipped: 0, failed: 0, today: { sent: 0, skipped: 0, failed: 0 } },
    day7: { sent: 0, skipped: 0, failed: 0, today: { sent: 0, skipped: 0, failed: 0 } },
  }
  for (const l of logs) {
    if (!(FUNNEL_STEPS as readonly string[]).includes(l.step)) continue
    const bucket = byStep[l.step as FunnelStep]
    if (l.status === 'sent' || l.status === 'skipped' || l.status === 'failed') {
      bucket[l.status]++
      if (isToday(l.created_at, todayStr)) bucket.today[l.status]++
    }
  }

  // ── Cruzamento "perfis criados" vs "boas-vindas enviados" ──────────────────
  function hasWelcomeSent(professionalId: string) {
    return logs.some(l => l.professional_id === professionalId && l.step === 'welcome' && l.status === 'sent')
  }
  function missingList(pool: ProfRow[]) {
    return pool.filter(p => !hasWelcomeSent(p.id)).map(p => {
      const lastWelcomeLog = logs.find(l => l.professional_id === p.id && l.step === 'welcome')
      return { id: p.id, name: p.name, slug: p.slug, status: lastWelcomeLog?.status ?? null, reason: lastWelcomeLog?.reason ?? null }
    })
  }

  const createdToday = professionals.filter(p => isToday(p.created_at, todayStr))
  const todaySummary = {
    professionalsCreated: createdToday.length,
    welcomeSent: createdToday.filter(p => hasWelcomeSent(p.id)).length,
    missing: missingList(createdToday),
  }
  const totalSummary = {
    professionalsCreated: professionals.length,
    welcomeSent: professionals.filter(p => hasWelcomeSent(p.id)).length,
    missing: missingList(professionals),
  }

  // ── "Em falta ou com erro": passos devidos por enviar + falhas reais ───────
  const failedEntries = logs
    .filter(l => l.status === 'failed')
    .map(l => {
      const prof = profById[l.professional_id]
      return {
        professionalId: l.professional_id, name: prof?.name ?? '—', slug: prof?.slug ?? null,
        step: l.step, kind: 'falhado' as const, dueDate: l.created_at, reason: l.reason,
      }
    })

  const dueEntries: Array<{ professionalId: string; name: string; slug: string | null; step: string; kind: 'devido'; dueDate: string; reason: null }> = []
  for (const prof of professionals) {
    if (!prof.active) continue
    const plans = await planNextStep(prof)
    for (const plan of plans) {
      if (plan.step === 'none' || plan.action !== 'send') continue
      dueEntries.push({
        professionalId: prof.id, name: prof.name, slug: prof.slug,
        step: plan.step, kind: 'devido', dueDate: dueDateFor(plan.step, prof.created_at), reason: null,
      })
    }
  }

  const missingOrError = [...dueEntries, ...failedEntries].sort((a, b) => new Date(b.dueDate).getTime() - new Date(a.dueDate).getTime())

  return NextResponse.json({ today: todaySummary, total: totalSummary, byStep, missingOrError, entries })
}
