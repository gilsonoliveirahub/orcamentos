import { supabaseAdmin } from '@/lib/supabase-admin'
import { emailBoasVindas, emailFunilLembrete, emailFunilTrialAcabar, emailFunilUltimoDia } from '@/lib/email'

// Funil de emails pós-registo do profissional (brief 2026-12-30).
//
// 'welcome' é o Email 0 (imediato, disparado também a partir de
// app/api/auth/register/route.ts via after() — chega aqui de novo só para
// os profissionais que se registaram ANTES deste funil existir e nunca
// chegaram a receber o welcome, ver migration_professional_onboarding_funnel.sql).
// 'day2'/'day5'/'day7' são os Emails 1/2/3, contados a partir de
// professionals.created_at (== data de registo, nunca redefinida depois).
export type FunnelStep = 'welcome' | 'day2' | 'day5' | 'day7'
export type FunnelStepStatus = 'sent' | 'failed' | 'skipped'

const CADENCE_STEPS = ['day2', 'day5', 'day7'] as const
type CadenceStep = typeof CADENCE_STEPS[number]
const STEP_DAY_OFFSET: Record<CadenceStep, number> = { day2: 2, day5: 5, day7: 7 }

// P0 (2026-12-30, incidente real): a primeira corrida do motor processou
// TODOS os profissionais ativos, não só os recém-registados — para quem já
// estava há meses em 'free' sem nunca ter convertido, o Email 3 ("Hoje é o
// último dia do teu trial") saiu com uma data falsa, há muito ultrapassada
// (ver lib/professional-onboarding-funnel.test.ts, casos "fora da janela").
// Esta janela bloqueia TODOS os passos (0, 1, 2 e 3) para quem já passou
// disto há mais de FUNNEL_WINDOW_DAYS desde o registo — nunca reavaliado,
// nunca registado (silêncio total, não "skipped": não é uma decisão do
// funil, é simplesmente não fazer parte dele). 10 dias = day7 (o passo mais
// tardio) + 3 dias de margem para atrasos de cron/corrida manual.
export const FUNNEL_WINDOW_DAYS = 10

// Margem para os passos day5/day7, cujo texto faz uma afirmação concreta
// sobre a data do trial ("termina a X" / "hoje é o último dia") — nunca
// deve sair com essa afirmação já falsa. Verificado contra trial_ends_at
// real (não só created_at + offset), porque os dois podem divergir (ex.:
// licença de cortesia que estende o trial manualmente no admin).
const TRIAL_STALE_GRACE_MS = 2 * 86_400_000

export type ProfessionalForFunnel = {
  id: string
  name: string
  email: string | null
  slug: string | null
  plan: string | null
  created_at: string
  trial_ends_at: string | null
  prices_updated_at: string | null
}

export async function logEmailStep(params: {
  professionalId: string
  step: FunnelStep
  status: FunnelStepStatus
  reason?: string | null
  resendId?: string | null
}) {
  const { error } = await supabaseAdmin.from('professional_email_log').insert({
    professional_id: params.professionalId,
    step: params.step,
    status: params.status,
    reason: params.reason ?? null,
    resend_id: params.resendId ?? null,
  })
  if (error) console.error(`[onboarding-funnel] falha ao registar professional_email_log (prof ${params.professionalId}, passo ${params.step}): ${error.message}`)
}

// Só 'sent' bloqueia — o mesmo critério já usado em lib/notify-lead.ts
// (hasAlreadySent): uma tentativa falhada nunca impede a próxima.
async function hasSentStep(professionalId: string, step: FunnelStep): Promise<boolean> {
  const { data } = await supabaseAdmin
    .from('professional_email_log')
    .select('id')
    .eq('professional_id', professionalId)
    .eq('step', step)
    .eq('status', 'sent')
    .limit(1)
  return Array.isArray(data) && data.length > 0
}

