import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import type { NextRequest } from 'next/server'

function fakeRequest(body: unknown): NextRequest {
  return { json: async () => body } as unknown as NextRequest
}

function mockAuth(userId: string | null) {
  vi.doMock('@/lib/supabase-server', () => ({
    createClient: async () => ({
      auth: { getUser: async () => ({ data: { user: userId ? { id: userId } : null } }) },
    }),
  }))
}

function mockDb({
  professional = { id: 'prof-1', vat_regime: 'tributavel' },
  lead,
  existingQuote = null,
}: {
  professional?: Record<string, unknown> | null
  lead: Record<string, unknown> | null
  existingQuote?: Record<string, unknown> | null
}) {
  const upserts: Record<string, unknown>[] = []
  vi.doMock('@/lib/supabase-admin', () => ({
    supabaseAdmin: {
      from: (table: string) => {
        if (table === 'professionals') return { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: professional }) }) }) }
        if (table === 'leads') return { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: lead }) }) }) }
        if (table === 'quotes') {
          return {
            select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: existingQuote }) }) }),
            upsert: (payload: Record<string, unknown>) => {
              upserts.push(payload)
              return { select: () => ({ single: async () => ({ data: { id: 'quote-1', ...payload }, error: null }) }) }
            },
          }
        }
        throw new Error(`tabela inesperada: ${table}`)
      },
    },
  }))
  return { upserts }
}

const baseLead = { id: 'lead-1', professional_id: 'prof-1' }

describe('POST /api/quote/vat — calculadora de IVA do orçamento final', () => {
  beforeEach(() => vi.resetModules())
  afterEach(() => { vi.restoreAllMocks(); vi.doUnmock('@/lib/supabase-admin'); vi.doUnmock('@/lib/supabase-server') })

  it('exige sessão autenticada', async () => {
    mockAuth(null)
    mockDb({ lead: baseLead })
    const { POST } = await import('./route')
    const res = await POST(fakeRequest({ lead_id: 'lead-1', mode: 'taxa_unica', valor_mao_obra: 800, valor_materiais: 200, rate_unica: 23 }))
    expect(res.status).toBe(401)
  })

  it('rejeita taxa_unica quando materiais excedem 20% — regra legal, não preferência', async () => {
    mockAuth('user-1')
    mockDb({ lead: baseLead })
    const { POST } = await import('./route')
    const res = await POST(fakeRequest({ lead_id: 'lead-1', mode: 'taxa_unica', valor_mao_obra: 700, valor_materiais: 300, rate_unica: 23 }))
    expect(res.status).toBe(422)
    const json = await res.json()
    expect(json.message).toContain('discriminar')
  })

  it('rejeita 6% sem confirmação da verba 2.27', async () => {
    mockAuth('user-1')
    mockDb({ lead: baseLead })
    const { POST } = await import('./route')
    const res = await POST(fakeRequest({ lead_id: 'lead-1', mode: 'taxa_unica', valor_mao_obra: 800, valor_materiais: 200, rate_unica: 6, verba_227_confirmed: false }))
    expect(res.status).toBe(422)
    const json = await res.json()
    expect(json.message).toContain('verba 2.27')
  })

  it('aceita taxa única 6% com materiais <=20% e verba confirmada', async () => {
    mockAuth('user-1')
    const { upserts } = mockDb({ lead: baseLead })
    const { POST } = await import('./route')
    const res = await POST(fakeRequest({ lead_id: 'lead-1', mode: 'taxa_unica', valor_mao_obra: 800, valor_materiais: 200, rate_unica: 6, verba_227_confirmed: true }))
    expect(res.status).toBe(200)
    const json = await res.json()
    expect(json.result.ivaTotal).toBe(60)
    expect(json.result.total).toBe(1060)
    expect(upserts[0].vat_rate_unica).toBe(6)
  })

  it('discriminado acima de 20% respeita a taxa que o profissional escolher para os materiais (Informação Vinculativa 21328 — "a taxa que lhes corresponda", nunca forçada a 23%)', async () => {
    mockAuth('user-1')
    const { upserts } = mockDb({ lead: baseLead })
    const { POST } = await import('./route')
    const res = await POST(fakeRequest({
      lead_id: 'lead-1', mode: 'discriminado', valor_mao_obra: 600, valor_materiais: 400,
      rate_mao_obra: 6, rate_materiais: 6, verba_227_confirmed: true,
    }))
    expect(res.status).toBe(200)
    const json = await res.json()
    expect(json.result.breakdown[1]).toEqual({ label: 'Materiais — 6%', base: 400, rate: 6, iva: 24 })
    expect(upserts[0].vat_rate_materiais).toBe(6)
  })

  it('discriminado acima de 20% — materiais a 23% continua válido quando é essa a taxa escolhida', async () => {
    mockAuth('user-1')
    const { upserts } = mockDb({ lead: baseLead })
    const { POST } = await import('./route')
    const res = await POST(fakeRequest({
      lead_id: 'lead-1', mode: 'discriminado', valor_mao_obra: 600, valor_materiais: 400,
      rate_mao_obra: 6, rate_materiais: 23, verba_227_confirmed: true,
    }))
    expect(res.status).toBe(200)
    const json = await res.json()
    expect(json.result.breakdown[1]).toEqual({ label: 'Materiais — 23%', base: 400, rate: 23, iva: 92 })
    expect(upserts[0].vat_rate_materiais).toBe(23)
  })

  it('discriminado exige a taxa dos materiais — não aceita em branco nem valor fora de 6/23', async () => {
    mockAuth('user-1')
    mockDb({ lead: baseLead })
    const { POST } = await import('./route')
    const res = await POST(fakeRequest({
      lead_id: 'lead-1', mode: 'discriminado', valor_mao_obra: 600, valor_materiais: 400,
      rate_mao_obra: 23, verba_227_confirmed: false,
    }))
    expect(res.status).toBe(400)
  })

  it('conta isenta (art. 53.º) nunca confirma IVA por orçamento', async () => {
    mockAuth('user-1')
    mockDb({ lead: baseLead, professional: { id: 'prof-1', vat_regime: 'isento_art53' } })
    const { POST } = await import('./route')
    const res = await POST(fakeRequest({ lead_id: 'lead-1', mode: 'taxa_unica', valor_mao_obra: 800, valor_materiais: 200, rate_unica: 23 }))
    expect(res.status).toBe(409)
  })

  it('bloqueia depois de a proposta já ter sido enviada', async () => {
    mockAuth('user-1')
    mockDb({ lead: baseLead, existingQuote: { status: 'enviado', value_source: 'calculated' } })
    const { POST } = await import('./route')
    const res = await POST(fakeRequest({ lead_id: 'lead-1', mode: 'taxa_unica', valor_mao_obra: 800, valor_materiais: 200, rate_unica: 23 }))
    expect(res.status).toBe(409)
  })

  it('recusa lead de outro profissional', async () => {
    mockAuth('user-1')
    mockDb({ lead: { id: 'lead-1', professional_id: 'outro-prof' } })
    const { POST } = await import('./route')
    const res = await POST(fakeRequest({ lead_id: 'lead-1', mode: 'taxa_unica', valor_mao_obra: 800, valor_materiais: 200, rate_unica: 23 }))
    expect(res.status).toBe(404)
  })
})
