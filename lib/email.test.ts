import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

// lib/email.ts agora importa @/lib/supabase-admin no topo (para as funções
// promocionais verificarem consentimento). Sem isto, o import estático
// falharia com "supabaseUrl is required" em ambiente de teste. Os testes de
// emailPromocionalCliente/Profissional substituem este mock com vi.doMock.
vi.mock('@/lib/supabase-admin', () => ({ supabaseAdmin: { from: vi.fn() } }))

const ORIGINAL_ENV = { ...process.env }

describe('email sending (lib/email.ts)', () => {
  beforeEach(() => {
    vi.resetModules()
  })

  afterEach(() => {
    process.env = { ...ORIGINAL_ENV }
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('sends via the verified punycode domain, with reply-to, never the unverified literal-ç domain', async () => {
    process.env.RESEND_API_KEY = 'test_key'
    const fetchSpy = vi.fn().mockResolvedValue({ ok: true, json: async () => ({}) })
    vi.stubGlobal('fetch', fetchSpy)

    const { emailBoasVindas } = await import('./email')
    await emailBoasVindas({ name: 'Teste', email: 'teste@example.com', slug: 'teste' })

    expect(fetchSpy).toHaveBeenCalledTimes(1)
    const [url, options] = fetchSpy.mock.calls[0]
    expect(url).toBe('https://api.resend.com/emails')
    expect(options.headers.Authorization).toBe('Bearer test_key')

    const body = JSON.parse(options.body)
    // Regressão do bug de 2026-04-27: "façoporti.com" não está verificado no
    // Resend, só o domínio punycode — isto trava se alguém trocar outra vez.
    expect(body.from).toBe('FaçoPorTi <contacto@xn--faoporti-t0a.com>')
    expect(body.from).not.toContain('façoporti.com')
    // Confirmado com teste real em 2026-07-16: a caixa contacto@ no Hostinger
    // aceita mail endereçado à forma punycode.
    expect(body.reply_to).toBe('contacto@xn--faoporti-t0a.com')
    expect(body.reply_to).not.toContain('façoporti.com')
    expect(body.to).toEqual(['teste@example.com'])
  })

  it('throws when RESEND_API_KEY is not configured, instead of failing silently', async () => {
    delete process.env.RESEND_API_KEY
    const fetchSpy = vi.fn()
    vi.stubGlobal('fetch', fetchSpy)

    const { emailBoasVindas } = await import('./email')

    await expect(
      emailBoasVindas({ name: 'Teste', email: 'teste@example.com', slug: 'teste' })
    ).rejects.toThrow('RESEND_API_KEY não configurado')
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('throws with the Resend error details when the API rejects the request', async () => {
    process.env.RESEND_API_KEY = 'test_key'
    const fetchSpy = vi.fn().mockResolvedValue({
      ok: false, status: 422, json: async () => ({ message: 'domain not verified' }),
    })
    vi.stubGlobal('fetch', fetchSpy)

    const { emailBoasVindas } = await import('./email')

    await expect(
      emailBoasVindas({ name: 'Teste', email: 'teste@example.com', slug: 'teste' })
    ).rejects.toThrow(/Resend error 422/)
  })

  it('follow-up email throws instead of failing silently, and never blocks other leads by itself', async () => {
    process.env.RESEND_API_KEY = 'test_key'
    const fetchSpy = vi.fn().mockResolvedValue({
      ok: false, status: 429, json: async () => ({ message: 'rate limited' }),
    })
    vi.stubGlobal('fetch', fetchSpy)

    const { emailFollowup } = await import('./email')

    await expect(
      emailFollowup({
        profName: 'Prof', profEmail: 'prof@example.com', leadId: 'lead-1',
        leadName: 'Cliente', leadPhone: '351911111111', leadStatus: 'novo',
        servico: 'Pintura', days: 2,
      })
    ).rejects.toThrow(/Resend error 429/)
  })

  describe('emailUpgradeNudge — trial (D+1/D+3/D+7) nunca pode dizer que o profissional está sem plano/acesso', () => {
    it('D+1: menciona trial ativo e dias restantes, nunca "bloqueado" nem "sem plano ativo"', async () => {
      process.env.RESEND_API_KEY = 'test_key'
      const fetchSpy = vi.fn().mockResolvedValue({ ok: true, json: async () => ({}) })
      vi.stubGlobal('fetch', fetchSpy)

      const { emailUpgradeNudge } = await import('./email')
      await emailUpgradeNudge({ name: 'Ana', email: 'ana@example.com', totalLeads: 2, dia: 1 })

      const body = JSON.parse(fetchSpy.mock.calls[0][1].body)
      expect(body.subject).not.toMatch(/bloqueado/i)
      expect(body.html).not.toMatch(/bloqueado/i)
      expect(body.html).not.toMatch(/sem (um )?plano ativo/i)
      expect(body.html).toContain('trial')
      expect(body.html).toContain('Starter')
      expect(body.html).toContain('6 dias')
    })

    it('D+3: continua a tratar o trial como ativo, com menos dias restantes', async () => {
      process.env.RESEND_API_KEY = 'test_key'
      const fetchSpy = vi.fn().mockResolvedValue({ ok: true, json: async () => ({}) })
      vi.stubGlobal('fetch', fetchSpy)

      const { emailUpgradeNudge } = await import('./email')
      await emailUpgradeNudge({ name: 'Ana', email: 'ana@example.com', totalLeads: 3, dia: 3 })

      const body = JSON.parse(fetchSpy.mock.calls[0][1].body)
      expect(body.subject).toContain('4 dias')
      expect(body.html).not.toMatch(/bloqueado/i)
      expect(body.html).toContain('4 dias')
    })

    it('D+7: incentiva escolher Starter/Pro para não interromper o acesso, sem afirmar que já perdeu o acesso', async () => {
      process.env.RESEND_API_KEY = 'test_key'
      const fetchSpy = vi.fn().mockResolvedValue({ ok: true, json: async () => ({}) })
      vi.stubGlobal('fetch', fetchSpy)

      const { emailUpgradeNudge } = await import('./email')
      await emailUpgradeNudge({ name: 'Ana', email: 'ana@example.com', totalLeads: 5, dia: 7 })

      const body = JSON.parse(fetchSpy.mock.calls[0][1].body)
      expect(body.subject).toContain('a terminar')
      expect(body.html).not.toMatch(/bloqueado/i)
      expect(body.html).not.toMatch(/j[áa] perdeste/i)
      expect(body.html).toContain('Starter ou Pro')
    })
  })

  it('follow-up email uses the verified domain and reaches the professional, not the admin', async () => {
    process.env.RESEND_API_KEY = 'test_key'
    const fetchSpy = vi.fn().mockResolvedValue({ ok: true, json: async () => ({}) })
    vi.stubGlobal('fetch', fetchSpy)

    const { emailFollowup } = await import('./email')
    await emailFollowup({
      profName: 'Prof', profEmail: 'prof@example.com', leadId: 'lead-1',
      leadName: 'Cliente', leadPhone: '351911111111', leadStatus: 'novo',
      servico: 'Pintura', days: 5,
    })

    const body = JSON.parse(fetchSpy.mock.calls[0][1].body)
    expect(body.from).toContain('xn--faoporti-t0a.com')
    expect(body.to).toEqual(['prof@example.com'])
    expect(body.subject).toContain('Lead fria há 5 dias')
  })

  it('blocked-lead email never includes name/phone/notes — only specialty, zone and a CTA link', async () => {
    process.env.RESEND_API_KEY = 'test_key'
    const fetchSpy = vi.fn().mockResolvedValue({ ok: true, json: async () => ({}) })
    vi.stubGlobal('fetch', fetchSpy)

    const { emailNovoLeadBloqueado } = await import('./email')
    await emailNovoLeadBloqueado({
      profName: 'Prof Free', profEmail: 'proffree@example.com', profSpecialty: 'Pintura',
      zoneApprox: 'Porto', isFreePlan: true,
    })

    const body = JSON.parse(fetchSpy.mock.calls[0][1].body)
    expect(body.to).toEqual(['proffree@example.com'])
    expect(body.html).toContain('Pintura')
    expect(body.html).toContain('Porto')
    expect(body.html).toContain('/upgrade')
    // Nunca deve ter forma de incluir nome/telefone/email do cliente —
    // a própria função não recebe esses parâmetros, mas confirma-se aqui
    // que nada nesse género aparece no HTML gerado.
    expect(body.html).not.toMatch(/telefone|phone/i)
  })

  it('never sends the admin-only emails to anyone other than the admin address', async () => {
    process.env.RESEND_API_KEY = 'test_key'
    const fetchSpy = vi.fn().mockResolvedValue({ ok: true, json: async () => ({}) })
    vi.stubGlobal('fetch', fetchSpy)

    const { emailNovaProfissao } = await import('./email')
    await emailNovaProfissao({
      profName: 'Fulano', profEmail: 'fulano@example.com', specialty: 'Canalizador', slug: 'fulano',
    })

    const body = JSON.parse(fetchSpy.mock.calls[0][1].body)
    expect(body.to).toEqual(['gilsongomesoliveira1@hotmail.com'])
  })

  it('transactional emails never include an unsubscribe link — only promotional emails do', async () => {
    process.env.RESEND_API_KEY = 'test_key'
    const fetchSpy = vi.fn().mockResolvedValue({ ok: true, json: async () => ({}) })
    vi.stubGlobal('fetch', fetchSpy)

    const { emailBoasVindas } = await import('./email')
    await emailBoasVindas({ name: 'Teste', email: 'teste@example.com', slug: 'teste' })

    const body = JSON.parse(fetchSpy.mock.calls[0][1].body)
    expect(body.html).not.toContain('Cancelar emails promocionais')
    expect(body.html).not.toContain('/cancelar-emails')
    expect(body.html).not.toContain('/opt-out')
  })

  describe('emailPromocionalCliente (marketing — clientes)', () => {
    afterEach(() => vi.doUnmock('@/lib/supabase-admin'))

    it('never sends when the email has no recorded opt-in', async () => {
      process.env.RESEND_API_KEY = 'test_key'
      process.env.EMAIL_OPTOUT_SECRET = 'segredo-teste'
      const fetchSpy = vi.fn()
      vi.stubGlobal('fetch', fetchSpy)
      vi.doMock('@/lib/supabase-admin', () => ({
        supabaseAdmin: { from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { opted_in: false } }) }) }) }) },
      }))
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})

      const { emailPromocionalCliente } = await import('./email')
      await emailPromocionalCliente({ email: 'cliente@example.com', subject: 'Promo', contentHtml: '<p>oi</p>' })

      expect(fetchSpy).not.toHaveBeenCalled()
      expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('bloqueado'))
    })

    it('never sends when the email has no consent record at all (no row found)', async () => {
      process.env.RESEND_API_KEY = 'test_key'
      process.env.EMAIL_OPTOUT_SECRET = 'segredo-teste'
      const fetchSpy = vi.fn()
      vi.stubGlobal('fetch', fetchSpy)
      vi.doMock('@/lib/supabase-admin', () => ({
        supabaseAdmin: { from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null }) }) }) }) },
      }))

      const { emailPromocionalCliente } = await import('./email')
      await emailPromocionalCliente({ email: 'desconhecido@example.com', subject: 'Promo', contentHtml: '<p>oi</p>' })

      expect(fetchSpy).not.toHaveBeenCalled()
    })

    it('sends with an unsubscribe link when opted in, checking the normalized email', async () => {
      process.env.RESEND_API_KEY = 'test_key'
      process.env.EMAIL_OPTOUT_SECRET = 'segredo-teste'
      const fetchSpy = vi.fn().mockResolvedValue({ ok: true, json: async () => ({}) })
      vi.stubGlobal('fetch', fetchSpy)
      const eqSpy = vi.fn((_col: string, value: string) => ({ maybeSingle: async () => ({ data: value === 'cliente@example.com' ? { opted_in: true } : null }) }))
      vi.doMock('@/lib/supabase-admin', () => ({
        supabaseAdmin: { from: () => ({ select: () => ({ eq: eqSpy }) }) },
      }))

      const { emailPromocionalCliente } = await import('./email')
      await emailPromocionalCliente({ email: 'Cliente@Example.com', subject: 'Promo', contentHtml: '<p>oi</p>' })

      expect(fetchSpy).toHaveBeenCalledTimes(1)
      const body = JSON.parse(fetchSpy.mock.calls[0][1].body)
      expect(body.to).toEqual(['cliente@example.com'])
      expect(body.html).toContain('/cancelar-emails')
      expect(body.html).toContain('email=cliente%40example.com')
      expect(body.html).toContain('Cancelar emails promocionais')
    })

    it('throws instead of sending silently when EMAIL_OPTOUT_SECRET is missing', async () => {
      process.env.RESEND_API_KEY = 'test_key'
      delete process.env.EMAIL_OPTOUT_SECRET
      const fetchSpy = vi.fn()
      vi.stubGlobal('fetch', fetchSpy)
      vi.doMock('@/lib/supabase-admin', () => ({
        supabaseAdmin: { from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { opted_in: true } }) }) }) }) },
      }))

      const { emailPromocionalCliente } = await import('./email')
      await expect(
        emailPromocionalCliente({ email: 'cliente@example.com', subject: 'Promo', contentHtml: '<p>oi</p>' })
      ).rejects.toThrow('EMAIL_OPTOUT_SECRET não configurado')
      expect(fetchSpy).not.toHaveBeenCalled()
    })
  })

  describe('emailPromocionalProfissional (marketing — profissionais)', () => {
    afterEach(() => vi.doUnmock('@/lib/supabase-admin'))

    it('never sends when the professional has not opted in', async () => {
      process.env.RESEND_API_KEY = 'test_key'
      process.env.EMAIL_OPTOUT_SECRET = 'segredo-teste'
      const fetchSpy = vi.fn()
      vi.stubGlobal('fetch', fetchSpy)
      vi.doMock('@/lib/supabase-admin', () => ({
        supabaseAdmin: { from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { marketing_opt_in: false } }) }) }) }) },
      }))
      const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})

      const { emailPromocionalProfissional } = await import('./email')
      await emailPromocionalProfissional({ profId: 'prof-1', profEmail: 'prof@example.com', subject: 'Promo', contentHtml: '<p>oi</p>' })

      expect(fetchSpy).not.toHaveBeenCalled()
      expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('bloqueado'))
    })

    it('sends with an unsubscribe link (professional namespace, not the client one) when opted in', async () => {
      process.env.RESEND_API_KEY = 'test_key'
      process.env.EMAIL_OPTOUT_SECRET = 'segredo-teste'
      const fetchSpy = vi.fn().mockResolvedValue({ ok: true, json: async () => ({}) })
      vi.stubGlobal('fetch', fetchSpy)
      vi.doMock('@/lib/supabase-admin', () => ({
        supabaseAdmin: { from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { marketing_opt_in: true } }) }) }) }) },
      }))

      const { emailPromocionalProfissional } = await import('./email')
      await emailPromocionalProfissional({ profId: 'prof-1', profEmail: 'prof@example.com', subject: 'Promo', contentHtml: '<p>oi</p>' })

      const body = JSON.parse(fetchSpy.mock.calls[0][1].body)
      expect(body.to).toEqual(['prof@example.com'])
      expect(body.html).toContain('/opt-out?id=prof-1')
      expect(body.html).not.toContain('/cancelar-emails')
    })
  })

  describe('emailPedidoDepoimento — link de avaliação com token (nunca só o lead_id)', () => {
    // Os blocos anteriores (emailPromocionalCliente/Profissional) fazem
    // vi.doMock('@/lib/supabase-admin', ...) seguido de vi.doUnmock no seu
    // próprio afterEach — isso deixa de repor o vi.mock estático do topo
    // do ficheiro para os testes seguintes. emailPedidoDepoimento não
    // precisa de verificar consentimento (não é email promocional), mas o
    // import de lib/email.ts continua a exigir supabaseAdmin construído.
    beforeEach(() => {
      vi.doMock('@/lib/supabase-admin', () => ({ supabaseAdmin: { from: vi.fn() } }))
    })

    it('inclui um token válido no link, verificável por verifyReviewToken', async () => {
      process.env.RESEND_API_KEY = 'test_key'
      process.env.REVIEW_TOKEN_SECRET = 'segredo-review-teste'
      const fetchSpy = vi.fn().mockResolvedValue({ ok: true, json: async () => ({}) })
      vi.stubGlobal('fetch', fetchSpy)

      const { emailPedidoDepoimento } = await import('./email')
      const { verifyReviewToken } = await import('./review-token')
      await emailPedidoDepoimento({ tipo: 'cliente', name: 'Cliente', email: 'cliente@example.com', outroNome: 'Prof', lead_id: 'lead-1' })

      const body = JSON.parse(fetchSpy.mock.calls[0][1].body)
      const match = body.html.match(/\/avaliar\/lead-1\?token=([0-9a-f]{64})/)
      expect(match).not.toBeNull()
      expect(verifyReviewToken('lead-1', match![1], 'segredo-review-teste')).toBe(true)
    })

    it('sem REVIEW_TOKEN_SECRET configurado: nunca envia o link sem token (cai para o mailto), e regista o erro', async () => {
      process.env.RESEND_API_KEY = 'test_key'
      delete process.env.REVIEW_TOKEN_SECRET
      const fetchSpy = vi.fn().mockResolvedValue({ ok: true, json: async () => ({}) })
      vi.stubGlobal('fetch', fetchSpy)
      const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})

      const { emailPedidoDepoimento } = await import('./email')
      await emailPedidoDepoimento({ tipo: 'cliente', name: 'Cliente', email: 'cliente@example.com', outroNome: 'Prof', lead_id: 'lead-1' })

      const body = JSON.parse(fetchSpy.mock.calls[0][1].body)
      expect(body.html).not.toContain('/avaliar/lead-1')
      expect(body.html).toContain('mailto:')
      expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('REVIEW_TOKEN_SECRET'))
    })

    it('para o profissional (tipo: profissional), nunca inclui link de avaliação, com ou sem segredo', async () => {
      process.env.RESEND_API_KEY = 'test_key'
      process.env.REVIEW_TOKEN_SECRET = 'segredo-review-teste'
      const fetchSpy = vi.fn().mockResolvedValue({ ok: true, json: async () => ({}) })
      vi.stubGlobal('fetch', fetchSpy)

      const { emailPedidoDepoimento } = await import('./email')
      await emailPedidoDepoimento({ tipo: 'profissional', name: 'Prof', email: 'prof@example.com', outroNome: 'Cliente', lead_id: 'lead-1' })

      const body = JSON.parse(fetchSpy.mock.calls[0][1].body)
      expect(body.html).not.toContain('/avaliar/')
    })
  })

  describe('emailConviteAvaliacao — convite direto por email (trabalho fora do FaçoPorTi)', () => {
    beforeEach(() => {
      vi.doMock('@/lib/supabase-admin', () => ({ supabaseAdmin: { from: vi.fn() } }))
    })

    it('inclui um token de convite válido no link, verificável por verifyInviteToken', async () => {
      process.env.RESEND_API_KEY = 'test_key'
      process.env.REVIEW_TOKEN_SECRET = 'segredo-review-teste'
      const fetchSpy = vi.fn().mockResolvedValue({ ok: true, json: async () => ({}) })
      vi.stubGlobal('fetch', fetchSpy)

      const { emailConviteAvaliacao } = await import('./email')
      const { verifyInviteToken } = await import('./review-token')
      await emailConviteAvaliacao({ profName: 'Ana Pintora', clientName: 'Gilson', clientEmail: 'gilson@example.com', inviteId: 'invite-1' })

      const body = JSON.parse(fetchSpy.mock.calls[0][1].body)
      expect(body.to).toEqual(['gilson@example.com'])
      const match = body.html.match(/\/avaliar-convite\/invite-1\?token=([0-9a-f]{64})/)
      expect(match).not.toBeNull()
      expect(verifyInviteToken('invite-1', match![1], 'segredo-review-teste')).toBe(true)
    })

    it('o token de convite nunca verifica como token de lead (espaços de token separados)', async () => {
      process.env.RESEND_API_KEY = 'test_key'
      process.env.REVIEW_TOKEN_SECRET = 'segredo-review-teste'
      const fetchSpy = vi.fn().mockResolvedValue({ ok: true, json: async () => ({}) })
      vi.stubGlobal('fetch', fetchSpy)

      const { emailConviteAvaliacao } = await import('./email')
      const { verifyReviewToken } = await import('./review-token')
      await emailConviteAvaliacao({ profName: 'Ana Pintora', clientName: 'Gilson', clientEmail: 'gilson@example.com', inviteId: 'invite-1' })

      const body = JSON.parse(fetchSpy.mock.calls[0][1].body)
      const match = body.html.match(/token=([0-9a-f]{64})/)
      expect(verifyReviewToken('invite-1', match![1], 'segredo-review-teste')).toBe(false)
    })

    it('sem REVIEW_TOKEN_SECRET configurado: nunca envia (não faz sentido um convite sem link válido)', async () => {
      process.env.RESEND_API_KEY = 'test_key'
      delete process.env.REVIEW_TOKEN_SECRET
      const fetchSpy = vi.fn().mockResolvedValue({ ok: true, json: async () => ({}) })
      vi.stubGlobal('fetch', fetchSpy)

      const { emailConviteAvaliacao } = await import('./email')
      await expect(emailConviteAvaliacao({ profName: 'Ana Pintora', clientName: 'Gilson', clientEmail: 'gilson@example.com', inviteId: 'invite-1' }))
        .rejects.toThrow('REVIEW_TOKEN_SECRET')
      expect(fetchSpy).not.toHaveBeenCalled()
    })
  })

  describe('emailManual / renderManualEmailHtml (envio avulso do admin)', () => {
    it('escapa HTML do texto do admin — nunca deixa partir o layout nem injetar markup', async () => {
      // renderManualEmailHtml é puro/síncrono (sem efeitos) — não precisa de
      // RESEND_API_KEY nem de mock de fetch, só a mesma forma de import.
      const { renderManualEmailHtml } = await import('./email')
      const html = renderManualEmailHtml('Olá <b>Ana</b> & "amigos"')
      expect(html).toContain('&lt;b&gt;Ana&lt;/b&gt;')
      expect(html).toContain('&amp;')
      expect(html).toContain('&quot;amigos&quot;')
      expect(html).not.toContain('<b>Ana</b>')
    })

    it('duas linhas em branco viram parágrafos separados; uma quebra simples vira <br/>', async () => {
      const { renderManualEmailHtml } = await import('./email')
      const html = renderManualEmailHtml('Primeira linha\nainda no mesmo parágrafo\n\nSegundo parágrafo')
      expect(html).toContain('Primeira linha<br/>ainda no mesmo parágrafo')
      // 2 parágrafos do corpo + 1 do rodapé fixo (wrap() em lib/email.ts,
      // igual em todos os emails da plataforma).
      expect((html.match(/<p /g) || []).length).toBe(3)
    })

    it('emailManual envia com o assunto dado, para o email dado, pelo domínio verificado', async () => {
      process.env.RESEND_API_KEY = 'test_key'
      const fetchSpy = vi.fn().mockResolvedValue({ ok: true, json: async () => ({}) })
      vi.stubGlobal('fetch', fetchSpy)

      const { emailManual } = await import('./email')
      await emailManual({ email: 'prof@example.com', subject: 'Aviso importante', bodyText: 'Texto do email.' })

      const body = JSON.parse(fetchSpy.mock.calls[0][1].body)
      expect(body.to).toEqual(['prof@example.com'])
      expect(body.subject).toBe('Aviso importante')
      expect(body.from).toBe('FaçoPorTi <contacto@xn--faoporti-t0a.com>')
      expect(body.html).toContain('Texto do email.')
    })
  })
})
