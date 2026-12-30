import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import type { NextRequest } from 'next/server'

interface Queryable {
  select: () => Queryable
  in: () => Queryable
  then: (resolve: (v: { data: unknown[]; error: null }) => void) => void
}

function queryable(rows: unknown[]): Queryable {
  const builder: Queryable = {
    select: () => builder,
    in: () => builder,
    then: (resolve) => resolve({ data: rows, error: null }),
  }
  return builder
}

function fakeRequest(body: unknown): NextRequest {
  return { json: async () => body } as unknown as NextRequest
}

describe('POST /api/admin/emails/send', () => {
  beforeEach(() => { vi.resetModules() })
  afterEach(() => {
    vi.restoreAllMocks()
    vi.doUnmock('@/lib/admin-auth')
    vi.doUnmock('@/lib/supabase-admin')
    vi.doUnmock('@/lib/email')
  })

  it('bloqueia quem não é admin', async () => {
    vi.doMock('@/lib/admin-auth', () => ({ getAuthenticatedAdmin: async () => null }))
    vi.doMock('@/lib/supabase-admin', () => ({ supabaseAdmin: { from: () => queryable([]) } }))
    const { POST } = await import('./route')
    const res = await POST(fakeRequest({}))
    expect(res.status).toBe(403)
  })

  it('envia a cada destinatário, regista "sent" com o resend_id e assunto, e reporta contagens', async () => {
    const inserted: Record<string, unknown>[] = []
    vi.doMock('@/lib/admin-auth', () => ({ getAuthenticatedAdmin: async () => ({ id: 'admin-1' }) }))
    vi.doMock('@/lib/supabase-admin', () => ({
      supabaseAdmin: {
        from: (table: string) => {
          if (table === 'professionals') return queryable([
            { id: 'p1', name: 'Ana', email: 'ana@example.com' },
            { id: 'p2', name: 'Bruno', email: 'bruno@example.com' },
          ])
          return { insert: async (row: Record<string, unknown>) => { inserted.push(row); return { error: null } } }
        },
      },
    }))
    const emailManual = vi.fn().mockResolvedValue({ id: 'resend-xyz' })
    vi.doMock('@/lib/email', () => ({ emailManual }))

    const { POST } = await import('./route')
    const res = await POST(fakeRequest({ subject: 'Aviso', body: 'Texto', professionalIds: ['p1', 'p2'] }))
    const json = await res.json()

    expect(res.status).toBe(200)
    expect(emailManual).toHaveBeenCalledWith({ email: 'ana@example.com', subject: 'Aviso', bodyText: 'Texto' })
    expect(emailManual).toHaveBeenCalledWith({ email: 'bruno@example.com', subject: 'Aviso', bodyText: 'Texto' })
    expect(json.sent).toBe(2)
    expect(json.failed).toBe(0)
    expect(inserted).toEqual(expect.arrayContaining([
      expect.objectContaining({ professional_id: 'p1', step: 'manual', status: 'sent', subject: 'Aviso', resend_id: 'resend-xyz' }),
      expect.objectContaining({ professional_id: 'p2', step: 'manual', status: 'sent', subject: 'Aviso', resend_id: 'resend-xyz' }),
    ]))
  })

  it('falha de envio a 1 destinatário nunca bloqueia os outros, e regista "failed" com a razão', async () => {
    const inserted: Record<string, unknown>[] = []
    vi.doMock('@/lib/admin-auth', () => ({ getAuthenticatedAdmin: async () => ({ id: 'admin-1' }) }))
    vi.doMock('@/lib/supabase-admin', () => ({
      supabaseAdmin: {
        from: (table: string) => {
          if (table === 'professionals') return queryable([
            { id: 'p1', name: 'Ana', email: 'ana@example.com' },
            { id: 'p2', name: 'Bruno', email: 'bruno@example.com' },
          ])
          return { insert: async (row: Record<string, unknown>) => { inserted.push(row); return { error: null } } }
        },
      },
    }))
    const emailManual = vi.fn()
      .mockResolvedValueOnce({ id: 'resend-ok' })
      .mockRejectedValueOnce(new Error('Resend error 500'))
    vi.doMock('@/lib/email', () => ({ emailManual }))

    const { POST } = await import('./route')
    const res = await POST(fakeRequest({ subject: 'Aviso', body: 'Texto', professionalIds: ['p1', 'p2'] }))
    const json = await res.json()

    expect(json.sent).toBe(1)
    expect(json.failed).toBe(1)
    expect(inserted).toContainEqual(expect.objectContaining({ professional_id: 'p2', step: 'manual', status: 'failed', reason: 'Resend error 500' }))
  })

  it('profissional sem email registado: nunca chama emailManual, regista "failed" direto', async () => {
    const inserted: Record<string, unknown>[] = []
    vi.doMock('@/lib/admin-auth', () => ({ getAuthenticatedAdmin: async () => ({ id: 'admin-1' }) }))
    vi.doMock('@/lib/supabase-admin', () => ({
      supabaseAdmin: {
        from: (table: string) => {
          if (table === 'professionals') return queryable([{ id: 'p1', name: 'Ana', email: null }])
          return { insert: async (row: Record<string, unknown>) => { inserted.push(row); return { error: null } } }
        },
      },
    }))
    const emailManual = vi.fn()
    vi.doMock('@/lib/email', () => ({ emailManual }))

    const { POST } = await import('./route')
    const res = await POST(fakeRequest({ subject: 'Aviso', body: 'Texto', professionalIds: ['p1'] }))
    const json = await res.json()

    expect(emailManual).not.toHaveBeenCalled()
    expect(json.failed).toBe(1)
    expect(inserted).toContainEqual(expect.objectContaining({ professional_id: 'p1', status: 'failed', reason: 'sem email registado' }))
  })
})
