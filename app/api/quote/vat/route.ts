import { NextRequest, NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase-admin'
import { createClient } from '@/lib/supabase-server'
import { checkManualEditAllowed } from '@/lib/quote-guard'
import { classifyMateriais, computeFinalVat, type VatRate } from '@/lib/vat-pt'

export const dynamic = 'force-dynamic'

// Calculadora de IVA do ORÇAMENTO FINAL (app/leads/[id]) — distinta da nota
// de IVA da estimativa inicial (app/api/leads/initial-estimate), que nunca
// conhece a taxa. Aqui é o profissional que confirma, por pedido, mão de
// obra/materiais e a taxa correspondente, depois de analisar a obra.
//
// Mesmo padrão de segurança de app/api/quote/manual/route.ts: sessão
// obrigatória, profissional resolvido pelo user.id da sessão (nunca de um
// professional_id enviado pelo cliente), lead só aceite se for dele.
//
// Nunca confiar na taxa de 6% enviada pelo cliente sem revalidar aqui: só é
// aceite depois de o profissional confirmar que a obra cumpre as condições
// da verba 2.27 (verba_227_confirmed). Acima de 20% de materiais, a taxa
// reduzida só pode mesmo aplicar-se à mão de obra se a fatura discriminar —
// a taxa dos MATERIAIS nesse caso é a que o profissional indicar (6% ou
// 23%, consoante a classificação de cada material — Informação Vinculativa
// n.º 21328 da AT, "deve aplicar-se... às transmissões de bens (materiais)
// efetuadas, a taxa que lhes corresponda"). Nunca forçar 23% aqui — foi um
// erro de leitura da regra, corrigido 2026-12-23 a pedido do Gilson (ver
// lib/vat-pt.ts para a citação completa).
export async function POST(req: NextRequest) {
  try {
    const body = await req.json()
    const { lead_id, mode, valor_mao_obra, valor_materiais, verba_227_confirmed } = body
    const rate_unica = body.rate_unica as VatRate | undefined
    const rate_mao_obra = body.rate_mao_obra as VatRate | undefined
    const rate_materiais = body.rate_materiais as VatRate | undefined

    const mo = parseFloat(valor_mao_obra)
    const mat = parseFloat(valor_materiais)
    if (!Number.isFinite(mo) || !Number.isFinite(mat) || mo < 0 || mat < 0) {
      return NextResponse.json({ error: 'Indica mão de obra e materiais válidos (podem ser 0, mas não em branco).' }, { status: 400 })
    }
    if (mode !== 'taxa_unica' && mode !== 'discriminado') {
      return NextResponse.json({ error: 'Modo inválido' }, { status: 400 })
    }

    const classification = classifyMateriais(mo, mat)
    if (!classification) {
      return NextResponse.json({ error: 'Indica pelo menos um valor maior que zero.' }, { status: 400 })
    }

    // Acima de 20%, a verba 2.27 só se mantém na parte de serviços — sem
    // discriminar, a AT trata o orçamento como emitido a preço global e a
    // taxa reduzida deixa de se aplicar a tudo (ver nota no topo do
    // ficheiro). Nunca aceitar 'taxa_unica' nesta banda, mesmo que o
    // profissional tenha tentado — é uma regra legal, não uma preferência.
    if (classification.band === 'acima_20' && mode === 'taxa_unica') {
      return NextResponse.json({
        error: 'blocked',
        message: `Materiais acima de 20% (${classification.pct.toFixed(1)}%) — tem de discriminar mão de obra e materiais com taxas diferentes.`,
      }, { status: 422 })
    }

    if (mode === 'taxa_unica' && rate_unica !== 6 && rate_unica !== 23) {
      return NextResponse.json({ error: 'Indica a taxa (6% ou 23%).' }, { status: 400 })
    }
    if (mode === 'discriminado' && ((rate_mao_obra !== 6 && rate_mao_obra !== 23) || (rate_materiais !== 6 && rate_materiais !== 23))) {
      return NextResponse.json({ error: 'Indica a taxa da mão de obra e dos materiais (6% ou 23% cada).' }, { status: 400 })
    }

    const wants6 = rate_unica === 6 || rate_mao_obra === 6 || rate_materiais === 6
    if (wants6 && !verba_227_confirmed) {
      return NextResponse.json({
        error: 'blocked',
        message: 'Confirme primeiro que esta obra cumpre as condições da verba 2.27 da Lista I do CIVA antes de aplicar 6%.',
      }, { status: 422 })
    }

    const userClient = await createClient()
    const { data: { user } } = await userClient.auth.getUser()
    if (!user) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })

    const { data: professional } = await supabaseAdmin
      .from('professionals')
      .select('id, vat_regime')
      .eq('user_id', user.id)
      .maybeSingle()
    if (!professional) return NextResponse.json({ error: 'Não autorizado' }, { status: 403 })

    // Isento art. 53.º nunca passa por aqui — é um facto da conta toda
    // (professionals.vat_regime), não do orçamento (ver app/config e
    // app/leads/[id], que não mostra esta calculadora nesse caso).
    if (professional.vat_regime === 'isento_art53') {
      return NextResponse.json({ error: 'Conta isenta de IVA — nada a confirmar por orçamento.' }, { status: 409 })
    }

    const { data: lead } = await supabaseAdmin.from('leads').select('id, professional_id').eq('id', lead_id).maybeSingle()
    if (!lead || lead.professional_id !== professional.id) {
      return NextResponse.json({ error: 'Lead não encontrado' }, { status: 404 })
    }

    const { data: existingQuote } = await supabaseAdmin
      .from('quotes')
      .select('status, value_source')
      .eq('lead_id', lead_id)
      .maybeSingle()
    const guard = checkManualEditAllowed(existingQuote)
    if (guard.blocked) return NextResponse.json({ error: 'blocked', message: guard.message }, { status: 409 })

    const result = computeFinalVat({
      mode,
      valorMaoObra: mo,
      valorMateriais: mat,
      rateUnica: rate_unica ?? null,
      rateMaoObra: rate_mao_obra ?? null,
      rateMateriais: rate_materiais ?? null,
    })

    const { data: quote, error } = await supabaseAdmin
      .from('quotes')
      .upsert({
        lead_id,
        professional_id: professional.id,
        valor_mao_obra: mo,
        valor_materiais: mat,
        vat_final_mode: mode,
        vat_rate_unica: mode === 'taxa_unica' ? (rate_unica ?? null) : null,
        vat_rate_mao_obra: mode === 'discriminado' ? (rate_mao_obra ?? null) : null,
        vat_rate_materiais: mode === 'discriminado' ? (rate_materiais ?? null) : null,
        verba_227_confirmed: !!verba_227_confirmed,
        vat_confirmed_at: new Date().toISOString(),
      }, { onConflict: 'lead_id' })
      .select()
      .single()

    if (error) return NextResponse.json({ error: error.message }, { status: 400 })

    return NextResponse.json({ quote, result, materiais_pct: classification.pct, band: classification.band })
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
