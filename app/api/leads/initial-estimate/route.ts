export const dynamic = 'force-dynamic'

import { NextRequest, NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/supabase-admin'
import { calculateQuote } from '@/lib/calculator'
import { estimatePriceRange } from '@/lib/quote-estimate'
import { calcPaintingAreas, getLeadSpecialty } from '@/lib/professions'
import {
  buildPricingIndex, resolveSpecialtyPricing, resolvePaintingAreaPrices,
  resolveSubservicePricing, resolveRequestedSubservico,
} from '@/lib/professional-pricing'
import { resolveInitialEstimateVatNote } from '@/lib/vat-pt'

// Estimativa inicial mostrada ao cliente no ecrã de confirmação do link
// pessoal de um profissional Pro (decisão de negócio, 2026-12-23) —
// deliberadamente SEM depender de isLeadAuthorized/quota do painel (ver
// lib/lead-authorization.ts): esse gate protege a revelação de nome/
// telefone do CLIENTE a um profissional que ainda não "abriu" o lead (ou
// não pagou, no marketplace) — não se aplica aqui, porque quem recebe este
// valor é o PRÓPRIO cliente, sobre o seu PRÓPRIO pedido, antes de o
// profissional sequer ver o lead. Nunca reutilizar esta rota para expor
// dados a outra pessoa que não o próprio cliente que acabou de submeter.
//
// Write-once: depois de leads.initial_estimate ter qualquer valor (um
// resultado real, "não aplicável" ou "sem preço disponível"), esta rota
// devolve sempre o mesmo snapshot sem recalcular — garante que uma
// alteração posterior a preços/IVA pelo profissional nunca muda o que o
// cliente já viu, e torna o retry do ecrã de confirmação seguro (nunca cria
// outro pedido nem repete notificações, porque não escreve nada parecido).
export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => null)
    const lead_id = typeof body?.lead_id === 'string' ? body.lead_id : null
    if (!lead_id) return NextResponse.json({ error: 'Pedido inválido' }, { status: 400 })

    const { data: lead } = await supabaseAdmin
      .from('leads')
      .select('*, professionals(*, professional_pricing(*))')
      .eq('id', lead_id)
      .maybeSingle()

    if (!lead) return NextResponse.json({ error: 'Pedido não encontrado' }, { status: 404 })

    if (lead.initial_estimate) {
      return NextResponse.json({ estimate: lead.initial_estimate })
    }

    const professional = lead.professionals || {}

    // Funcionalidade exclusiva do link pessoal ('pessoal', nunca
    // 'marketplace') de um profissional com plano Pro REAL — mesma condição
    // usada em lib/notify-lead.ts para o WhatsApp exclusivo do Pro (trial
    // nunca conta, mesmo sendo equivalente a Starter noutras permissões).
    if (lead.source !== 'pessoal' || professional.plan !== 'pro') {
      const snapshot = { available: false, reason: 'not_applicable', generated_at: new Date().toISOString() }
      await supabaseAdmin.from('leads').update({ initial_estimate: snapshot }).eq('id', lead_id).is('initial_estimate', null)
      return NextResponse.json({ estimate: snapshot })
    }

    const specialty = getLeadSpecialty(lead)
    const metadata = lead.metadata || {}
    const pricingIndex = buildPricingIndex(professional.professional_pricing)

    let min: number | null = null
    let max: number | null = null
    let descricao = ''
    let available = false

    if (specialty === 'Pintura') {
      // Mesmo cálculo de app/api/quote/generate/route.ts — nunca duplicar a
      // fórmula, só a origem da chamada (aqui sem isLeadAuthorized).
      const areaPrices = resolvePaintingAreaPrices(professional, pricingIndex[specialty])
      const pricing = resolveSpecialtyPricing(professional, pricingIndex[specialty])
      const area_paredes = lead.q3_area_m2 || 50
      const area_tetos = (metadata.altura_paredes || metadata.area_paredes_pintar_m2)
        ? calcPaintingAreas(metadata).area_tetos
        : metadata.area_m2_tetos
        ? parseFloat(metadata.area_m2_tetos) || 0
        : lead.q8_teto ? Math.round(area_paredes * 0.3) : 0

      const quoteResult = calculateQuote({
        area_m2_paredes: area_paredes,
        area_m2_tetos: area_tetos,
        tipo: (lead.q1_tipo_trabalho || 'interior').toLowerCase() as 'interior' | 'exterior' | 'ambos',
        mudanca_cor: !!lead.q4_cor_escura,
        fissuras: !!lead.q5_fissuras,
        mobilias: !!lead.q6_mobilias,
        primer: !!lead.q7_primer,
        prices: {
          price_m2_walls: areaPrices.price_m2_walls || 4,
          price_m2_ceiling: areaPrices.price_m2_ceiling || 5,
          price_m2_exterior: areaPrices.price_m2_exterior || 6,
          extra_color_change: pricing.extra_dark_color || 1.10,
          extra_cracks: pricing.extra_cracks || 6,
          extra_furniture_move: pricing.extra_furniture_move || 50,
          extra_primer: pricing.extra_primer || 2,
          min_quote: pricing.min_quote || 150,
        },
      })
      min = quoteResult.valor_min
      max = quoteResult.valor_max
      descricao = `Pintura — ${area_paredes}m² paredes${area_tetos > 0 ? ` + ${area_tetos}m² tetos` : ''}`
      available = true
    } else {
      // Mesmo cálculo de app/api/quote/estimate/route.ts.
      const subservico = resolveRequestedSubservico(specialty, metadata)
      const pricing = resolveSubservicePricing(professional, pricingIndex[specialty], subservico)
      const estimate = estimatePriceRange(specialty, metadata, {
        price_per_m2: pricing.price_per_m2,
        price_per_hour: pricing.price_per_hour,
        travel_cost: pricing.travel_cost,
        min_quote: pricing.min_quote,
      })
      descricao = estimate.descricao
      if (estimate.available) {
        min = estimate.min
        max = estimate.max
        available = true
      }
    }

    const generated_at = new Date().toISOString()
    // Sem fórmula/preço disponível — nunca inventar um intervalo genérico
    // (mesma regra já aplicada em lib/quote-estimate.ts). O cliente não vê
    // botão de PDF nesse caso; o profissional continua a avaliar o pedido
    // normalmente no painel.
    const snapshot = !available
      ? { available: false, reason: 'no_pricing', descricao, generated_at }
      : {
          available: true,
          min,
          max,
          descricao,
          specialty,
          professional_name: professional.name || null,
          vat_regime_snapshot: professional.vat_regime ?? null,
          vat_prices_include_tax_snapshot: professional.vat_prices_include_tax ?? null,
          vat_note: resolveInitialEstimateVatNote({
            vat_regime: professional.vat_regime ?? null,
            vat_prices_include_tax: professional.vat_prices_include_tax ?? null,
          }).detail,
          generated_at,
        }

    const { data: updated } = await supabaseAdmin
      .from('leads')
      .update({ initial_estimate: snapshot })
      .eq('id', lead_id)
      .is('initial_estimate', null)
      .select('initial_estimate')
      .maybeSingle()

    return NextResponse.json({ estimate: updated?.initial_estimate ?? snapshot })
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
