import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

function orderChain(data: unknown) {
  return { select: () => ({ order: async () => ({ data }) }) }
}

const todayIso = new Date().toISOString()
const fiveDaysAgoIso = new Date(Date.now() - 5 * 86_400_000).toISOString()

const professionals = [
  { id: 'p1', name: 'Prof Um', email: 'um@example.com', slug: 'prof-um', plan: 'free', created_at: todayIso, trial_ends_at: null, prices_updated_at: null, active: true },
  { id: 'p2', name: 'Prof Dois', email: 'dois@example.com', slug: 'prof-dois', plan: 'free', created_at: todayIso, trial_ends_at: null, prices_updated_at: null, active: true },
  { id: 'p3', name: 'Prof Três', email: 'tres@example.com', slug: 'prof-tres', plan: 'free', created_at: fiveDaysAgoIso, trial_ends_at: null, prices_updated_at: null, active: true },
  { id: 'p4', name: 'Prof Quatro', email: 'quatro@example.com', slug: 'prof-quatro', plan: 'pro', created_at: fiveDaysAgoIso, trial_ends_at: null, prices_updated_at: null, active: false },
]

const logs = [
  { id: 'l1', professional_id: 'p1', step: 'welcome', status: 'sent', reason: null, resend_id: 'r1', created_at: todayIso },
  { id: 'l2', professional_id: 'p3', step: 'welcome', status: 'sent', reason: null, resend_id: 'r2', created_at: fiveDaysAgoIso },
  { id: 'l3', professional_id: 'p3', step: 'day2', status: 'skipped', reason: 'passos_concluidos', resend_id: null, created_at: fiveDaysAgoIso },
  { id: 'l4', professional_id: 'p4', step: 'day5', status: 'failed', reason: 'Resend error 500', resend_id: null, created_at: todayIso },
]

describe('GET /api/admin/email-log', () => {
  beforeEach(() => {
    vi.resetModules()
  })
  afterEach(() => {
    vi.restoreAllMocks()
    vi.doUnmock('@/lib/admin-auth')
    vi.doUnmock('@/lib/supabase-admin')
    vi.doUnmock('@/lib/professional-onboarding-funnel')
  })

  it('bloqueia quem não é admin', async () => {
    vi.doMock('@/lib/admin-auth', () => ({ getAuthenticatedAdmin: async () => null }))
    vi.doMock('@/lib/supabase-admin', () => ({ supabaseAdmin: { from: () => orderChain([]) } }))
    const { GET } = await import('./route')
    const res = await GET()
    expect(res.status).toBe(403)
  })

  it('cruza criados vs boas-vindas enviados (hoje e total), conta por passo e lista em falta/erro — nunca chama processProfessionalFunnel nem envia nada', async () => {
    vi.doMock('@/lib/admin-auth', () => ({ getAuthenticatedAdmin: async () => ({ id: 'admin-1' }) }))
    vi.doMock('@/lib/supabase-admin', () => ({
      supabaseAdmin: { from: (table: string) => orderChain(table === 'professionals' ? professionals : logs) },
    }))
    const planNextStep = vi.fn(async (prof: { id: string }) =>
      prof.id === 'p2' ? [{ step: 'welcome', action: 'send' }] : []
    )
    vi.doMock('@/lib/professional-onboarding-funnel', () => ({ planNextStep }))

    const { GET } = await import('./route')
    const res = await GET()
    const json = await res.json()

    expect(res.status).toBe(200)

    // Hoje: p1 e p2 criados hoje; só p1 tem welcome/sent.
    expect(json.today).toEqual({
      professionalsCreated: 2,
      welcomeSent: 1,
      missing: [{ id: 'p2', name: 'Prof Dois', slug: 'prof-dois', status: null, reason: null }],
    })

    // Total: p1 e p3 têm welcome/sent; p2 e p4 não têm nenhum.
    expect(json.total.professionalsCreated).toBe(4)
    expect(json.total.welcomeSent).toBe(2)
    // p4 não tem NENHUM log do passo 'welcome' (só um day5/failed, que é um
    // passo diferente) — por isso aparece aqui sem status/reason, tal como
    // p2; a falha do day5 é que aparece, à parte, em missingOrError.
    expect(json.total.missing).toEqual(expect.arrayContaining([
      { id: 'p2', name: 'Prof Dois', slug: 'prof-dois', status: null, reason: null },
      { id: 'p4', name: 'Prof Quatro', slug: 'prof-quatro', status: null, reason: null },
    ]))
    expect(json.total.missing).toHaveLength(2)

    // Por passo
    expect(json.byStep.welcome).toEqual({ sent: 2, skipped: 0, failed: 0, today: { sent: 1, skipped: 0, failed: 0 } })
    expect(json.byStep.day2).toEqual({ sent: 0, skipped: 1, failed: 0, today: { sent: 0, skipped: 0, failed: 0 } })
    expect(json.byStep.day5).toEqual({ sent: 0, skipped: 0, failed: 1, today: { sent: 0, skipped: 0, failed: 1 } })

    // Em falta ou com erro: p2 (devido, via planNextStep) + p4 (falhado, p4 é
    // inativo e por isso nunca passa por planNextStep — só entra pela falha real).
    expect(json.missingOrError).toEqual(expect.arrayContaining([
      expect.objectContaining({ professionalId: 'p2', step: 'welcome', kind: 'devido' }),
      expect.objectContaining({ professionalId: 'p4', step: 'day5', kind: 'falhado', reason: 'Resend error 500' }),
    ]))
    expect(json.missingOrError).toHaveLength(2)
    expect(planNextStep).not.toHaveBeenCalledWith(expect.objectContaining({ id: 'p4' }))

    // Lista cronológica completa — todos os 4 registos, sem filtrar nada.
    expect(json.entries).toHaveLength(4)
  })
})