// Para os passos de cadência (day2/day5/day7), 'skipped' é uma decisão
// definitiva (condição cumprida, ou passo ultrapassado por um mais recente)
// — nunca deve ser reavaliada no dia seguinte. Só 'failed' (ou nenhum
// registo) deixa o passo elegível para nova tentativa.
async function hasFinalDecision(professionalId: string, step: CadenceStep): Promise<boolean> {
  const { data } = await supabaseAdmin
    .from('professional_email_log')
    .select('id')
    .eq('professional_id', professionalId)
    .eq('step', step)
    .in('status', ['sent', 'skipped'])
    .limit(1)
  return Array.isArray(data) && data.length > 0
}

// Proxy indireto e deliberado (decisão aprovada 2026-12-30): conta como
// "link partilhado" assim que existir pelo menos 1 page_view não-bot no
// perfil público deste profissional — não prova que foi ele a partilhar, só
// que alguém visitou. É o sinal mais próximo que já existe hoje, sem exigir
// nenhum tracking novo no dashboard.
export async function hasSharedLink(professionalId: string): Promise<boolean> {
  const { data } = await supabaseAdmin
    .from('analytics_events')
    .select('id')
    .eq('professional_id', professionalId)
    .eq('event_type', 'page_view')
    .limit(1)
  return Array.isArray(data) && data.length > 0
}

// prices_updated_at (decisão aprovada 2026-12-30) é gravado em app/config
// sempre que o profissional grava a página de preços — nunca inferido a
// partir dos valores de omissão, que alguém pode manter por escolha própria.
export function hasConfiguredPrices(prof: Pick<ProfessionalForFunnel, 'prices_updated_at'>): boolean {
  return !!prof.prices_updated_at
}

function daysSince(createdAt: string, now: Date): number {
  return Math.floor((now.getTime() - new Date(createdAt).getTime()) / 86_400_000)
}

function fmtDatePt(iso: string | null): string {
  if (!iso) return '—'
  return new Date(iso).toLocaleDateString('pt-PT')
}

export type FunnelPlan =
  | { step: 'welcome'; action: 'send' }
  | { step: CadenceStep; action: 'send' | 'skip_conditions_met' | 'skip_superseded' | 'skip_stale'; reason?: string }
  | { step: 'none'; action: 'none' }

function isOutsideFunnelWindow(createdAt: string, now: Date): boolean {
  return daysSince(createdAt, now) > FUNNEL_WINDOW_DAYS
}

// trial_ends_at ainda não chegou — "o teu trial termina a X" continua
// verdade. Sem trial_ends_at (nunca deveria acontecer para quem está em
// 'free', mas nunca confiar nisso), trata como teminado/sem data válida.
function trialStillAhead(trialEndsAt: string | null, now: Date): boolean {
  return !!trialEndsAt && new Date(trialEndsAt).getTime() > now.getTime()
}

// now está no último dia do trial ou até TRIAL_STALE_GRACE_MS depois —
// "hoje é o último dia" continua razoável de dizer. Mais do que isso
// (como aconteceu no incidente de 2026-12-30, meses depois) é falso.
function closeToTrialEnd(trialEndsAt: string | null, now: Date): boolean {
  if (!trialEndsAt) return false
  return now.getTime() <= new Date(trialEndsAt).getTime() + TRIAL_STALE_GRACE_MS
}

