import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const PROF_ID = 'prof-1'

type Row = Record<string, unknown>

// Mini "tabela" em memória com filtros eq()/in() encadeáveis — suficiente
// para os dois padrões de query usados em lib/professional-onboarding-funnel.ts
// (nunca update/delete, só select().eq()...limit() e insert()).
function makeQueryable(rows: Row[]) {
  function builder(eqFilters: Record<string, unknown> = {}, inFilter: { field: string; values: unknown[] } | null = null): any {
    return {
      eq: (field: string, value: unknown) => builder({ ...eqFilters, [field]: value }, inFilter),
      in: (field: string, values: unknown[]) => builder(eqFilters, { field, values }),
      limit: async (_n: number) => {
        let filtered = rows.filter(r => Object.entries(eqFilters).every(([k, v]) => r[k] === v))
        if (inFilter) filtered = filtered.filter(r => inFilter!.values.includes(r[inFilter!.field]))
        return { data: filtered }
      },
    }
  }
  return builder()
}

function mockSupabaseForFunnel({ emailLogRows = [], analyticsRows = [] }: { emailLogRows?: Row[]; analyticsRows?: Row[] }) {
  const inserted: Row[] = []
  vi.doMock('@/lib/supabase-admin', () => ({
    supabaseAdmin: {
      from: (table: string) => {
        if (table === 'professional_email_log') {
          return {
            select: () => makeQueryable(emailLogRows),
            insert: async (row: Row) => { inserted.push(row); return { error: null } },
          }
        }
        if (table === 'analytics_events') {
          return { select: () => makeQueryable(analyticsRows) }
        }
        throw new Error(`tabela inesperada no mock do funil: ${table}`)
      },
    },
  }))
  return { inserted }
}

function baseProf(overrides: Partial<{ plan: string; createdDaysAgo: number; trial_ends_at: string | null; prices_updated_at: string | null }> = {}) {
  const createdAt = new Date(Date.now() - (overrides.createdDaysAgo ?? 0) * 86_400_000).toISOString()
  return {
    id: PROF_ID,
    name: 'Profissional Teste',
    email: 'prof@example.com',
    slug: 'profissional-teste',
    plan: overrides.plan ?? 'free',
    created_at: createdAt,
    trial_ends_at: overrides.trial_ends_at ?? null,
    prices_updated_at: overrides.prices_updated_at ?? null,
  }
}

