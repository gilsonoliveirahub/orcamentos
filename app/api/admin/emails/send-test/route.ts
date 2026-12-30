export const dynamic = 'force-dynamic'

import { NextRequest, NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase-admin'
import { getAuthenticatedAdmin } from '@/lib/admin-auth'
import { emailManual } from '@/lib/email'

// Mesmo endereço usado nas notificações de admin em lib/email.ts
// (emailNovoRegisto, emailNovaProfissao, emailNovoPagamento) — é a conta de
// profissional do próprio Gilson, criada para testes (ver professionals.plan
// = 'pro'), não uma conta de cliente real.
const ADMIN_EMAIL = 'gilsongomesoliveira1@hotmail.com'

// "Enviar teste para mim" (/admin/emails/enviar) — nunca aceita um
// destinatário vindo do browser, está sempre fixo no ADMIN_EMAIL acima.
// Regista-se na mesma tabela que um envio real (para ficar visível que foi
// testado), com o assunto prefixado "[TESTE]" para nunca se confundir com
// um envio real na lista/filtros de /admin/emails.
export async function POST(req: NextRequest) {
  const admin = await getAuthenticatedAdmin()
  if (!admin) return NextResponse.json({ error: 'Não autorizado' }, { status: 403 })

  const body = await req.json().catch(() => null)
  const subject = typeof body?.subject === 'string' ? body.subject.trim().replace(/[\r\n]+/g, ' ') : ''
  const bodyText = typeof body?.body === 'string' ? body.body.trim() : ''

  if (!subject) return NextResponse.json({ error: 'Assunto em falta' }, { status: 400 })
  if (!bodyText) return NextResponse.json({ error: 'Texto do email em falta' }, { status: 400 })

  const testSubject = `[TESTE] ${subject}`

  const { data: adminProf } = await supabaseAdmin
    .from('professionals')
    .select('id')
    .eq('email', ADMIN_EMAIL)
    .maybeSingle()

  try {
    const { id: resendId } = await emailManual({ email: ADMIN_EMAIL, subject: testSubject, bodyText })
    if (adminProf) {
      await supabaseAdmin.from('professional_email_log').insert({
        professional_id: adminProf.id, step: 'manual', status: 'sent', subject: testSubject, resend_id: resendId,
      })
    }
    return NextResponse.json({ ok: true })
  } catch (err) {
    const reason = err instanceof Error ? err.message : 'erro desconhecido'
    console.error(`[admin/emails/send-test] falha ao enviar teste: ${reason}`)
    return NextResponse.json({ error: reason }, { status: 500 })
  }
}
