export const dynamic = 'force-dynamic'

import { NextRequest, NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase-admin'
import { getAuthenticatedAdmin } from '@/lib/admin-auth'
import { renderManualEmailHtml } from '@/lib/email'

const MAX_RECIPIENTS = 500

// Pré-visualização do envio avulso (/admin/emails/enviar) — nunca envia nada
// nem escreve nada. Resolve sempre os destinatários a partir dos IDs
// recebidos contra a base de dados (nunca confia em nome/email vindos do
// browser) — é esta lista, exatamente, que o admin tem de ver antes de
// poder confirmar o envio real.
export async function POST(req: NextRequest) {
  const admin = await getAuthenticatedAdmin()
  if (!admin) return NextResponse.json({ error: 'Não autorizado' }, { status: 403 })

  const body = await req.json().catch(() => null)
  const subject = typeof body?.subject === 'string' ? body.subject.trim() : ''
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
    .order('name', { ascending: true })

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  const resolved = (recipients || []).filter(r => !!r.email)
  const skippedNoEmail = (recipients || []).length - resolved.length

  return NextResponse.json({
    subject,
    html: renderManualEmailHtml(bodyText),
    recipients: resolved,
    total: resolved.length,
    skippedNoEmail,
  })
}
