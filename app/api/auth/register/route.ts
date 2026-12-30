import { NextRequest, NextResponse } from 'next/server'
import { after } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase-admin'
import { emailBoasVindas, emailNovaProfissao, emailNovoRegisto } from '@/lib/email'
import { SPECIALTY_LIST } from '@/lib/professions'
import { toFriendlyMessage } from '@/lib/friendly-error'
import { recordRegistrationCompleted, clientIpFrom } from '@/lib/analytics'
import { logEmailStep } from '@/lib/professional-onboarding-funnel'

export const dynamic = 'force-dynamic'

export async function POST(req: NextRequest) {
  try {
    const { user_id: existingUserId, password, role, name, email, phone, specialty, zone } = await req.json()

    // Se vier password, criamos o utilizador no servidor (sem email de confirmação do Supabase)
    let user_id = existingUserId
    if (password) {
      const { data: authData, error: authError } = await supabaseAdmin.auth.admin.createUser({
        email,
        password,
        email_confirm: true, // Conta ativa imediatamente, sem email do Supabase
      })
      if (authError) {
        console.error('[api/auth/register] falha ao criar utilizador:', authError.message)
        return NextResponse.json({ error: toFriendlyMessage(authError.message) }, { status: 400 })
      }
      user_id = authData.user.id
    }

    if (role === 'professional') {
      // Idempotência: um pedido repetido com o mesmo user_id (ex.: nova
      // tentativa depois de uma resposta perdida) nunca deve criar um
      // segundo perfil nem contar um segundo registo. `clients.user_id` já
      // tem unique constraint na base de dados; `professionals.user_id` não
      // tem, por isso a verificação fica aqui.
      const { data: existingProfessional } = await supabaseAdmin
        .from('professionals')
        .select('id')
        .eq('user_id', user_id)
        .maybeSingle()
      if (existingProfessional) {
        return NextResponse.json({ ok: true })
      }

      const baseSlug = name
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/\s+/g, '-')
        .replace(/[^a-z0-9-]/g, '')
      const slug = `${baseSlug}-${Math.random().toString(36).slice(2, 6)}`

      const trialEndsAt = new Date()
      trialEndsAt.setDate(trialEndsAt.getDate() + 7)

      const { data: newProfessional, error } = await supabaseAdmin.from('professionals').insert({
        user_id,
        name,
        email,
        phone: phone || null,
        specialty: specialty || 'Pintura',
        zone: zone || null,
        slug,
        plan: 'free',
        trial_ends_at: trialEndsAt.toISOString(),
        active: true,
      }).select('id').single()
      if (error || !newProfessional) {
        console.error('[api/auth/register] falha ao criar profissional:', error?.message)
        return NextResponse.json({ error: toFriendlyMessage(error?.message) }, { status: 400 })
      }
      const professionalId = newProfessional.id

      // P0 (2026-12-30): estas três chamadas corriam sem `await` e sem
      // `after()` — o Vercel pode (e, confirmado em produção, costuma)
      // congelar a função mal a resposta é enviada, matando o pedido HTTP a
      // meio sem nenhum erro visível (nem sequer o `.catch` chega a correr).
      // Foi isto que deixou os emails de boas-vindas e de notificação de
      // admin de Bruno Magalhães, Julien e Adams Eduardo (28/12/2026) e o
      // de boas-vindas do Ivo Inácio (29/12/2026) por enviar, sem nenhum
      // rasto. `after()` pede ao Next/Vercel para manter a função viva até
      // este trabalho terminar, mesmo depois da resposta já ter saído.
      after(async () => {
        try {
          await emailBoasVindas({ name, email, slug })
          await logEmailStep({ professionalId, step: 'welcome', status: 'sent' })
        } catch (err: any) {
          console.error(`[api/auth/register] email boas-vindas não enviado (prof ${professionalId}): ${err?.message}`)
          await logEmailStep({ professionalId, step: 'welcome', status: 'failed', reason: err?.message })
        }
        await emailNovoRegisto({ tipo: 'profissional', name, email, phone, specialty, slug }).catch((err: any) => {
          console.error(`[api/auth/register] notificação admin não enviada (prof ${professionalId}): ${err?.message}`)
        })
        await recordRegistrationCompleted({ ip: clientIpFrom(req.headers), userAgent: req.headers.get('user-agent') || '', role: 'profissional' }).catch(() => {})
      })

      if (!SPECIALTY_LIST.includes(specialty)) {
        // Gera perguntas via Claude e notifica admin
        const baseUrl = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000'
        fetch(`${baseUrl}/api/professions/generate`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ specialty }),
        }).catch(() => {})
        after(() => emailNovaProfissao({ profName: name, profEmail: email, specialty, slug }).catch((err: any) => {
          console.error(`[api/auth/register] notificação de nova profissão não enviada (prof ${professionalId}): ${err?.message}`)
        }))
      }
    } else {
      const { error } = await supabaseAdmin.from('clients').insert({
        user_id,
        name,
        email,
        phone: phone || null,
      })
      if (error) {
        console.error('[api/auth/register] falha ao criar cliente:', error.message)
        return NextResponse.json({ error: toFriendlyMessage(error.message) }, { status: 400 })
      }
      emailNovoRegisto({ tipo: 'cliente', name, email, phone }).catch(() => {})
      recordRegistrationCompleted({ ip: clientIpFrom(req.headers), userAgent: req.headers.get('user-agent') || '', role: 'cliente' }).catch(() => {})
    }

    return NextResponse.json({ ok: true })
  } catch (err: any) {
    console.error('[api/auth/register] erro inesperado:', err?.message ?? err)
    return NextResponse.json({ error: toFriendlyMessage(err?.message) }, { status: 500 })
  }
}
