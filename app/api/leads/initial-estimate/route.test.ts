import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import type { NextRequest } from 'next/server'

function fakeRequest(body: unknown): NextRequest {
  return { json: async () => body } as unknown as NextRequest
}

describe('POST /api/leads/initial-estimate', () => {
  beforeEach(() => vi.resetModules())
  afterEach(() => { vi.restoreAllMocks(); vi.doUnmock('@/lib/supabase-admin') })

  function mockDeps({ leadData, updatedInitialEstimate }: { leadData: unknown; updatedInitialEstimate?: unknown }) {
    const isThenable = (v: unknown) => {
      const obj = v as { then?: unknown }
      return (resolve: (v: unknown) => void) => resolve({ data: updatedInitialEstimate ?? null, error: null })
    }
    vi.doMock('@/lib/supabase-admin', () => ({
      supabaseAdmin: {
        from: (table: string) => {
          if (table !== 'leads') throw new Error(`tabela inesperada: ${table}`)
          return {
            select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: leadData, error: null }) }) }),
            update: () => ({
              eq: () => ({
                is: () => {
                  const result = { data: updatedInitialEstimate ? { initial_estimate: updatedInitialEstimate } : null, error: null }
                  return {
                    select: () => ({ maybeSingle: async () => result }),
                    then: (resolve: (v: unknown) => void) => resolve(result),
                  }
                },
              }),
            }),
          }
        },
      },
    }))
  }

  it('devolve 400 sem lead_id', async () => {
    mockDeps({ leadData: null })
    const { POST } = await import('./route')
    const res = await POST(fakeRequest({}))
    expect(res.status).toBe(400)
  })

  it('devolve 404 se o lead não existir', async () => {
    mockDeps({ leadData: null })
    const { POST } = await import('./route')
    const res = await POST(fakeRequest({ lead_id: 'inexistente' }))
    expect(res.status).toBe(404)
  })

  it('devolve o snapshot já existente sem recalcular (idempotente)', async () => {
    const existing = { available: true, min: 100, max: 200 }
    mockDeps({ leadData: { id: 'l1', initial_estimate: existing } })
    const { POST } = await import('./route')
    const res = await POST(fakeRequest({ lead_id: 'l1' }))
    const json = await res.json()
    expect(json.estimate).toEqual(existing)
  })

  it('marca "not_applicable" para lead do marketplace (não é link pessoal)', async () => {
    mockDeps({ leadData: { id: 'l1', initial_estimate: null, source: 'marketplace', professionals: { plan: 'pro' } } })
    const { POST } = await import('./route')
    const res = await POST(fakeRequest({ lead_id: 'l1' }))
    const json = await res.json()
    expect(json.estimate.available).toBe(false)
    expect(json.estimate.reason).toBe('not_applicable')
  })

  it('marca "not_applicable" para profissional sem plano Pro real', async () => {
    mockDeps({ leadData: { id: 'l1', initial_estimate: null, source: 'pessoal', professionals: { plan: 'starter' } } })
    const { POST } = await import('./route')
    const res = await POST(fakeRequest({ lead_id: 'l1' }))
    const json = await res.json()
    expect(json.estimate.available).toBe(false)
    expect(json.estimate.reason).toBe('not_applicable')
  })

  it('calcula a estimativa para Pintura via link pessoal Pro, com nota de IVA isento', async () => {
    mockDeps({
      leadData: {
        id: 'l1', initial_estimate: null, source: 'pessoal', metadata: {},
        q3_area_m2: 40, q1_tipo_trabalho: 'Interior',
        professionals: { plan: 'pro', name: 'Ana Pintora', vat_regime: 'isento_art53', vat_prices_include_tax: null, professional_pricing: [] },
      },
    })
    const { POST } = await import('./route')
    const res = await POST(fakeRequest({ lead_id: 'l1' }))
    const json = await res.json()
    expect(json.estimate.available).toBe(true)
    expect(json.estimate.vat_note).toBe('Isento de IVA — artigo 53.º do CIVA.')
    expect(json.estimate.professional_name).toBe('Ana Pintora')
    expect(typeof json.estimate.min).toBe('number')
    expect(typeof json.estimate.max).toBe('number')
  })

  it('marca "no_pricing" quando a especialidade não tem fórmula nem preço do profissional', async () => {
    mockDeps({
      leadData: {
        id: 'l1', initial_estimate: null, source: 'pessoal', metadata: { _service_specialty: 'Ar Condicionado' },
        professionals: { plan: 'pro', name: 'Ana', vat_regime: null, vat_prices_include_tax: null, professional_pricing: [] },
      },
    })
    const { POST } = await import('./route')
    const res = await POST(fakeRequest({ lead_id: 'l1' }))
    const json = await res.json()
    expect(json.estimate.available).toBe(false)
    expect(json.estimate.reason).toBe('no_pricing')
  })
})
