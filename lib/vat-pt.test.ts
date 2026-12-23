import { describe, it, expect } from 'vitest'
import { resolveInitialEstimateVatNote, classifyMateriais, computeFinalVat } from './vat-pt'

describe('resolveInitialEstimateVatNote', () => {
  it('isento art. 53º — mesmo texto independentemente de vat_prices_include_tax', () => {
    const note = resolveInitialEstimateVatNote({ vat_regime: 'isento_art53', vat_prices_include_tax: null })
    expect(note.detail).toBe('Isento de IVA — artigo 53.º do CIVA.')
  })

  it('tributável, preços incluem IVA — nunca soma imposto a um preço que já o inclui', () => {
    const note = resolveInitialEstimateVatNote({ vat_regime: 'tributavel', vat_prices_include_tax: true })
    expect(note.detail).toContain('já inclui IVA')
  })

  it('tributável, preços não incluem IVA — diz com certeza que acresce IVA (nunca "pode ser superior", que soa a talvez)', () => {
    const note = resolveInitialEstimateVatNote({ vat_regime: 'tributavel', vat_prices_include_tax: false })
    expect(note.detail).toContain('não inclui IVA')
    expect(note.detail).toContain('acresce IVA')
    expect(note.detail).not.toContain('poderá ser superior')
  })

  it('enquadramento nunca configurado — nunca assume incluído nem isento', () => {
    const note = resolveInitialEstimateVatNote({ vat_regime: null, vat_prices_include_tax: null })
    expect(note.detail).toBe('IVA a confirmar pelo profissional.')
  })

  it('tributável mas sem resposta sobre inclusão — mesmo texto genérico de "a confirmar"', () => {
    const note = resolveInitialEstimateVatNote({ vat_regime: 'tributavel', vat_prices_include_tax: null })
    expect(note.detail).toBe('IVA a confirmar pelo profissional.')
  })
})

describe('classifyMateriais — verba 2.27, limiar de 20%', () => {
  it('abaixo de 20% de materiais', () => {
    const r = classifyMateriais(900, 100) // 100/1000 = 10%
    expect(r?.band).toBe('ate_20')
  })

  it('exatamente 20% de materiais — incluído no limiar inferior (decisão de negócio)', () => {
    const r = classifyMateriais(800, 200) // 200/1000 = 20%
    expect(r?.pct).toBe(20)
    expect(r?.band).toBe('ate_20')
  })

  it('acima de 20% de materiais', () => {
    const r = classifyMateriais(700, 300) // 30%
    expect(r?.band).toBe('acima_20')
  })

  it('20.0001% já conta como acima — fronteira não arredonda a favor', () => {
    const r = classifyMateriais(79.999, 20.001) // total 100, materiais 20.001%
    expect(r?.band).toBe('acima_20')
  })

  it('sem valores (total zero) — nunca inventa uma percentagem', () => {
    expect(classifyMateriais(0, 0)).toBeNull()
  })

  it('valores negativos — nunca inventa uma percentagem', () => {
    expect(classifyMateriais(-10, 50)).toBeNull()
  })
})

describe('computeFinalVat', () => {
  it('isento — total igual ao subtotal, sem IVA', () => {
    const r = computeFinalVat({ mode: 'isento_art53', valorMaoObra: 600, valorMateriais: 400 })
    expect(r.subtotal).toBe(1000)
    expect(r.ivaTotal).toBe(0)
    expect(r.total).toBe(1000)
  })

  it('taxa única 6% — aplica a todo o subtotal (materiais <=20%, obra confirmada)', () => {
    const r = computeFinalVat({ mode: 'taxa_unica', valorMaoObra: 800, valorMateriais: 200, rateUnica: 6 })
    expect(r.subtotal).toBe(1000)
    expect(r.ivaTotal).toBe(60)
    expect(r.total).toBe(1060)
  })

  it('taxa única 23% — profissional não confirmou verba 2.27 ou não quis aplicar', () => {
    const r = computeFinalVat({ mode: 'taxa_unica', valorMaoObra: 800, valorMateriais: 200, rateUnica: 23 })
    expect(r.ivaTotal).toBe(230)
    expect(r.total).toBe(1230)
  })

  it('discriminado — mão de obra 6%, materiais sempre 23% (>20%, orientação da AT)', () => {
    const r = computeFinalVat({
      mode: 'discriminado', valorMaoObra: 600, valorMateriais: 400,
      rateMaoObra: 6, rateMateriais: 23,
    })
    expect(r.breakdown).toEqual([
      { label: 'Mão de obra — 6%', base: 600, rate: 6, iva: 36 },
      { label: 'Materiais — 23%', base: 400, rate: 23, iva: 92 },
    ])
    expect(r.subtotal).toBe(1000)
    expect(r.ivaTotal).toBe(128)
    expect(r.total).toBe(1128)
  })

  it('arredonda para cêntimos', () => {
    const r = computeFinalVat({ mode: 'taxa_unica', valorMaoObra: 123.45, valorMateriais: 0.01, rateUnica: 23 })
    expect(Math.abs(r.ivaTotal * 100 - Math.round(r.ivaTotal * 100))).toBeLessThan(1e-6)
    expect(Math.abs(r.total * 100 - Math.round(r.total * 100))).toBeLessThan(1e-6)
  })
})