describe('professional-onboarding-funnel', () => {
  beforeEach(() => {
    vi.resetModules()
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })
  afterEach(() => {
    vi.restoreAllMocks()
    vi.doUnmock('@/lib/supabase-admin')
    vi.doUnmock('@/lib/email')
  })

  it('welcome nunca enviado: envia e regista "sent", mesmo sem nenhum passo de cadência devido ainda', async () => {
    const { inserted } = mockSupabaseForFunnel({})
    const emailBoasVindas = vi.fn().mockResolvedValue(undefined)
    vi.doMock('@/lib/email', () => ({ emailBoasVindas, emailFunilLembrete: vi.fn(), emailFunilTrialAcabar: vi.fn(), emailFunilUltimoDia: vi.fn() }))

    const { processProfessionalFunnel } = await import('./professional-onboarding-funnel')
    await processProfessionalFunnel(baseProf({ createdDaysAgo: 0 }))

    expect(emailBoasVindas).toHaveBeenCalledWith(expect.objectContaining({ email: 'prof@example.com', slug: 'profissional-teste' }))
    expect(inserted).toContainEqual(expect.objectContaining({ professional_id: PROF_ID, step: 'welcome', status: 'sent' }))
  })

  it('welcome já enviado (status sent): nunca reenvia', async () => {
    const { inserted } = mockSupabaseForFunnel({ emailLogRows: [{ professional_id: PROF_ID, step: 'welcome', status: 'sent' }] })
    const emailBoasVindas = vi.fn().mockResolvedValue(undefined)
    vi.doMock('@/lib/email', () => ({ emailBoasVindas, emailFunilLembrete: vi.fn(), emailFunilTrialAcabar: vi.fn(), emailFunilUltimoDia: vi.fn() }))

    const { processProfessionalFunnel } = await import('./professional-onboarding-funnel')
    await processProfessionalFunnel(baseProf({ createdDaysAgo: 0 }))

    expect(emailBoasVindas).not.toHaveBeenCalled()
    expect(inserted.find(r => r.step === 'welcome')).toBeUndefined()
  })

  it('plano já pago (starter): não avalia nenhum passo de cadência, só o welcome', async () => {
    const { inserted } = mockSupabaseForFunnel({ emailLogRows: [{ professional_id: PROF_ID, step: 'welcome', status: 'sent' }] })
    const emailFunilUltimoDia = vi.fn().mockResolvedValue(undefined)
    vi.doMock('@/lib/email', () => ({ emailBoasVindas: vi.fn(), emailFunilLembrete: vi.fn(), emailFunilTrialAcabar: vi.fn(), emailFunilUltimoDia }))

    const { processProfessionalFunnel } = await import('./professional-onboarding-funnel')
    await processProfessionalFunnel(baseProf({ plan: 'starter', createdDaysAgo: 10 }))

    expect(emailFunilUltimoDia).not.toHaveBeenCalled()
    expect(inserted.length).toBe(0)
  })

  it('dia 2 devido, nenhum dos dois passos concluído: envia o Email 1', async () => {
    const { inserted } = mockSupabaseForFunnel({
      emailLogRows: [{ professional_id: PROF_ID, step: 'welcome', status: 'sent' }],
      analyticsRows: [],
    })
    const emailFunilLembrete = vi.fn().mockResolvedValue(undefined)
    vi.doMock('@/lib/email', () => ({ emailBoasVindas: vi.fn(), emailFunilLembrete, emailFunilTrialAcabar: vi.fn(), emailFunilUltimoDia: vi.fn() }))

    const { processProfessionalFunnel } = await import('./professional-onboarding-funnel')
    await processProfessionalFunnel(baseProf({ createdDaysAgo: 2, prices_updated_at: null }))

    expect(emailFunilLembrete).toHaveBeenCalledWith(expect.objectContaining({ linkPartilhado: false, precosConfigurados: false }))
    expect(inserted).toContainEqual(expect.objectContaining({ professional_id: PROF_ID, step: 'day2', status: 'sent' }))
  })

  it('dia 2 devido mas os dois passos já concluídos: não envia, regista "skipped" com razão', async () => {
    const { inserted } = mockSupabaseForFunnel({
      emailLogRows: [{ professional_id: PROF_ID, step: 'welcome', status: 'sent' }],
      analyticsRows: [{ professional_id: PROF_ID, event_type: 'page_view' }],
    })
    const emailFunilLembrete = vi.fn().mockResolvedValue(undefined)
    vi.doMock('@/lib/email', () => ({ emailBoasVindas: vi.fn(), emailFunilLembrete, emailFunilTrialAcabar: vi.fn(), emailFunilUltimoDia: vi.fn() }))

    const { processProfessionalFunnel } = await import('./professional-onboarding-funnel')
    await processProfessionalFunnel(baseProf({ createdDaysAgo: 2, prices_updated_at: '2026-12-29T00:00:00Z' }))

    expect(emailFunilLembrete).not.toHaveBeenCalled()
    expect(inserted).toContainEqual(expect.objectContaining({ professional_id: PROF_ID, step: 'day2', status: 'skipped', reason: 'passos_concluidos' }))
  })

  it('dia 2 e dia 5 ambos devidos e por decidir (funil só ficou pronto tarde): salta o dia 2, só envia o dia 5', async () => {
    const { inserted } = mockSupabaseForFunnel({
      emailLogRows: [{ professional_id: PROF_ID, step: 'welcome', status: 'sent' }],
      analyticsRows: [],
    })
    const emailFunilLembrete = vi.fn().mockResolvedValue(undefined)
    const emailFunilTrialAcabar = vi.fn().mockResolvedValue(undefined)
    vi.doMock('@/lib/email', () => ({ emailBoasVindas: vi.fn(), emailFunilLembrete, emailFunilTrialAcabar, emailFunilUltimoDia: vi.fn() }))

    const { processProfessionalFunnel } = await import('./professional-onboarding-funnel')
    await processProfessionalFunnel(baseProf({ createdDaysAgo: 5, trial_ends_at: '2027-01-04T00:00:00Z' }))

    expect(emailFunilLembrete).not.toHaveBeenCalled()
    expect(emailFunilTrialAcabar).toHaveBeenCalledWith(expect.objectContaining({ dataFimTrial: expect.any(String) }))
    expect(inserted).toContainEqual(expect.objectContaining({ step: 'day2', status: 'skipped', reason: 'ultrapassado_por_passo_posterior' }))
    expect(inserted).toContainEqual(expect.objectContaining({ step: 'day5', status: 'sent' }))
  })

  it('dia 7 devido: envia o Email 3 ("último dia")', async () => {
    const { inserted } = mockSupabaseForFunnel({
      emailLogRows: [
        { professional_id: PROF_ID, step: 'welcome', status: 'sent' },
        { professional_id: PROF_ID, step: 'day2', status: 'skipped' },
        { professional_id: PROF_ID, step: 'day5', status: 'sent' },
      ],
    })
    const emailFunilUltimoDia = vi.fn().mockResolvedValue(undefined)
    vi.doMock('@/lib/email', () => ({ emailBoasVindas: vi.fn(), emailFunilLembrete: vi.fn(), emailFunilTrialAcabar: vi.fn(), emailFunilUltimoDia }))

    const { processProfessionalFunnel } = await import('./professional-onboarding-funnel')
    // trial_ends_at perto de agora (como é o caso normal: created_at + 7
    // dias ≈ trial_ends_at) — sem isto, a salvaguarda contra datas há muito
    // ultrapassadas (ver teste "fora da janela do trial" abaixo) bloquearia
    // este envio também.
    await processProfessionalFunnel(baseProf({ createdDaysAgo: 7, trial_ends_at: new Date().toISOString() }))

    expect(emailFunilUltimoDia).toHaveBeenCalledTimes(1)
    expect(inserted).toContainEqual(expect.objectContaining({ step: 'day7', status: 'sent' }))
  })

  it('fora da janela do funil (>10 dias desde o registo): não faz nada, nem sequer o welcome — incidente 2026-12-30', async () => {
    const { inserted } = mockSupabaseForFunnel({})
    const emailBoasVindas = vi.fn().mockResolvedValue(undefined)
    const emailFunilUltimoDia = vi.fn().mockResolvedValue(undefined)
    vi.doMock('@/lib/email', () => ({ emailBoasVindas, emailFunilLembrete: vi.fn(), emailFunilTrialAcabar: vi.fn(), emailFunilUltimoDia }))

    const { processProfessionalFunnel } = await import('./professional-onboarding-funnel')
    // Profissional registado há 200 dias, nunca recebeu nada (exatamente o
    // cenário dos 5 profissionais afetados no incidente real).
    await processProfessionalFunnel(baseProf({ createdDaysAgo: 200, trial_ends_at: '2026-06-01T00:00:00Z' }))

    expect(emailBoasVindas).not.toHaveBeenCalled()
    expect(emailFunilUltimoDia).not.toHaveBeenCalled()
    expect(inserted.length).toBe(0)
  })

  it('dia 5 devido mas o trial já terminou (trial_ends_at no passado): não envia "termina a X", regista skip', async () => {
    const { inserted } = mockSupabaseForFunnel({
      emailLogRows: [
        { professional_id: PROF_ID, step: 'welcome', status: 'sent' },
        { professional_id: PROF_ID, step: 'day2', status: 'sent' },
      ],
    })
    const emailFunilTrialAcabar = vi.fn().mockResolvedValue(undefined)
    vi.doMock('@/lib/email', () => ({ emailBoasVindas: vi.fn(), emailFunilLembrete: vi.fn(), emailFunilTrialAcabar, emailFunilUltimoDia: vi.fn() }))

    const { processProfessionalFunnel } = await import('./professional-onboarding-funnel')
    // Dentro da janela (5 dias) mas com um trial encurtado manualmente que
    // já terminou — nunca deve dizer que o trial "termina a X" no futuro.
    await processProfessionalFunnel(baseProf({ createdDaysAgo: 5, trial_ends_at: new Date(Date.now() - 86_400_000).toISOString() }))

    expect(emailFunilTrialAcabar).not.toHaveBeenCalled()
    expect(inserted).toContainEqual(expect.objectContaining({ step: 'day5', status: 'skipped', reason: 'trial_ja_terminado' }))
  })

  it('dia 7 devido mas o trial terminou há muito (fora da margem): não envia "hoje é o último dia", regista skip', async () => {
    const { inserted } = mockSupabaseForFunnel({
      emailLogRows: [
        { professional_id: PROF_ID, step: 'welcome', status: 'sent' },
        { professional_id: PROF_ID, step: 'day2', status: 'sent' },
        { professional_id: PROF_ID, step: 'day5', status: 'sent' },
      ],
    })
    const emailFunilUltimoDia = vi.fn().mockResolvedValue(undefined)
    vi.doMock('@/lib/email', () => ({ emailBoasVindas: vi.fn(), emailFunilLembrete: vi.fn(), emailFunilTrialAcabar: vi.fn(), emailFunilUltimoDia }))

    const { processProfessionalFunnel } = await import('./professional-onboarding-funnel')
    // Ainda dentro da janela de 10 dias (day=9), mas o trial foi encurtado
    // e já terminou há mais de 2 dias (margem) — mesmo assim sem disparar
    // uma afirmação de data falsa.
    await processProfessionalFunnel(baseProf({ createdDaysAgo: 9, trial_ends_at: new Date(Date.now() - 5 * 86_400_000).toISOString() }))

    expect(emailFunilUltimoDia).not.toHaveBeenCalled()
    expect(inserted).toContainEqual(expect.objectContaining({ step: 'day7', status: 'skipped', reason: 'fora_da_janela_trial' }))
  })

  it('dia 7 já decidido (sent): não reavalia nem reenvia no dia seguinte', async () => {
    const { inserted } = mockSupabaseForFunnel({
      emailLogRows: [
        { professional_id: PROF_ID, step: 'welcome', status: 'sent' },
        { professional_id: PROF_ID, step: 'day2', status: 'sent' },
        { professional_id: PROF_ID, step: 'day5', status: 'sent' },
        { professional_id: PROF_ID, step: 'day7', status: 'sent' },
      ],
    })
    const emailFunilUltimoDia = vi.fn().mockResolvedValue(undefined)
    vi.doMock('@/lib/email', () => ({ emailBoasVindas: vi.fn(), emailFunilLembrete: vi.fn(), emailFunilTrialAcabar: vi.fn(), emailFunilUltimoDia }))

    const { processProfessionalFunnel } = await import('./professional-onboarding-funnel')
    await processProfessionalFunnel(baseProf({ createdDaysAgo: 8 }))

    expect(emailFunilUltimoDia).not.toHaveBeenCalled()
    expect(inserted.length).toBe(0)
  })

  it('falha ao enviar o dia 5: regista "failed" com a razão, nunca esconde o erro', async () => {
    const { inserted } = mockSupabaseForFunnel({
      emailLogRows: [
        { professional_id: PROF_ID, step: 'welcome', status: 'sent' },
        { professional_id: PROF_ID, step: 'day2', status: 'sent' },
      ],
    })
    const emailFunilTrialAcabar = vi.fn().mockRejectedValue(new Error('Resend error 500'))
    vi.doMock('@/lib/email', () => ({ emailBoasVindas: vi.fn(), emailFunilLembrete: vi.fn(), emailFunilTrialAcabar, emailFunilUltimoDia: vi.fn() }))

    const { processProfessionalFunnel } = await import('./professional-onboarding-funnel')
    await processProfessionalFunnel(baseProf({ createdDaysAgo: 5, trial_ends_at: new Date(Date.now() + 2 * 86_400_000).toISOString() }))

    expect(inserted).toContainEqual(expect.objectContaining({ step: 'day5', status: 'failed', reason: 'Resend error 500' }))
  })
})
