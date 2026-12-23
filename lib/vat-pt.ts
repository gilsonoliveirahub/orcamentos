// Regras de IVA para os SERVIÇOS do profissional (Portugal continental) —
// nunca confundir com o IVA da subscrição FaçoPorTi (lib/stripe-plans.ts) ou
// dos créditos do marketplace (lib/marketplace-credits.ts), que são
// impostos sobre a própria plataforma, não sobre o trabalho do profissional.
//
// Fonte da regra da verba 2.27 (Lista I do CIVA): Informação Vinculativa n.º
// 21328 da Autoridade Tributária (despacho de 2021-07-01), que cita também o
// Ofício-Circulado n.º 30135/2012 — pontos 12 e 15 da ficha doutrinária:
//   - materiais <=20% do valor total da empreitada → taxa reduzida à
//     totalidade (serviços + materiais);
//   - materiais >20%: se a fatura discriminar mão de obra e materiais, a taxa
//     reduzida aplica-se aos serviços e às "transmissões de bens (materiais)
//     efetuadas, a taxa que lhes corresponda" — ou seja, CADA material fica
//     sujeito à sua própria taxa normal de IVA (não é um efeito da verba 2.27,
//     é simplesmente a taxa de IVA que já lhe compete como bem; na prática
//     quase sempre 23%, mas a aplicação nunca deve forçar isto — é uma
//     classificação do material, não uma regra fixa desta verba). Corrigido
//     2026-12-23 a pedido do Gilson: a versão anterior deste ficheiro forçava
//     sempre 23% aos materiais acima de 20%, o que não é o que a informação
//     vinculativa diz — ela devolve a decisão da taxa de cada material ao
//     profissional, nunca a fixa.
//   - se a fatura for emitida pelo preço global (sem discriminar) e os
//     materiais excederem 20%, a verba 2.27 deixa de se aplicar e TUDO vai à
//     taxa normal (23%) — isto sim é uma regra fixa, mantida em
//     checkQuoteRecalculationAllowed... não, mantida só aqui: ver bloqueio de
//     'taxa_unica' acima de 20% em app/api/quote/vat/route.ts.
//
// Decisão de negócio explícita (Gilson, 2026-12-23): nunca aplicar 6%
// automaticamente só por a especialidade ser Pintura/Remodelação — a
// elegibilidade da verba 2.27 (tipo de imóvel, tipo de obra) depende de uma
// análise que só o profissional pode confirmar.

export type VatRegime = 'isento_art53' | 'tributavel'

export interface ProfessionalVatConfig {
  vat_regime: VatRegime | null
  vat_prices_include_tax: boolean | null
}

export interface EstimateVatNote {
  // Rótulo curto (badge no ecrã); frase completa (ecrã + PDF, têm de usar
  // sempre a mesma, nunca reformulada em cada sítio).
  label: string
  detail: string
}

/**
 * Nota de IVA para a ESTIMATIVA INICIAL (mostrada ao cliente logo após o
 * pedido, antes de qualquer análise da obra pelo profissional). A taxa
 * (6%/23%) nunca é conhecida neste momento — só a calculadora do orçamento
 * final (computeFinalVat) a decide, depois de o profissional indicar
 * mão-de-obra/materiais. Por isso esta função nunca devolve uma taxa, só:
 * isenção (facto já conhecido, nível de conta) ou "a confirmar".
 */
export function resolveInitialEstimateVatNote(cfg: ProfessionalVatConfig): EstimateVatNote {
  if (cfg.vat_regime === 'isento_art53') {
    return { label: 'Isento de IVA', detail: 'Isento de IVA — artigo 53.º do CIVA.' }
  }
  // Tributável é um facto certo (não é "talvez tenha IVA") — só a TAXA exata
  // (6% ou 23%) depende da obra em concreto e fica por confirmar. Corrigido
  // 2026-12-23 a pedido do Gilson: o texto anterior ("o total poderá ser
  // superior") lia-se como se o IVA fosse incerto/opcional, quando na
  // verdade é certo que se aplica — só o valor exato é que falta.
  if (cfg.vat_regime === 'tributavel' && cfg.vat_prices_include_tax === true) {
    return {
      label: 'IVA incluído',
      detail: 'O valor apresentado já inclui IVA (a taxa aplicada — 6% ou 23%, consoante a obra — será confirmada pelo profissional).',
    }
  }
  if (cfg.vat_regime === 'tributavel' && cfg.vat_prices_include_tax === false) {
    return {
      label: 'Acresce IVA',
      detail: 'O valor apresentado não inclui IVA — acresce IVA (6% ou 23%, consoante a obra, a confirmar pelo profissional).',
    }
  }
  // vat_regime null (nunca configurado) — aqui sim é genuinamente
  // desconhecido se o profissional é isento ou tributável, nunca assumir
  // nenhum dos dois sem essa informação.
  return { label: 'IVA a confirmar', detail: 'IVA a confirmar pelo profissional.' }
}

