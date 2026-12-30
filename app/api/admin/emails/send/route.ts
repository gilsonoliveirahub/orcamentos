export const dynamic = 'force-dynamic'

import { NextRequest, NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase-admin'
import { getAuthenticatedAdmin } from '@/lib/admin-auth'
import { emailManual } from '@/lib/email'

const MAX_RECIPIENTS = 500

// Envio avulso real (/admin/emails/enviar) — só chamado depois de
// pré-visualização + confirmação explícita no browser (nunca no primeiro
// clique). Resolve destinatários pelo ID contra a base de dados (nunca
// confia em nome/email vindos do browser) e regista CADA envio em
// professional_email_log (step='manual', com o assunto), sucesso ou falha —
// nunca falha em silêncio.
export async function POST(req: NextRequest) {
  const admin = await getAuthenticatedAdmin()
  if (!admin) return NextResponse.json({ error: 'Não autorizado' }, { status: 403 })

  const body = await req.json().catch(() => null)
  const subject = typeof body?.subject === 'string' ? body.subject.trim().replace(/[\r\n]+/g, ' ') : ''
  const bodyText = typeof body?.body === 'string' ? body.body.trim() : ''
  const professionalIds = Array.isArray(body?.professionalIds) ? body.professionalIds.filter((id: unknown) => typeof id === 'string') : []

  if (!subject) return NextResponse.json({ error: 'Assunto em falta' }, { status: 400 })
  if (!bodyText) return NextResponse.json({ error: 'Texto do email em falta' }, { status: 400 })
  if (professionalIds.length === 0) return NextResponse.json({ error: 'Nenhum destinatário selecionado' }, { status: 400 })
  if (professionalIds.length > MAX_RECIPIENTS) return NextResponse.json({ error: `Demasiados destinatários (máximo ${MAX_RECIPIENTS})` }, { status: 400 })

  const { data: recipients, error } = await supabaseAdmin
    .from('professionals')
    .select('id, name, email')
    .in('id', professionalIds)

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  const results: Array<{ professionalId: string; name: string; status: 'sent' | 'failed'; reason?: string }> = []

  for (const prof of recipients || []) {
    if (!prof.email) {
      await supabaseAdmin.from('professional_email_log').insert({
        professional_id: prof.id, step: 'manual', status: 'failed', subject, reason: 'sem email registado',
      })
      results.push({ professionalId: prof.id, name: prof.name, status: 'failed', reason: 'sem email registado' })
      continue
    }
    try {
      const { id: resendId } = await emailManual({ email: prof.email, subject, bodyText })
      await supabaseAdmin.from('professional_email_log').insert({
        professional_id: prof.id, step: 'manual', status: 'sent', subject, resend_id: resendId,
      })
      results.push({ professionalId: prof.id, name: prof.name, status: 'sent' })
    } catch (err) {
      const reason = err instanceof Error ? err.message : 'erro desconhecido'
      console.error(`[admin/emails/send] falha ao enviar email avulso (prof ${prof.id}): ${reason}`)
      await supabaseAdmin.from('professional_email_log').insert({
        professional_id: prof.id, step: 'manual', status: 'failed', subject, reason,
      })
      results.push({ professionalId: prof.id, name: prof.name, status: 'failed', reason })
    }
  }

  return NextResponse.json({
    sent: results.filter(r => r.status === 'sent').length,
    failed: results.filter(r => r.status === 'failed').length,
    results,
  })
}
