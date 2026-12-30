import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import type { NextRequest } from 'next/server'

function fakeRequest(body: unknown): NextRequest {
  return { json: async () => body } as unknown as NextRequest
}

describe('POST /api/admin/emails/send-test', () => {
  beforeEach(() => { vi.resetModules() })
  afterEach(() => {
    vi.restoreAllMocks()
    vi.doUnmock('@/lib/admin-auth')
    vi.doUnmock('@/lib/supabase-admin')
    vi.doUnmock('@/lib/email')
  })

  it('bloqueia quem não é admin', async () => {
    vi.doMock('@/lib/admin-auth', () => ({ getAuthenticatedAdmin: async () => null }))
    vi.doMock('@/lib/supabase-admin', () => ({ supabaseAdmin: { from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null }) }) }) }) } }))
    const { POST } = await import('./route')
    const res = await POST(fakeRequest({}))
    expect(res.status).toBe(403)
  })

  it('ignora qualquer destinatário vindo do browser — envia sempre só para a conta do admin, com [TESTE] no assunto', async () => {
    const inserted: Record<string, unknown>[] = []
    vi.doMock('@/lib/admin-auth', () => ({ getAuthenticatedAdmin: async () => ({ id: 'admin-1' }) }))
    vi.doMock('@/lib/supabase-admin', () => ({
      supabaseAdmin: {
        from: () => ({
          select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { id: 'prof-gilson' } }) }) }),
          insert: async (row: Record<string, unknown>) => { inserted.push(row); return { error: null } },
        }),
      },
    }))
    const emailManual = vi.fn().mockResolvedValue({ id: 'resend-test-1' })
    vi.doMock('@/lib/email', () => ({ emailManual }))

    const { POST } = await import('./route')
    const res = await POST(fakeRequest({ subject: 'Aviso real', body: 'Texto', professionalIds: ['nao-devia-ser-usado'] }))
    const json = await res.json()

    expect(res.status).toBe(200)
    expect(json.ok).toBe(true)
    expect(emailManual).toHaveBeenCalledWith({ email: 'gilsongomesoliveira1@hotmail.com', subject: '[TESTE] Aviso real', bodyText: 'Texto' })
    expect(inserted).toContainEqual(expect.objectContaining({ professional_id: 'prof-gilson', step: 'manual', status: 'sent', subject: '[TESTE] Aviso real', resend_id: 'resend-test-1' }))
  })

  it('falha do Resend no teste: devolve 500 com a razão, nunca esconde o erro', async () => {
    vi.doMock('@/lib/admin-auth', () => ({ getAuthenticatedAdmin: async () => ({ id: 'admin-1' }) }))
    vi.doMock('@/lib/supabase-admin', () => ({
      supabaseAdmin: { from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null }) }) }) }) },
    }))
    const emailManual = vi.fn().mockRejectedValue(new Error('Resend error 500'))
    vi.doMock('@/lib/email', () => ({ emailManual }))

    const { POST } = await import('./route')
    const res = await POST(fakeRequest({ subject: 'Aviso', body: 'Texto' }))
    const json = await res.json()

    expect(res.status).toBe(500)
    expect(json.error).toBe('Resend error 500')
  })
})
