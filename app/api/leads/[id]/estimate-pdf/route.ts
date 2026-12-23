export const dynamic = 'force-dynamic'

import { NextRequest, NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase-admin'
import { buildEstimatePdf } from '@/lib/estimate-pdf'

// Serve o PDF da estimativa inicial a partir do snapshot já guardado em
// leads.initial_estimate (ver app/api/leads/initial-estimate) — NUNCA
// recalcula nada aqui, só lê e desenha o que já foi decidido no momento da
// submissão. Garante ecrã === PDF e que uma alteração posterior a preços ou
// ao enquadramento de IVA nunca muda o documento já mostrado ao cliente.
//
// Validação de acesso: tal como o resto deste fluxo (sem sessão do lado do
// cliente — ver app/avaliar/[lead_id]), a posse do `id` (UUID não
// adivinhável, devolvido ao próprio browser que criou o pedido) é o único
// "token" possível aqui. Para além disso, revalida SEMPRE o plano Pro atual
// e que o pedido é do link pessoal — um profissional que descesse de plano
// depois de a estimativa ter sido gerada deixa de conseguir servir novos
// downloads, mesmo com o link já na mão de alguém.
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params

  const { data: lead } = await supabaseAdmin
    .from('leads')
    .select('id, name, source, initial_estimate, professionals(plan)')
    .eq('id', id)
    .maybeSingle()

  // Mensagem genérica em todos os casos de recusa — nunca confirma a um
  // visitante que adivinhe um id se o pedido existe, é de outro plano, ou
  // simplesmente não tem estimativa (mesmo padrão já usado noutras rotas
  // públicas deste projeto, ex: app/api/quote/manual/route.ts).
  const notFound = () => NextResponse.json({ error: 'Documento não disponível' }, { status: 404 })

  if (!lead) return notFound()
  if (lead.source !== 'pessoal') return notFound()

  const professional = Array.isArray(lead.professionals) ? lead.professionals[0] : lead.professionals
  if (!professional || professional.plan !== 'pro') return notFound()

  const estimate = lead.initial_estimate as any
  if (!estimate || estimate.available !== true) return notFound()

  const valueText = estimate.min === estimate.max
    ? `€${estimate.min}`
    : `Entre €${estimate.min} e €${estimate.max}`

  const bytes = await buildEstimatePdf({
    professionalName: estimate.professional_name || '—',
    issuedAt: estimate.generated_at ? new Date(estimate.generated_at) : new Date(),
    serviceLabel: estimate.descricao || estimate.specialty || '—',
    valueText,
    vatDetail: estimate.vat_note || 'IVA a confirmar pelo profissional.',
    clientName: lead.name || null,
  })

  return new NextResponse(Buffer.from(bytes), {
    status: 200,
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="estimativa-inicial-${id}.pdf"`,
      'Cache-Control': 'private, no-store',
    },
  })
}
