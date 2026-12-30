import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import type { NextRequest } from 'next/server'

interface Queryable {
  select: () => Queryable
  in: () => Queryable
  order: () => Queryable
  then: (resolve: (v: { data: unknown[]; error: null }) => void) => void
}

function queryable(rows: unknown[]): Queryable {
  const builder: Queryable = {
    select: () => builder,
    in: () => builder,
    order: () => builder,
    then: (resolve) => resolve({ data: rows, error: null }),
  }
  return builder
}

describe('POST /api/admin/emails/preview', () => {
  beforeEach(() => { vi.resetModules() })
  afterEach(() => {
    vi.restoreAllMocks()
    vi.doUnmock('@/lib/admin-auth')
    vi.doUnmock('@/lib/supabase-admin')
  })

  function fakeRequest(body: unknown): NextRequest {
    return { json: async () => body } as unknown as NextRequest
  }

  it('bloqueia quem não é admin', async () => {
    vi.doMock('@/lib/admin-auth', () => ({ getAuthenticatedAdmin: async () => null }))
    vi.doMock('@/lib/supabase-admin', () => ({ supabaseAdmin: { from: () => queryable([]) } }))
    const { POST } = await import('./route')
    const res = await POST(fakeRequest({}))
    expect(res.status).toBe(403)
  })

  it('exige assunto, texto e pelo menos 1 destinatário', async () => {
    vi.doMock('@/lib/admin-auth', () => ({ getAuthenticatedAdmin: async () => ({ id: 'admin-1' }) }))
    vi.doMock('@/lib/supabase-admin', () => ({ supabaseAdmin: { from: () => queryable([]) } }))
    const { POST } = await import('./route')

    expect((await POST(fakeRequest({ body: 'x', professionalIds: ['p1'] }))).status).toBe(400)
    expect((await POST(fakeRequest({ subject: 'x', professionalIds: ['p1'] }))).status).toBe(400)
    expect((await POST(fakeRequest({ subject: 'x', body: 'y', professionalIds: [] }))).status).toBe(400)
  })

  it('resolve a lista exata contra a base de dados (nunca confia no browser) e renderiza o html final', async () => {
    vi.doMock('@/lib/admin-auth', () => ({ getAuthenticatedAdmin: async () => ({ id: 'admin-1' }) }))
    vi.doMock('@/lib/supabase-admin', () => ({
      supabaseAdmin: {
        from: () => queryable([
          { id: 'p1', name: 'Ana', email: 'ana@example.com' },
          { id: 'p2', name: 'Bruno', email: null }, // sem email — nunca recebe, nunca aparece na lista
        ]),
      },
    }))

    const { POST } = await import('./route')
    const res = await POST(fakeRequest({ subject: 'Aviso', body: 'Olá a todos', professionalIds: ['p1', 'p2'] }))
    const json = await res.json()

    expect(res.status).toBe(200)
    expect(json.subject).toBe('Aviso')
    expect(json.recipients).toEqual([{ id: 'p1', name: 'Ana', email: 'ana@example.com' }])
    expect(json.total).toBe(1)
    expect(json.skippedNoEmail).toBe(1)
    expect(json.html).toContain('Olá a todos')
  })
})
