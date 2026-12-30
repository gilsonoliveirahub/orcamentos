import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import type { NextRequest } from 'next/server'

function fakeRequest(body: unknown): NextRequest {
  return { json: async () => body, headers: new Headers() } as unknown as NextRequest
}

// P0 (2026-12-30): register/route.ts passou a usar after() (next/server) para
// as chamadas de email, em vez de fire-and-forget sem await — ver o
// comentário nesse ficheiro. Fora de um pedido real do Next.js, after() real
// lança "called outside a request scope" (confirmado em
// node_modules/next/dist/server/after/after.js), por isso os testes têm de
// mockar next/server só nesse ponto — NextRequest/NextResponse continuam a
// ser os reais, usados tal como antes.
function mockNextServerAfter() {
  vi.doMock('next/server', async () => {
    const actual = await vi.importActual<typeof import('next/server')>('next/server')
    return { ...actual, after: (fn: () => unknown) => { fn() } }
  })
}

// `from('professionals')` precisa de suportar tanto a cadeia de leitura
// (select().eq().maybeSingle(), usada para a verificação de idempotência)
// como insert().select('id').single() (precisamos do id novo para o
// professional_email_log) — `from('clients')` e `from('professional_email_log')`
// só usam insert() direto (sem select() a seguir), por isso o builder devolvido
// por insert() tem de ser "thenable" (como o verdadeiro query builder do
// Supabase) para funcionar nos dois casos.
function mockSupabaseAdmin({ createUser, existingProfessional = null, insertError = null, newProfessionalId = 'new-prof-id' }: {
  createUser: () => Promise<{ data: { user: { id: string } } | null; error: { message: string } | null }>
  existingProfessional?: { id: string } | null
  insertError?: { message: string } | null
  newProfessionalId?: string
}) {
  function insertBuilder(table: string) {
    const result = table === 'professionals'
      ? { data: existingProfessional ? null : { id: newProfessionalId }, error: insertError }
      : { data: null, error: null }
    return {
      select: () => ({ single: async () => result }),
      then: (resolve: (v: typeof result) => void) => resolve(result),
    }
  }
  return {
    supabaseAdmin: {
      auth: { admin: { createUser } },
      from: (table: string) => ({
        select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: existingProfessional, error: null }) }) }),
        insert: () => insertBuilder(table),
      }),
    },
  }
}

let emailMocks: { emailBoasVindas: ReturnType<typeof vi.fn>; emailNovaProfissao: ReturnType<typeof vi.fn>; emailNovoRegisto: ReturnType<typeof vi.fn> }

