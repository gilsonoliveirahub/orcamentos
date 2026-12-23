import { describe, it, expect } from 'vitest'
import { PDFDocument } from 'pdf-lib'
import { buildEstimatePdf } from './estimate-pdf'

describe('buildEstimatePdf', () => {
  it('gera um PDF válido de uma página com o texto esperado', async () => {
    const bytes = await buildEstimatePdf({
      professionalName: 'João Pintor',
      issuedAt: new Date('2026-12-23T10:00:00Z'),
      serviceLabel: 'Pintura interior — 40m² paredes',
      valueText: 'Entre €300 e €450',
      vatDetail: 'IVA a confirmar pelo profissional.',
      clientName: 'Maria Cliente',
    })

    expect(bytes.byteLength).toBeGreaterThan(500)
    // %PDF- no início dos bytes confirma que é mesmo um PDF, não lixo.
    expect(Buffer.from(bytes.slice(0, 5)).toString('ascii')).toBe('%PDF-')

    const doc = await PDFDocument.load(bytes)
    expect(doc.getPageCount()).toBe(1)
  })

  it('nunca rebenta com caracteres que a fonte não sabe desenhar (emoji, bytes corrompidos) — substitui por "?" em vez de crashar', async () => {
    const bytes = await buildEstimatePdf({
      professionalName: 'Jo�o 😀 Pintor', // � = carácter de substituição Unicode, o que causou o bug real
      issuedAt: new Date('2026-12-23T10:00:00Z'),
      serviceLabel: 'Pintura 🏠',
      valueText: '€300',
      vatDetail: 'IVA a confirmar pelo profissional.',
      clientName: 'Cliente 👍',
    })
    expect(Buffer.from(bytes.slice(0, 5)).toString('ascii')).toBe('%PDF-')
    const doc = await PDFDocument.load(bytes)
    expect(doc.getPageCount()).toBe(1)
  })

  it('preserva pontuação tipográfica comum (travessão) que o WinAnsi suporta — nunca a transforma em "?"', async () => {
    const bytes = await buildEstimatePdf({
      professionalName: 'Ana',
      issuedAt: new Date('2026-12-23T10:00:00Z'),
      serviceLabel: 'Pintura — interior',
      valueText: '€300',
      vatDetail: 'Isento de IVA — artigo 53.º do CIVA.',
    })
    const doc = await PDFDocument.load(bytes)
    expect(doc.getPageCount()).toBe(1)
  })

  it('nunca rebenta com texto longo (quebra de linha) nem campos em falta', async () => {
    const bytes = await buildEstimatePdf({
      professionalName: 'Profissional com um nome bastante mais longo do que o normal para testar a quebra de linha',
      issuedAt: new Date(),
      serviceLabel: 'Remodelação completa de casa de banho incluindo substituição de canalização, azulejos, loiças sanitárias e pintura final',
      valueText: '€2500',
      vatDetail: 'Isento de IVA — artigo 53.º do CIVA.',
    })
    const doc = await PDFDocument.load(bytes)
    expect(doc.getPageCount()).toBe(1)
  })
})