export type MateriaisBand = 'ate_20' | 'acima_20'

export interface MateriaisClassification {
  pct: number
  band: MateriaisBand
}

/**
 * Classifica a percentagem de materiais sobre o total (mão-de-obra +
 * materiais), ambos antes de IVA — decide só o LIMIAR de 20% dentro de uma
 * obra já confirmada como elegível para a verba 2.27 pelo profissional
 * (verba_227_confirmed); esta função nunca decide elegibilidade sozinha.
 * Sem valores válidos (total <= 0), devolve null — nunca uma percentagem
 * inventada.
 */
export function classifyMateriais(valorMaoObra: number, valorMateriais: number): MateriaisClassification | null {
  const mo = Number.isFinite(valorMaoObra) ? valorMaoObra : 0
  const mat = Number.isFinite(valorMateriais) ? valorMateriais : 0
  const total = mo + mat
  if (!(total > 0) || mo < 0 || mat < 0) return null
  const pct = (mat / total) * 100
  // "Exatamente 20% está incluído" (decisão de negócio) — <= 20, não < 20.
  return { pct, band: pct <= 20 ? 'ate_20' : 'acima_20' }
}

export type VatFinalMode = 'isento_art53' | 'taxa_unica' | 'discriminado'
export type VatRate = 6 | 23

export interface FinalVatLine {
  label: string
  base: number
  rate: number
  iva: number
}

export interface FinalVatResult {
  subtotal: number
  ivaTotal: number
  total: number
  breakdown: FinalVatLine[]
}

function round2(n: number): number {
  return Math.round(n * 100) / 100
}

/**
 * Cálculo do orçamento final, depois de o profissional confirmar o
 * enquadramento (app/leads/[id]). 'discriminado' é imposto (não escolhido)
 * sempre que os materiais excedem 20% — mas a taxa de materiais nesse modo
 * é a que o profissional indicar (6% ou 23%, consoante a classificação do
 * material), NUNCA fixada pela aplicação: a Informação Vinculativa n.º
 * 21328 da AT (ver topo do ficheiro) diz que cada material fica sujeito "à
 * taxa que lhe corresponda", não a uma taxa imposta pela verba 2.27.
 */
export function computeFinalVat(input: {
  mode: VatFinalMode
  valorMaoObra: number
  valorMateriais: number
  rateUnica?: VatRate | null
  rateMaoObra?: VatRate | null
  rateMateriais?: VatRate | null
}): FinalVatResult {
  const mo = Number.isFinite(input.valorMaoObra) ? input.valorMaoObra : 0
  const mat = Number.isFinite(input.valorMateriais) ? input.valorMateriais : 0
  const subtotal = round2(mo + mat)

  if (input.mode === 'isento_art53') {
    return { subtotal, ivaTotal: 0, total: subtotal, breakdown: [{ label: 'Isento — artigo 53.º do CIVA', base: subtotal, rate: 0, iva: 0 }] }
  }

  if (input.mode === 'taxa_unica') {
    const rate = input.rateUnica ?? 0
    const iva = round2((subtotal * rate) / 100)
    return {
      subtotal,
      ivaTotal: iva,
      total: round2(subtotal + iva),
      breakdown: [{ label: `Taxa única — ${rate}%`, base: subtotal, rate, iva }],
    }
  }

  // discriminado
  const rMo = input.rateMaoObra ?? 0
  const rMat = input.rateMateriais ?? 0
  const ivaMo = round2((mo * rMo) / 100)
  const ivaMat = round2((mat * rMat) / 100)
  const ivaTotal = round2(ivaMo + ivaMat)
  return {
    subtotal,
    ivaTotal,
    total: round2(subtotal + ivaTotal),
    breakdown: [
      { label: `Mão de obra — ${rMo}%`, base: round2(mo), rate: rMo, iva: ivaMo },
      { label: `Materiais — ${rMat}%`, base: round2(mat), rate: rMat, iva: ivaMat },
    ],
  }
}