// Só cálculo, sem efeitos — usado tanto pelo processamento real como pela
// pré-visualização pedida antes de qualquer envio real (nunca escreve nada
// nem chama o Resend).
export async function planNextStep(prof: ProfessionalForFunnel, now: Date = new Date()): Promise<FunnelPlan[]> {
  // Fora da janela (ver FUNNEL_WINDOW_DAYS): nenhum passo, nem sequer o
  // welcome — silêncio total, não uma decisão registada. Foi exatamente a
  // falta deste corte que causou o incidente de 2026-12-30 (Email 3 com
  // data de trial há meses ultrapassada enviado a profissionais antigos).
  if (isOutsideFunnelWindow(prof.created_at, now)) return []

  const plans: FunnelPlan[] = []

  if (!(await hasSentStep(prof.id, 'welcome'))) {
    plans.push({ step: 'welcome', action: 'send' })
  }

  // Sequência de dias só continua para quem ainda não subscreveu plano pago
  // — mesma condição de "ainda em free/trial" usada no resto do código
  // (plan fica 'free' durante o trial, só muda quando há subscrição real).
  if (prof.plan !== 'free') return plans

  const due = CADENCE_STEPS.filter(step => daysSince(prof.created_at, now) >= STEP_DAY_OFFSET[step])
  const undecided: CadenceStep[] = []
  for (const step of due) {
    if (!(await hasFinalDecision(prof.id, step))) undecided.push(step)
  }
  if (undecided.length === 0) return plans

  const dueStep = undecided[undecided.length - 1]
  for (const step of undecided.slice(0, -1)) {
    plans.push({ step, action: 'skip_superseded' })
  }

  if (dueStep === 'day2') {
    const [shared, pricesDone] = [await hasSharedLink(prof.id), hasConfiguredPrices(prof)]
    plans.push({ step: 'day2', action: shared && pricesDone ? 'skip_conditions_met' : 'send' })
  } else if (dueStep === 'day5') {
    plans.push(trialStillAhead(prof.trial_ends_at, now)
      ? { step: 'day5', action: 'send' }
      : { step: 'day5', action: 'skip_stale', reason: 'trial_ja_terminado' })
  } else {
    plans.push(closeToTrialEnd(prof.trial_ends_at, now)
      ? { step: 'day7', action: 'send' }
      : { step: 'day7', action: 'skip_stale', reason: 'fora_da_janela_trial' })
  }

  return plans
}

// Processa um profissional: calcula o(s) passo(s) devido(s) com planNextStep
// e só agora tem efeitos — envia, grava skip ou grava failed. Nunca envia
// mais do que 1 email de cadência por corrida (ver planNextStep).
export async function processProfessionalFunnel(prof: ProfessionalForFunnel, now: Date = new Date()): Promise<void> {
  if (!prof.email || !prof.slug) return

  const plans = await planNextStep(prof, now)

  for (const plan of plans) {
    if (plan.step === 'none') continue

    if (plan.action === 'skip_superseded') {
      await logEmailStep({ professionalId: prof.id, step: plan.step, status: 'skipped', reason: 'ultrapassado_por_passo_posterior' })
      continue
    }
    if (plan.action === 'skip_conditions_met') {
      await logEmailStep({ professionalId: prof.id, step: plan.step, status: 'skipped', reason: 'passos_concluidos' })
      continue
    }
    if (plan.action === 'skip_stale') {
      await logEmailStep({ professionalId: prof.id, step: plan.step, status: 'skipped', reason: plan.reason ?? 'fora_da_janela_trial' })
      continue
    }

    // action === 'send'
    try {
      if (plan.step === 'welcome') {
        await emailBoasVindas({ name: prof.name, email: prof.email, slug: prof.slug })
      } else if (plan.step === 'day2') {
        await emailFunilLembrete({
          name: prof.name, email: prof.email, slug: prof.slug,
          linkPartilhado: await hasSharedLink(prof.id),
          precosConfigurados: hasConfiguredPrices(prof),
        })
      } else if (plan.step === 'day5') {
        await emailFunilTrialAcabar({ name: prof.name, email: prof.email, slug: prof.slug, dataFimTrial: fmtDatePt(prof.trial_ends_at) })
      } else if (plan.step === 'day7') {
        await emailFunilUltimoDia({ name: prof.name, email: prof.email, slug: prof.slug })
      }
      await logEmailStep({ professionalId: prof.id, step: plan.step, status: 'sent' })
    } catch (err: any) {
      console.error(`[onboarding-funnel] passo ${plan.step} não enviado (prof ${prof.id}): ${err?.message}`)
      await logEmailStep({ professionalId: prof.id, step: plan.step, status: 'failed', reason: err?.message })
    }
  }
}
