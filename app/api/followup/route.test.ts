import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import type { NextRequest } from 'next/server'

function fakeRequest(params: Record<string, string> = {}): NextRequest {
  return {
    headers: { get: () => null },
    nextUrl: { searchParams: new URLSearchParams(params) },
  } as unknown as NextRequest
}

interface QueryBuilder extends PromiseLike<{ data: unknown }> {
  select: () => QueryBuilder
  eq: () => QueryBuilder
  gte: () => QueryBuilder
  lte: () => QueryBuilder
  not: () => QueryBuilder
}

// Thenable builder: qualquer combinação de chamadas encadeadas resolve
// corretamente quando finalmente "await"ado, tal como o cliente Supabase real.
function leadsChain(data: unknown): QueryBuilder {
  const builder: QueryBuilder = {
    select: () => builder,
    eq: () => builder,
    gte: () => builder,
    lte: () => builder,
    not: () => builder,
    then: (resolve) => Promise.resolve({ data }).then(resolve),
  }
  return builder
}

describe('GET /api/followup', () => {
  beforeEach(() => {
    vi.resetModules()
    delete process.env.CRON_SECRET
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.doUnmock('@/lib/supabase-admin')
    vi.doUnmock('@/lib/whatsapp')
    vi.doUnmock('@/lib/email')
    vi.doUnmock('@/lib/personal-link-limits')
  })

  it('nunca envia follow-up (email nem WhatsApp) para um lead bloqueado — plano free', async () => {
    const blockedLead = {
      id: 'lead-1', name: 'Cliente Bloqueado', phone: '351911111111', status: 'novo', locked: false,
      source: 'pessoal', opened_at: null, professional_id: 'prof-1',
      professionals: { name: 'Prof Free', email: 'proffree@example.com', phone: '351922222222', specialty: 'Pintura', plan: 'free' },
    }

    const from = vi.fn((table: string) => {
      if (table === 'leads') return leadsChain([blockedLead])
      if (table === 'professionals') return leadsChain([])
      return leadsChain([])
    })
    vi.doMock('@/lib/supabase-admin', () => ({ supabaseAdmin: { from } }))

    const sendWhatsApp = vi.fn().mockResolvedValue({ status: 'sent' })
    vi.doMock('@/lib/whatsapp', () => ({ sendWhatsApp }))
    const emailFollowup = vi.fn().mockResolvedValue(undefined)
    const emailUpgradeNudge = vi.fn().mockResolvedValue(undefined)
    vi.doMock('@/lib/email', () => ({ emailFollowup, emailUpgradeNudge }))

    const { GET } = await import('./route')
    await GET(fakeRequest())

    expect(emailFollowup).not.toHaveBeenCalled()
    expect(sendWhatsApp).not.toHaveBeenCalled()
  })

  it('nunca envia follow-up para um lead do marketplace ainda bloqueado (locked=true), mesmo com plano pago', async () => {
    const blockedLead = {
      id: 'lead-2', name: 'Cliente Bloqueado 2', phone: '351933333333', status: 'novo', locked: true,
      source: 'marketplace', opened_at: null, professional_id: 'prof-2',
      professionals: { name: 'Prof Pro', email: 'profpro@example.com', phone: '351944444444', specialty: 'Canalização', plan: 'pro' },
    }

    const from = vi.fn((table: string) => {
      if (table === 'leads') return leadsChain([blockedLead])
      return leadsChain([])
    })
    vi.doMock('@/lib/supabase-admin', () => ({ supabaseAdmin: { from } }))

    const sendWhatsApp = vi.fn().mockResolvedValue({ status: 'sent' })
    vi.doMock('@/lib/whatsapp', () => ({ sendWhatsApp }))
    const emailFollowup = vi.fn().mockResolvedValue(undefined)
    const emailUpgradeNudge = vi.fn().mockResolvedValue(undefined)
    vi.doMock('@/lib/email', () => ({ emailFollowup, emailUpgradeNudge }))

    const { GET } = await import('./route')
    await GET(fakeRequest())

    expect(emailFollowup).not.toHaveBeenCalled()
    expect(sendWhatsApp).not.toHaveBeenCalled()
  })

  it('envia follow-up normalmente para um lead desbloqueado (plano Pro, locked=false)', async () => {
    const unlockedLead = {
      id: 'lead-3', name: 'Cliente Livre', phone: '351955555555', status: 'novo', locked: false,
      source: 'pessoal', opened_at: '2026-06-01T00:00:00Z', professional_id: 'prof-3',
      professionals: { name: 'Prof Pro', email: 'profpro@example.com', phone: '351966666666', specialty: 'Pintura', plan: 'pro' },
    }

    const from = vi.fn((table: string) => {
      if (table === 'leads') return leadsChain([unlockedLead])
      return leadsChain([])
    })
    vi.doMock('@/lib/supabase-admin', () => ({ supabaseAdmin: { from } }))

    const sendWhatsApp = vi.fn().mockResolvedValue({ status: 'sent' })
    vi.doMock('@/lib/whatsapp', () => ({ sendWhatsApp }))
    const emailFollowup = vi.fn().mockResolvedValue(undefined)
    const emailUpgradeNudge = vi.fn().mockResolvedValue(undefined)
    vi.doMock('@/lib/email', () => ({ emailFollowup, emailUpgradeNudge }))

    const { GET } = await import('./route')
    await GET(fakeRequest())

    // O mock não diferencia a janela D+2 de D+5, por isso o mesmo lead
    // "aparece" nas duas iterações — o que importa aqui é que o envio
    // aconteceu (ao contrário dos testes acima, onde nunca acontece).
    expect(emailFollowup).toHaveBeenCalled()
    expect(emailFollowup).toHaveBeenCalledWith(expect.objectContaining({ leadName: 'Cliente Livre' }))
  })

  it('follow-up automático é exclusivo do plano Pro: Starter desbloqueado nunca recebe email nem WhatsApp', async () => {
    const starterLead = {
      id: 'lead-starter', name: 'Cliente Starter', phone: '351911122233', status: 'novo', locked: false,
      source: 'pessoal', opened_at: '2026-06-01T00:00:00Z', professional_id: 'prof-starter',
      professionals: { name: 'Prof Starter', email: 'profstarter2@example.com', phone: '351922233344', specialty: 'Pintura', plan: 'starter' },
    }

    const from = vi.fn((table: string) => {
      if (table === 'leads') return leadsChain([starterLead])
      return leadsChain([])
    })
    vi.doMock('@/lib/supabase-admin', () => ({ supabaseAdmin: { from } }))

    const sendWhatsApp = vi.fn().mockResolvedValue({ status: 'sent' })
    vi.doMock('@/lib/whatsapp', () => ({ sendWhatsApp }))
    const emailFollowup = vi.fn().mockResolvedValue(undefined)
    const emailUpgradeNudge = vi.fn().mockResolvedValue(undefined)
    vi.doMock('@/lib/email', () => ({ emailFollowup, emailUpgradeNudge }))

    const { GET } = await import('./route')
    await GET(fakeRequest())

    expect(emailFollowup).not.toHaveBeenCalled()
    expect(sendWhatsApp).not.toHaveBeenCalled()
  })

  it('nunca envia follow-up para um lead do link pessoal ainda não aberto cuja quota do ciclo está esgotada (plano Pro)', async () => {
    const quotaExhaustedLead = {
      id: 'lead-4', name: 'Cliente Sem Quota', phone: '351977777777', status: 'novo', locked: false,
      source: 'pessoal', opened_at: null, professional_id: 'prof-4',
      professionals: { name: 'Prof Pro', email: 'profpro2@example.com', phone: '351988888888', specialty: 'Pintura', plan: 'pro' },
    }

    const from = vi.fn((table: string) => {
      if (table === 'leads') return leadsChain([quotaExhaustedLead])
      return leadsChain([])
    })
    vi.doMock('@/lib/supabase-admin', () => ({ supabaseAdmin: { from } }))

    const isPersonalLinkQuotaExhausted = vi.fn().mockResolvedValue(true)
    vi.doMock('@/lib/personal-link-limits', () => ({ isPersonalLinkQuotaExhausted }))

    const sendWhatsApp = vi.fn().mockResolvedValue({ status: 'sent' })
    vi.doMock('@/lib/whatsapp', () => ({ sendWhatsApp }))
    const emailFollowup = vi.fn().mockResolvedValue(undefined)
    const emailUpgradeNudge = vi.fn().mockResolvedValue(undefined)
    vi.doMock('@/lib/email', () => ({ emailFollowup, emailUpgradeNudge }))

    const { GET } = await import('./route')
    await GET(fakeRequest())

    expect(isPersonalLinkQuotaExhausted).toHaveBeenCalledWith('prof-4')
    expect(emailFollowup).not.toHaveBeenCalled()
    expect(sendWhatsApp).not.toHaveBeenCalled()
  })

  // P0 (2026-12-30, incidente real): depois de uma corrida manual ter
  // processado profissionais fora de âmbito (ver lib/professional-onboarding-funnel.ts),
  // ?dryRun=true passou a ser o único caminho aprovado para pré-visualizar
  // antes de qualquer disparo real — tem de calcular sem nenhum efeito,
  // mesmo com a flag ligada.
  describe('?dryRun=true — funil de onboarding', () => {
    it('calcula o plano de cada profissional sem enviar nada nem escrever no professional_email_log', async () => {
      process.env.ONBOARDING_FUNNEL_ENABLED = 'true'
      const prof = { id: 'prof-dry', name: 'Prof Dry', email: 'dry@example.com', slug: 'prof-dry', plan: 'free', created_at: '2026-12-29T00:00:00Z', trial_ends_at: null, prices_updated_at: null }

      const from = vi.fn((table: string) => {
        if (table === 'professionals') return leadsChain([prof])
        return leadsChain([])
      })
      vi.doMock('@/lib/supabase-admin', () => ({ supabaseAdmin: { from } }))
      vi.doMock('@/lib/whatsapp', () => ({ sendWhatsApp: vi.fn().mockResolvedValue({ status: 'sent' }) }))
      vi.doMock('@/lib/email', () => ({ emailFollowup: vi.fn(), emailUpgradeNudge: vi.fn() }))

      const planNextStep = vi.fn().mockResolvedValue([{ step: 'welcome', action: 'send' }])
      const processProfessionalFunnel = vi.fn()
      vi.doMock('@/lib/professional-onboarding-funnel', () => ({
        planNextStep, processProfessionalFunnel, FUNNEL_WINDOW_DAYS: 10,
      }))

      const { GET } = await import('./route')
      const res = await GET(fakeRequest({ dryRun: 'true' }))
      const json = await res.json()

      expect(processProfessionalFunnel).not.toHaveBeenCalled()
      expect(planNextStep).toHaveBeenCalledWith(prof)
      expect(json.onboardingFunnelDryRun).toEqual([
        { id: 'prof-dry', name: 'Prof Dry', email: 'dry@example.com', plans: [{ step: 'welcome', action: 'send' }] },
      ])
      expect(json.onboardingFunnelProcessed).toBe(0)

      delete process.env.ONBOARDING_FUNNEL_ENABLED
      vi.doUnmock('@/lib/professional-onboarding-funnel')
    })
  })
})
