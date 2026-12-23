import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import type { NextRequest } from 'next/server'

function fakeParams(id: string) {
  return { params: Promise.resolve({ id }) }
}

describe('GET /api/leads/[id]/estimate-pdf', () => {
  beforeEach(() => vi.resetModules())
  afterEach(() => { vi.restoreAllMocks(); vi.doUnmock('@/lib/supabase-admin') })

  function mockDeps(leadData: unknown) {
    vi.doMock('@/lib/supabase-admin', () => ({
      supabaseAdmin: {
        from: (table: string) => {
          if (table !== 'leads') throw new Error(`tabela inesperada: ${table}`)
          return { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: leadData, error: null }) }) }) }
        },
      },
    }))
  }

  it('devolve 404 se o lead não existir', async () => {
    mockDeps(null)
    const { GET } = await import('./route')
    const res = await GET({} as unknown as NextRequest, fakeParams('inexistente'))
    expect(res.status).toBe(404)
  })

  it('devolve 404 para lead do marketplace (não é link pessoal)', async () => {
    mockDeps({ id: 'l1', source: 'marketplace', initial_estimate: { available: true, min: 1, max: 2 }, professionals: { plan: 'pro' } })
    const { GET } = await import('./route')
    const res = await GET({} as unknown as NextRequest, fakeParams('l1'))
    expect(res.status).toBe(404)
  })

  it('devolve 404 se o profissional já não tem plano Pro', async () => {
    mockDeps({ id: 'l1', source: 'pessoal', initial_estimate: { available: true, min: 1, max: 2 }, professionals: { plan: 'starter' } })
    const { GET } = await import('./route')
    const res = await GET({} as unknown as NextRequest, fakeParams('l1'))
    expect(res.status).toBe(404)
  })

  it('devolve 404 se não houver estimativa disponível', async () => {
    mockDeps({ id: 'l1', source: 'pessoal', initial_estimate: { available: false, reason: 'no_pricing' }, professionals: { plan: 'pro' } })
    const { GET } = await import('./route')
    const res = await GET({} as unknown as NextRequest, fakeParams('l1'))
    expect(res.status).toBe(404)
  })

  it('serve o PDF quando tudo é válido (link pessoal, Pro, estimativa disponível)', async () => {
    mockDeps({
      id: 'l1', name: 'Maria Cliente', source: 'pessoal',
      initial_estimate: {
        available: true, min: 300, max: 450, descricao: 'Pintura interior — 40m² paredes',
        professional_name: 'Ana Pintora', vat_note: 'IVA a confirmar pelo profissional.',
        generated_at: '2026-12-23T10:00:00Z',
      },
      professionals: { plan: 'pro' },
    })
    const { GET } = await import('./route')
    const res = await GET({} as unknown as NextRequest, fakeParams('l1'))
    expect(res.status).toBe(200)
    expect(res.headers.get('Content-Type')).toBe('application/pdf')
    expect(res.headers.get('Content-Disposition')).toContain('attachment')
    const buf = Buffer.from(await res.arrayBuffer())
    expect(buf.slice(0, 5).toString('ascii')).toBe('%PDF-')
  })
})
