// Gera o PDF real da "Estimativa inicial" (link pessoal de um profissional
// Pro) — nunca o "imprimir a página no browser" usado em app/quotes/[id]
// (que depende do diálogo de impressão do browser e não funciona de forma
// fiável em telemóvel). Usa pdf-lib (sem dependências nativas, sem acesso a
// ficheiros em runtime) para poder correr em qualquer ambiente serverless.
//
// Função pura: só recebe os dados já resolvidos (nunca lê a BD nem calcula
// nada aqui) — garante que o PDF reproduz exatamente o mesmo texto já
// decidido pelo snapshot em leads.initial_estimate, nunca uma versão
// recalculada ou divergente do que o ecrã mostrou.

import { PDFDocument, StandardFonts, rgb } from 'pdf-lib'

export interface EstimatePdfData {
  professionalName: string
  issuedAt: Date
  serviceLabel: string
  // Já formatado ("€350" ou "Entre €300 e €450") — decidido por quem chama,
  // nunca recalculado aqui.
  valueText: string
  vatDetail: string
  clientName?: string | null
}

const PAGE_WIDTH = 595.28 // A4 em pontos (210mm)
const PAGE_HEIGHT = 841.89 // 297mm
const MARGIN = 56
const INDIGO = rgb(0.388, 0.4, 0.945) // #6366f1
const INK = rgb(0.1, 0.11, 0.18)
const GRAY = rgb(0.45, 0.47, 0.52)
const LIGHT_BG = rgb(0.973, 0.976, 1)

// A fonte padrão (Helvetica/WinAnsi) só sabe desenhar ASCII + Latin-1 +
// Euro — qualquer outro carácter (emoji, caracteres de outros alfabetos, ou
// um byte mal codificado nalgum sítio a montante) faz o pdf-lib rebentar com
// "WinAnsi cannot encode" e devolver 500 ao cliente (bug real, encontrado ao
// testar localmente em 2026-12-23: um nome de teste com um carácter
// corrompido derrubou a rota). Nunca confiar que o nome/notas de um cliente
// real vêm sempre dentro desse alfabeto — sanitizar tudo o que é desenhado.
//
// Pergunta ao próprio font embutido se sabe desenhar cada carácter (em vez
// de adivinhar um conjunto fixo) — o WinAnsi/CP1252 suporta mais do que
// Latin-1 puro (ex: travessão —, aspas tipográficas "" ''), uma lista
// hardcoded ia ou rejeitar à mesma esses casos comuns, ou aceitar menos do
// que a fonte realmente desenha.
function sanitizeForPdf(text: string, font: { widthOfTextAtSize: (t: string, s: number) => number }): string {
  return Array.from(text)
    .map(ch => {
      try { font.widthOfTextAtSize(ch, 1); return ch }
      catch { return '?' }
    })
    .join('')
}

export async function buildEstimatePdf(data: EstimatePdfData): Promise<Uint8Array> {
  const doc = await PDFDocument.create()
  const page = doc.addPage([PAGE_WIDTH, PAGE_HEIGHT])
  const regular = await doc.embedFont(StandardFonts.Helvetica)
  const bold = await doc.embedFont(StandardFonts.HelveticaBold)

  const professionalName = sanitizeForPdf(data.professionalName || '—', regular)
  const serviceLabel = sanitizeForPdf(data.serviceLabel || '—', regular)
  const valueText = sanitizeForPdf(data.valueText, regular)
  const vatDetail = sanitizeForPdf(data.vatDetail, regular)
  const clientName = data.clientName ? sanitizeForPdf(data.clientName, regular) : null

  let y = PAGE_HEIGHT - 70

  // Cabeçalho
  page.drawText('FaçoPorTi', { x: MARGIN, y, size: 22, font: bold, color: INDIGO })
  const dataLabel = data.issuedAt.toLocaleDateString('pt-PT', { day: '2-digit', month: 'long', year: 'numeric' })
  const dataWidth = regular.widthOfTextAtSize(dataLabel, 11)
  page.drawText(dataLabel, { x: PAGE_WIDTH - MARGIN - dataWidth, y: y + 4, size: 11, font: regular, color: GRAY })
  y -= 30

  page.drawText('ESTIMATIVA INICIAL', { x: MARGIN, y, size: 13, font: bold, color: INK })
  y -= 40

  // Profissional
  page.drawRectangle({ x: MARGIN, y: y - 50, width: PAGE_WIDTH - 2 * MARGIN, height: 56, color: LIGHT_BG })
  page.drawText('PROFISSIONAL', { x: MARGIN + 16, y: y - 16, size: 9, font: bold, color: INDIGO })
  page.drawText(professionalName, { x: MARGIN + 16, y: y - 34, size: 14, font: bold, color: INK })
  y -= 76

  // Cliente (opcional)
  if (clientName) {
    page.drawText('CLIENTE', { x: MARGIN, y, size: 9, font: bold, color: GRAY })
    page.drawText(clientName, { x: MARGIN, y: y - 16, size: 12, font: regular, color: INK })
    y -= 44
  }

  // Serviço
  page.drawText('SERVIÇO', { x: MARGIN, y, size: 9, font: bold, color: GRAY })
  const serviceLines = wrapText(serviceLabel, regular, 12, PAGE_WIDTH - 2 * MARGIN)
  let serviceY = y - 16
  for (const line of serviceLines) {
    page.drawText(line, { x: MARGIN, y: serviceY, size: 12, font: regular, color: INK })
    serviceY -= 16
  }
  y = serviceY - 20

  // Valor estimado
  const boxHeight = 84
  page.drawRectangle({ x: MARGIN, y: y - boxHeight, width: PAGE_WIDTH - 2 * MARGIN, height: boxHeight, color: LIGHT_BG })
  page.drawText('VALOR ESTIMADO', { x: MARGIN + 16, y: y - 20, size: 9, font: bold, color: INDIGO })
  page.drawText(valueText, { x: MARGIN + 16, y: y - 50, size: 26, font: bold, color: INK })
  y -= boxHeight + 24

  // Nota de IVA — mesmo texto do ecrã, nunca reformulado aqui.
  const vatLines = wrapText(vatDetail, regular, 10, PAGE_WIDTH - 2 * MARGIN)
  for (const line of vatLines) {
    page.drawText(line, { x: MARGIN, y, size: 10, font: regular, color: GRAY })
    y -= 14
  }
  y -= 16

  // Aviso obrigatório
  page.drawText('O valor final será confirmado pelo profissional.', {
    x: MARGIN, y, size: 11, font: bold, color: INK,
  })
  y -= 30

  page.drawText(
    'Esta é uma estimativa inicial, não um orçamento fechado. O profissional avaliará o pedido e poderá confirmar ou ajustar o valor.',
    { x: MARGIN, y, size: 9, font: regular, color: GRAY }
  )

  // Rodapé
  page.drawText('facoporti.com', { x: MARGIN, y: 40, size: 9, font: regular, color: GRAY })

  return doc.save()
}

function wrapText(text: string, font: { widthOfTextAtSize: (t: string, s: number) => number }, size: number, maxWidth: number): string[] {
  const words = text.split(/\s+/).filter(Boolean)
  const lines: string[] = []
  let current = ''
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word
    if (font.widthOfTextAtSize(candidate, size) > maxWidth && current) {
      lines.push(current)
      current = word
    } else {
      current = candidate
    }
  }
  if (current) lines.push(current)
  return lines.length > 0 ? lines : ['—']
}