describe('POST /api/auth/register — mensagens de erro amigáveis', () => {
  beforeEach(() => {
    vi.resetModules()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    // Fresh a cada teste — nunca partilhado, para não arrastar contagens de
    // chamadas de um teste para o seguinte (importa para os asserts de
    // "não foi chamado" nos testes de idempotência abaixo).
    emailMocks = { emailBoasVindas: vi.fn().mockResolvedValue(undefined), emailNovaProfissao: vi.fn().mockResolvedValue(undefined), emailNovoRegisto: vi.fn().mockResolvedValue(undefined) }
    mockNextServerAfter()
  })
  afterEach(() => {
    vi.restoreAllMocks()
    vi.doUnmock('@/lib/supabase-admin')
    vi.doUnmock('@/lib/email')
    vi.doUnmock('@/lib/analytics')
    vi.doUnmock('next/server')
  })

  it('email já registado no Supabase Auth: devolve mensagem em português, nunca o texto técnico original', async () => {
    vi.doMock('@/lib/supabase-admin', () => mockSupabaseAdmin({
      createUser: async () => ({ data: null, error: { message: 'User already registered' } }),
    }))
    vi.doMock('@/lib/email', () => emailMocks)

    const { POST } = await import('./route')
    const res = await POST(fakeRequest({ password: '123456', role: 'client', name: 'Cliente', email: 'ja@existe.com' }))
    const json = await res.json()

    expect(res.status).toBe(400)
    expect(json.error).toBe('Este email já está registado. Tente entrar ou recuperar a password.')
    expect(json.error).not.toContain('User already registered')
  })

  it('violação de unique constraint ao criar profissional: devolve mensagem em português, nunca o SQL técnico', async () => {
    vi.doMock('@/lib/supabase-admin', () => mockSupabaseAdmin({
      createUser: async () => ({ data: { user: { id: 'user-1' } }, error: null }),
      insertError: { message: 'duplicate key value violates unique constraint "professionals_slug_key"' },
    }))
    vi.doMock('@/lib/email', () => emailMocks)

    const { POST } = await import('./route')
    const res = await POST(fakeRequest({ password: '123456', role: 'professional', name: 'Profissional', email: 'novo@example.com', specialty: 'Pintura' }))
    const json = await res.json()

    expect(res.status).toBe(400)
    expect(json.error).toBe('Já existe um registo com estes dados.')
    expect(json.error).not.toContain('constraint')
  })

  it('erro inesperado (exceção): devolve mensagem genérica em português, nunca a mensagem da exceção', async () => {
    vi.doMock('@/lib/supabase-admin', () => ({
      supabaseAdmin: {
        auth: { admin: { createUser: async () => { throw new Error('ECONNREFUSED 127.0.0.1:5432') } } },
      },
    }))
    vi.doMock('@/lib/email', () => emailMocks)

    const { POST } = await import('./route')
    const res = await POST(fakeRequest({ password: '123456', role: 'client', name: 'Cliente', email: 'x@example.com' }))
    const json = await res.json()

    expect(res.status).toBe(500)
    expect(json.error).toBe('Não foi possível concluir o pedido. Tente novamente dentro de instantes.')
    expect(json.error).not.toContain('ECONNREFUSED')
  })

  it('sucesso: cria a conta normalmente e não mexe na resposta de sucesso', async () => {
    vi.doMock('@/lib/supabase-admin', () => mockSupabaseAdmin({
      createUser: async () => ({ data: { user: { id: 'user-2' } }, error: null }),
    }))
    vi.doMock('@/lib/email', () => emailMocks)
    vi.doMock('@/lib/analytics', () => ({ recordRegistrationCompleted: vi.fn().mockResolvedValue(undefined), clientIpFrom: () => 'unknown' }))

    const { POST } = await import('./route')
    const res = await POST(fakeRequest({ password: '123456', role: 'client', name: 'Cliente', email: 'ok@example.com' }))
    const json = await res.json()

    expect(res.status).toBe(200)
    expect(json.ok).toBe(true)
  })

  it('sucesso profissional: regista registration_completed uma única vez, com papel "profissional"', async () => {
    const recordRegistrationCompleted = vi.fn().mockResolvedValue(undefined)
    vi.doMock('@/lib/supabase-admin', () => mockSupabaseAdmin({
      createUser: async () => ({ data: { user: { id: 'user-3' } }, error: null }),
    }))
    vi.doMock('@/lib/email', () => emailMocks)
    vi.doMock('@/lib/analytics', () => ({ recordRegistrationCompleted, clientIpFrom: () => '1.2.3.4' }))

    const { POST } = await import('./route')
    await POST(fakeRequest({ password: '123456', role: 'professional', name: 'Profissional', email: 'prof@example.com', specialty: 'Pintura' }))
    // recordRegistrationCompleted agora corre dentro de after() (mockado
    // para correr de imediato, mas ainda assíncrono) — dar espaço aos
    // microtasks antes de verificar, como no teste dedicado a after() abaixo.
    await new Promise(resolve => setTimeout(resolve, 0))

    expect(recordRegistrationCompleted).toHaveBeenCalledTimes(1)
    expect(recordRegistrationCompleted).toHaveBeenCalledWith(expect.objectContaining({ role: 'profissional' }))
  })

  it('sucesso cliente: regista registration_completed uma única vez, com papel "cliente"', async () => {
    const recordRegistrationCompleted = vi.fn().mockResolvedValue(undefined)
    vi.doMock('@/lib/supabase-admin', () => mockSupabaseAdmin({
      createUser: async () => ({ data: { user: { id: 'user-4' } }, error: null }),
    }))
    vi.doMock('@/lib/email', () => emailMocks)
    vi.doMock('@/lib/analytics', () => ({ recordRegistrationCompleted, clientIpFrom: () => '1.2.3.4' }))

    const { POST } = await import('./route')
    await POST(fakeRequest({ password: '123456', role: 'client', name: 'Cliente', email: 'cliente@example.com' }))

    expect(recordRegistrationCompleted).toHaveBeenCalledTimes(1)
    expect(recordRegistrationCompleted).toHaveBeenCalledWith(expect.objectContaining({ role: 'cliente' }))
  })

  it('profissional já existente com o mesmo user_id (reenvio): não cria duplicado nem regista o evento outra vez', async () => {
    const recordRegistrationCompleted = vi.fn().mockResolvedValue(undefined)
    vi.doMock('@/lib/supabase-admin', () => mockSupabaseAdmin({
      createUser: async () => ({ data: { user: { id: 'user-5' } }, error: null }),
      existingProfessional: { id: 'prof-already-exists' },
    }))
    vi.doMock('@/lib/email', () => emailMocks)
    vi.doMock('@/lib/analytics', () => ({ recordRegistrationCompleted, clientIpFrom: () => '1.2.3.4' }))

    const { POST } = await import('./route')
    const res = await POST(fakeRequest({ password: '123456', role: 'professional', name: 'Profissional', email: 'reenvio@example.com', specialty: 'Pintura' }))
    const json = await res.json()

    expect(res.status).toBe(200)
    expect(json.ok).toBe(true)
    expect(recordRegistrationCompleted).not.toHaveBeenCalled()
    expect(emailMocks.emailBoasVindas).not.toHaveBeenCalled()
  })

  // P0 (2026-12-30) — cobre diretamente o bug diagnosticado (emails
  // disparados sem await, perdidos em silêncio): confirma que after() é
  // mesmo usado (chamada aqui mockada para correr de imediato) e que o
  // welcome fica registado em professional_email_log via logEmailStep.
  it('sucesso profissional: envia boas-vindas e notificação de admin através de after(), e regista o passo welcome', async () => {
    const insertCalls: Array<{ table: string; row: Record<string, unknown> }> = []
    vi.doMock('@/lib/supabase-admin', () => {
      const { supabaseAdmin: base } = mockSupabaseAdmin({
        createUser: async () => ({ data: { user: { id: 'user-6' } }, error: null }),
        newProfessionalId: 'prof-after-test',
      })
      return {
        supabaseAdmin: {
          ...base,
          from: (table: string) => {
            const original = base.from(table)
            return {
              ...original,
              insert: (row: Record<string, unknown>) => {
                insertCalls.push({ table, row })
                return original.insert()
              },
            }
          },
        },
      }
    })
    vi.doMock('@/lib/email', () => emailMocks)
    vi.doMock('@/lib/analytics', () => ({ recordRegistrationCompleted: vi.fn().mockResolvedValue(undefined), clientIpFrom: () => '1.2.3.4' }))

    const { POST } = await import('./route')
    const res = await POST(fakeRequest({ password: '123456', role: 'professional', name: 'Profissional Teste', email: 'after@example.com', specialty: 'Pintura' }))
    expect(res.status).toBe(200)

    // after() está mockado para correr de imediato (síncrono), mas o corpo
    // continua assíncrono (múltiplos await lá dentro) — dar espaço a esses
    // microtasks antes de verificar.
    await new Promise(resolve => setTimeout(resolve, 0))

    expect(emailMocks.emailBoasVindas).toHaveBeenCalledWith(expect.objectContaining({ name: 'Profissional Teste', email: 'after@example.com' }))
    expect(emailMocks.emailNovoRegisto).toHaveBeenCalledWith(expect.objectContaining({ tipo: 'profissional', name: 'Profissional Teste' }))

    const logRow = insertCalls.find(c => c.table === 'professional_email_log')
    expect(logRow?.row).toEqual(expect.objectContaining({ professional_id: 'prof-after-test', step: 'welcome', status: 'sent' }))
  })
})
