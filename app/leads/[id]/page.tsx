'use client'

import { useEffect, useState, useTransition } from 'react'
import { ArrowLeft, Phone, MessageCircle, Copy, Check, Euro, RefreshCw, FileDown, X, ChevronLeft, ChevronRight, ImageIcon, CheckCircle2, Star, Clock, AlertTriangle, Receipt } from 'lucide-react'
import { useParams, useRouter } from 'next/navigation'
import { PROFESSIONS, getProfessionPricingType, getLeadSpecialty } from '@/lib/professions'
import ClosedValueModal from '@/components/ClosedValueModal'
import CompleteJobModal from '@/components/CompleteJobModal'
import { computeLeadCompleteness } from '@/lib/lead-completeness'
import { summarizeMedia } from '@/lib/media-summary'
import { classifyMateriais } from '@/lib/vat-pt'

// Legacy paint fields
const PAINT_LABELS: Record<string, string> = {
  q1_tipo_trabalho: 'Tipo de trabalho',
  q2_divisoes: 'Divisões',
  q3_area_m2: 'Área (m²)',
  q4_cor_escura: 'Mudança de cor',
  q5_fissuras: 'Fissuras/buracos',
  q6_mobilias: 'Móveis a mover',
  q7_primer: 'Primário',
  q8_teto: 'Pintura de teto',
  q9_prazo: 'Prazo',
  q10_orcamentos_anteriores: 'Outros orçamentos',
  q12_notas: 'Notas adicionais',
}

function formatValue(key: string, value: any): string {
  if (value === null || value === undefined || value === '') return '—'
  if (key === 'q3_area_m2' || key === 'area_m2') return `${value} m²`
  if (typeof value === 'boolean') return value ? 'Sim' : 'Não'
  return String(value)
}

const cardStyle = { background: '#0d0f1e', border: '1px solid rgba(255,255,255,0.07)' }

export default function LeadDetail() {
  const { id } = useParams()
  const router = useRouter()
  const [lead, setLead] = useState<any>(null)
  const [quote, setQuote] = useState<any>(null)
  const [review, setReview] = useState<any>(null)
  const [reviewEmailStatus, setReviewEmailStatus] = useState<any>(null)
  const [loading, setLoading] = useState(true)
  const [generating, setGenerating] = useState(false)
  const [copied, setCopied] = useState(false)
  const [quotaBlocked, setQuotaBlocked] = useState(false)
  const [showCloseModal, setShowCloseModal] = useState(false)
  const [showCompleteModal, setShowCompleteModal] = useState(false)
  const [completing, setCompleting] = useState(false)
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null)
  const [actionError, setActionError] = useState('')
  const [horasInput, setHorasInput] = useState('')
  const [settingHours, setSettingHours] = useState(false)
  // P2 (2026-09-18): "permitir ao profissional rever, alterar ou substituir
  // o valor" — o profissional pode sempre corrigir o valor à mão, calculado
  // ou não, através de /api/quote/manual (nunca sobrescrito depois por um
  // recálculo automático, ver lib/quote-guard.ts).
  const [manualValueInput, setManualValueInput] = useState('')
  const [settingManualValue, setSettingManualValue] = useState(false)
  const [, startTransition] = useTransition()

  // Calculadora de IVA do orçamento final (2026-12-23) — mão de
  // obra/materiais antes de IVA, confirmados pelo profissional; a taxa de
  // 6% só fica disponível depois de confirmar que a obra cumpre a verba
  // 2.27 (ver lib/vat-pt.ts e app/api/quote/vat). Nunca para profissionais
  // isentos (art. 53.º) — esses não mostram esta calculadora.
  const [vatMaoObraInput, setVatMaoObraInput] = useState('')
  const [vatMateriaisInput, setVatMateriaisInput] = useState('')
  const [vatVerba227, setVatVerba227] = useState(false)
  const [vatRateUnica, setVatRateUnica] = useState<6 | 23>(23)
  const [vatRateMaoObra, setVatRateMaoObra] = useState<6 | 23>(23)
  // Taxa dos materiais, acima de 20% (modo discriminado) — nunca fixada a
  // 23% pela aplicação: Informação Vinculativa n.º 21328 da AT diz que cada
  // material fica sujeito "à taxa que lhe corresponda", decidida pelo
  // profissional consoante o que está a aplicar (ver lib/vat-pt.ts).
  const [vatRateMateriais, setVatRateMateriais] = useState<6 | 23>(23)
  const [savingVat, setSavingVat] = useState(false)
  const [vatSeeded, setVatSeeded] = useState(false)

  async function loadData() {
    // Sem pré-verificação de plano aqui de propósito: um profissional em
    // trial (equivalente a Starter) ou inactive com este lead já autorizado
    // no passado têm de conseguir continuar — a única autoridade real é
    // /api/leads/open, que decide por LEAD (isLeadAuthorized), nunca por um
    // corte genérico do plano atual do profissional. Ver lib/effective-plan.ts
    // e lib/lead-authorization.ts.
    const res = await fetch('/api/leads/open', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ lead_id: id }),
    })
    if (!res.ok) {
      const { reason } = await res.json().catch(() => ({ reason: null }))
      // 'plan': nunca teve (ou já não tem) acesso pago/trial válido para
      // ABRIR este lead pela primeira vez — só aqui faz sentido mandar para
      // /upgrade. Quota/bloqueio/não encontrado mostram o ecrã já existente.
      if (reason === 'plan') {
        router.replace('/upgrade')
        return
      }
      setQuotaBlocked(true)
      setLoading(false)
      return
    }

    const { lead: leadData, quote: quoteData, review: reviewData, reviewEmailStatus: reviewEmailStatusData } = await res.json()
    setLead(leadData)
    setQuote(quoteData)
    setReview(reviewData)
    setReviewEmailStatus(reviewEmailStatusData)
    setLoading(false)
  }

  useEffect(() => { startTransition(() => { loadData() }) }, [id])

  // Preenche a calculadora de IVA com o que já estiver guardado no
  // orçamento — só uma vez por carregamento (nunca a cada render, para não
  // apagar o que o profissional está a escrever).
  useEffect(() => {
    if (quote && !vatSeeded) {
      if (quote.valor_mao_obra != null) setVatMaoObraInput(String(quote.valor_mao_obra))
      if (quote.valor_materiais != null) setVatMateriaisInput(String(quote.valor_materiais))
      if (quote.verba_227_confirmed) setVatVerba227(true)
      if (quote.vat_rate_unica) setVatRateUnica(quote.vat_rate_unica)
      if (quote.vat_rate_mao_obra) setVatRateMaoObra(quote.vat_rate_mao_obra)
      if (quote.vat_rate_materiais) setVatRateMateriais(quote.vat_rate_materiais)
      setVatSeeded(true)
    }
  }, [quote, vatSeeded])

  const vatClassification = classifyMateriais(parseFloat(vatMaoObraInput) || 0, parseFloat(vatMateriaisInput) || 0)

  async function handleConfirmVat() {
    setSavingVat(true)
    setActionError('')
    const mo = parseFloat(vatMaoObraInput) || 0
    const mat = parseFloat(vatMateriaisInput) || 0
    const classification = classifyMateriais(mo, mat)
    const mode = classification?.band === 'acima_20' ? 'discriminado' : 'taxa_unica'
    const payload: Record<string, unknown> = {
      lead_id: id,
      mode,
      valor_mao_obra: mo,
      valor_materiais: mat,
      verba_227_confirmed: vatVerba227,
    }
    if (mode === 'taxa_unica') {
      payload.rate_unica = vatRateUnica
    } else {
      payload.rate_mao_obra = vatRateMaoObra
      payload.rate_materiais = vatRateMateriais
    }
    const res = await fetch('/api/quote/vat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
    if (!res.ok) {
      const data = await res.json().catch(() => ({}))
      setActionError(data.message || data.error || 'Não foi possível confirmar o IVA.')
    }
    await loadData()
    setSavingVat(false)
  }

  async function handleGenerateQuote() {
    setGenerating(true)
    setActionError('')
    // Especialidade REALMENTE pedida pelo cliente neste lead — nunca a
    // especialidade "principal" do profissional (ver lib/professions.ts,
    // getLeadSpecialty). Um profissional com várias especialidades pode
    // receber pedidos de qualquer uma delas.
    const specialty = getLeadSpecialty(lead)
    const endpoint = specialty === 'Pintura' ? '/api/quote/generate' : '/api/quote/estimate'
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ lead_id: id }),
    })
    // Sem esta verificação, um erro do servidor deixava o botão "A calcular..."
    // terminar em silêncio, sem orçamento nenhum e sem explicação. A partir de
    // agora a rota também pode recusar de propósito (proposta já enviada/
    // aceite, ou valor editado manualmente) — nesse caso devolve uma
    // mensagem clara em vez do genérico "tente novamente".
    if (!res.ok) {
      const data = await res.json().catch(() => ({}))
      setActionError(data.message || 'Não foi possível gerar o orçamento. Tente novamente.')
    }
    await loadData()
    setGenerating(false)
  }

  // Profissões "por hora" — decisão de negócio 2026-09-16: não perguntar ao
  // cliente quantas horas o trabalho leva, o profissional indica aqui, no
  // rascunho da proposta. Calcula e atualiza valores + texto na mesma
  // operação (nunca um sem o outro — ver lib/calculator.test.ts para o bug
  // real que isto evita repetir).
  async function handleSetHours() {
    setSettingHours(true)
    setActionError('')
    const res = await fetch('/api/quote/hours', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ lead_id: id, horas: horasInput }),
    })
    if (!res.ok) {
      const { error } = await res.json().catch(() => ({ error: null }))
      setActionError(error || 'Não foi possível calcular com essas horas.')
    }
    await loadData()
    setSettingHours(false)
  }

  // P2 (2026-09-18): valor manual — substitui (ou define, se ainda não
  // houvesse nenhum) o valor da proposta, marcado como value_source:
  // 'manual' no servidor. Disponível para qualquer profissão, não só as
  // "por hora" acima.
  async function handleSetManualValue() {
    setSettingManualValue(true)
    setActionError('')
    const res = await fetch('/api/quote/manual', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ lead_id: id, valor_final: manualValueInput }),
    })
    if (!res.ok) {
      const data = await res.json().catch(() => ({}))
      setActionError(data.message || data.error || 'Não foi possível guardar o valor.')
    } else {
      setManualValueInput('')
    }
    await loadData()
    setSettingManualValue(false)
  }

  async function handleStatusChange(newStatus: string) {
    // "Fechado" exige decidir o valor final primeiro — nunca avança direto.
    if (newStatus === 'fechado') { setShowCloseModal(true); return }
    const previousStatus = lead?.status
    setLead((prev: any) => ({ ...prev, status: newStatus }))
    setActionError('')
    const res = await fetch('/api/leads/status', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ lead_id: id, status: newStatus }),
    })
    if (!res.ok) {
      setLead((prev: any) => ({ ...prev, status: previousStatus }))
      setActionError('Não foi possível mudar o estado. Tente novamente.')
    }
  }

  async function handleConfirmClose(valor: number | null) {
    setShowCloseModal(false)
    const previousStatus = lead?.status
    setLead((prev: any) => ({ ...prev, status: 'fechado' }))
    setActionError('')
    const res = await fetch('/api/leads/status', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        lead_id: id,
        status: 'fechado',
        valor_fechado: valor,
        valor_fechado_decision: valor === null ? 'nao_informar' : 'informado',
      }),
    })
    if (!res.ok) {
      setLead((prev: any) => ({ ...prev, status: previousStatus }))
      setActionError('Não foi possível fechar o pedido. Tente novamente.')
    }
  }

  // Conclusão do trabalho — sempre atrás da confirmação explícita do modal
  // (nunca disparada por um clique só, ao contrário dos outros estados).
  // Serve tanto para a 1ª conclusão como para "Reenviar pedido de opinião"
  // (mesmo endpoint, mesma proteção contra duplicados em lib/complete-lead.ts).
  async function handleConfirmComplete() {
    setCompleting(true)
    setActionError('')
    const res = await fetch('/api/leads/status', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ lead_id: id, status: 'concluido' }),
    })
    if (!res.ok) {
      setActionError('Não foi possível marcar como concluído. Tente novamente.')
    }
    setShowCompleteModal(false)
    setCompleting(false)
    await loadData()
  }

  function copyProposal() {
    if (quote?.proposal_text) {
      navigator.clipboard.writeText(quote.proposal_text)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    }
  }

  if (loading) return (
    <div className="min-h-screen flex items-center justify-center" style={{ background: '#0a0c1a' }}>
      <div className="w-8 h-8 border-4 border-indigo-900 border-t-indigo-500 rounded-full animate-spin" />
    </div>
  )

  if (quotaBlocked) return (
    <div className="min-h-screen flex items-center justify-center px-6" style={{ background: '#0a0c1a' }}>
      <div className="text-center max-w-sm">
        <div className="text-5xl mb-4">🔒</div>
        <h1 className="text-white text-xl font-bold mb-2">Limite do ciclo atingido</h1>
        <p className="text-gray-500 mb-6">Já abriste o número de pedidos do link pessoal incluídos no teu plano para este ciclo. Os pedidos já abertos continuam acessíveis normalmente.</p>
        <button onClick={() => router.push('/dashboard')}
          className="inline-block text-sm font-semibold px-6 py-3 rounded-2xl"
          style={{ background: 'rgba(99,102,241,0.15)', color: '#818cf8', border: '1px solid rgba(99,102,241,0.2)' }}>
          Voltar ao dashboard
        </button>
      </div>
    </div>
  )

  if (!lead) return (
    <div className="min-h-screen flex items-center justify-center text-gray-500" style={{ background: '#0a0c1a' }}>
      Lead não encontrado.
    </div>
  )

  const STATUSES = [
    { id: 'novo', label: 'Novo', color: '#6366f1' },
    { id: 'qualificado', label: 'Qualificado', color: '#f59e0b' },
    { id: 'visita', label: 'Visita', color: '#3b82f6' },
    { id: 'proposta', label: 'Proposta', color: '#8b5cf6' },
    { id: 'fechado', label: 'Fechado', color: '#10b981' },
    { id: 'perdido', label: 'Perdido', color: '#ef4444' },
  ]

  const specialty = getLeadSpecialty(lead)
  const isPaint = specialty === 'Pintura'

  // Build answers list: prefer metadata (new), fall back to legacy paint fields
  const metadata = lead.metadata || {}
  const hasMetadata = Object.keys(metadata).length > 0
  const answers: Array<{ label: string; value: string }> = []

  if (hasMetadata) {
    const labelMap: Record<string, string> = {
      tipo_trabalho: 'Tipo de trabalho',
      area_m2: 'Área (m²)',
      divisoes: 'Divisões / Compartimentos',
      material: 'Material',
      estado: 'Estado atual',
      prazo: 'Prazo',
      frequencia: 'Frequência',
      distancia: 'Distância',
      tipo_imovel: 'Tipo de imóvel',
      elevador: 'Elevador disponível',
      notas: 'Notas adicionais',
      // P4 (2026-09-19)
      resumo_cliente: 'Resumo do cliente (revisto por ele antes de enviar)',
      codigo_postal: 'Código postal',
      sabe_area_pintura: 'Sabia a área de parede a pintar?',
      area_paredes_pintar_m2: 'Área de parede a pintar (m², indicada diretamente)',
    }
    for (const [k, v] of Object.entries(metadata)) {
      if (!v || k === 'media_urls') continue
      const label = labelMap[k] || k.replace(/_/g, ' ')
      answers.push({ label, value: formatValue(k, v) })
    }
  } else if (isPaint) {
    for (const [key, label] of Object.entries(PAINT_LABELS)) {
      const value = lead[key]
      if (value === null || value === undefined || value === '') continue
      answers.push({ label, value: formatValue(key, value) })
    }
  }

  const canGenerate = hasMetadata || isPaint
  // Antes disto, media_urls aparecia na lista de "Respostas do Cliente" como
  // uma linha de texto com URLs em bruto separadas por vírgula (formatValue
  // não trata arrays) — nunca era mostrado como fotos/vídeo navegável.
  const mediaUrls: string[] = Array.isArray(metadata.media_urls) ? metadata.media_urls : []
  const isVideoUrl = (url: string) => /\.(mp4|mov|webm)$/i.test(url)
  // Completude do pedido — regras determinísticas (lib/lead-completeness.ts),
  // nunca IA, só para o profissional ver de relance o que este pedido já tem
  // de sólido antes de decidir avançar.
  const completeness = computeLeadCompleteness(lead)
  const mediaSummary = summarizeMedia(mediaUrls)
  const isHourlyProfession = getProfessionPricingType(specialty) === 'hourly'

  return (
    <div className="min-h-screen" style={{ background: '#0a0c1a' }}>
      {showCloseModal && (
        <ClosedValueModal onConfirm={handleConfirmClose} onCancel={() => setShowCloseModal(false)} />
      )}
      {showCompleteModal && (
        <CompleteJobModal
          onConfirm={handleConfirmComplete}
          onCancel={() => setShowCompleteModal(false)}
          submitting={completing}
          mode={lead?.status === 'concluido' ? 'resend' : 'complete'}
        />
      )}
      {lightboxIndex !== null && mediaUrls[lightboxIndex] && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ background: 'rgba(0,0,0,0.9)' }}
          onClick={() => setLightboxIndex(null)}>
          <button onClick={() => setLightboxIndex(null)}
            className="absolute top-4 right-4 text-white/70 hover:text-white p-2 rounded-full"
            style={{ background: 'rgba(255,255,255,0.1)' }}>
            <X size={20} />
          </button>
          {lightboxIndex > 0 && (
            <button onClick={e => { e.stopPropagation(); setLightboxIndex(i => (i as number) - 1) }}
              className="absolute left-4 text-white/70 hover:text-white p-2 rounded-full"
              style={{ background: 'rgba(255,255,255,0.1)' }}>
              <ChevronLeft size={22} />
            </button>
          )}
          {lightboxIndex < mediaUrls.length - 1 && (
            <button onClick={e => { e.stopPropagation(); setLightboxIndex(i => (i as number) + 1) }}
              className="absolute right-4 text-white/70 hover:text-white p-2 rounded-full"
              style={{ background: 'rgba(255,255,255,0.1)' }}>
              <ChevronRight size={22} />
            </button>
          )}
          <div onClick={e => e.stopPropagation()}>
            {isVideoUrl(mediaUrls[lightboxIndex])
              ? <video src={mediaUrls[lightboxIndex]} controls autoPlay className="max-w-full rounded-xl" style={{ maxHeight: '85vh' }} />
              : <img src={mediaUrls[lightboxIndex]} alt="" className="max-w-full rounded-xl object-contain" style={{ maxHeight: '85vh' }} />}
          </div>
        </div>
      )}
      {/* Header */}
      <div style={{ background: '#0d0f1e', borderBottom: '1px solid rgba(255,255,255,0.06)' }}>
        <div className="max-w-2xl mx-auto px-6 py-4 flex items-center gap-4">
          <button onClick={() => router.push('/dashboard')} className="text-gray-500 hover:text-white transition-colors">
            <ArrowLeft size={20} />
          </button>
          <div className="flex-1">
            <h1 className="text-lg font-black text-white">{lead.name || 'Sem nome'}</h1>
            <p className="text-gray-500 text-xs flex items-center gap-1">
              <Phone size={11} /> {lead.phone} · {new Date(lead.created_at).toLocaleDateString('pt-PT')}
              {specialty && <span className="ml-1 text-indigo-400">· {PROFESSIONS[specialty]?.label || specialty}</span>}
            </p>
          </div>
          <a
            href={`https://wa.me/${lead.phone?.replace(/\D/g, '')}`}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-2 text-black font-bold text-sm px-4 py-2 rounded-xl"
            style={{ background: '#25d366' }}
          >
            <MessageCircle size={15} /> WhatsApp
          </a>
        </div>
      </div>

      <div className="max-w-2xl mx-auto p-6 space-y-5">

        {actionError && (
          <div className="rounded-2xl p-4 flex items-center justify-between gap-2"
            style={{ background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.2)' }}>
            <span className="text-sm" style={{ color: '#f87171' }}>{actionError}</span>
            <button onClick={() => setActionError('')} className="text-gray-500 hover:text-white transition-colors flex-shrink-0">
              <X size={16} />
            </button>
          </div>
        )}

        {/* Status */}
        <div className="rounded-2xl p-5" style={cardStyle}>
          <h2 className="text-sm font-bold text-gray-400 mb-3">Estado do Lead</h2>
          <div className="flex flex-wrap gap-2">
            {STATUSES.map(s => (
              <button
                key={s.id}
                onClick={() => handleStatusChange(s.id)}
                className="px-3 py-1.5 rounded-xl text-sm font-semibold transition-all"
                style={lead.status === s.id
                  ? { background: s.color, color: '#000' }
                  : { background: 'rgba(255,255,255,0.04)', color: '#9ca3af' }}
              >
                {s.label}
              </button>
            ))}
          </div>
        </div>

        {/* Conclusão do trabalho + opinião do cliente — dois factos sempre
            mostrados separados: "concluído pelo profissional" nunca é
            apresentado como se fosse a confirmação/resposta do cliente. */}
        <div className="rounded-2xl p-5" style={cardStyle}>
          <h2 className="text-sm font-bold text-gray-400 mb-3">Conclusão do trabalho</h2>
          {lead.status !== 'concluido' ? (
            <button
              onClick={() => setShowCompleteModal(true)}
              className="w-full flex items-center justify-center gap-2 py-3 rounded-xl font-bold text-sm text-white transition-all"
              style={{ background: 'linear-gradient(135deg, #34d399, #059669)' }}
            >
              <CheckCircle2 size={16} /> Marcar como concluído
            </button>
          ) : (
            <div className="space-y-3">
              <div className="flex items-center gap-2 text-sm" style={{ color: '#34d399' }}>
                <CheckCircle2 size={15} />
                <span>Concluído por ti em {lead.concluido_at ? new Date(lead.concluido_at).toLocaleString('pt-PT', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—'}</span>
              </div>

              {/* Opinião do cliente — estado independente da conclusão acima */}
              <div className="rounded-xl p-4" style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.06)' }}>
                {review ? (
                  <div>
                    <div className="flex items-center gap-1 mb-1.5">
                      {[1, 2, 3, 4, 5].map(n => (
                        <Star key={n} size={14} fill={review.rating >= n ? '#fbbf24' : 'none'} className={review.rating >= n ? 'text-amber-400' : 'text-gray-700'} />
                      ))}
                      <span className="text-xs text-gray-500 ml-1">Opinião recebida · {new Date(review.created_at).toLocaleDateString('pt-PT')}</span>
                    </div>
                    {review.comment && <p className="text-sm text-gray-300 italic">&quot;{review.comment}&quot;</p>}
                    <p className="text-xs text-gray-600 mt-1">— {review.client_name}</p>
                  </div>
                ) : (
                  <div className="flex items-center justify-between gap-3 flex-wrap">
                    <div className="flex items-center gap-2 text-sm text-gray-400">
                      <Clock size={14} />
                      <span>Ainda sem opinião do cliente</span>
                    </div>
                    {reviewEmailStatus?.status === 'failed' && (
                      <span className="flex items-center gap-1 text-xs" style={{ color: '#f87171' }}>
                        <AlertTriangle size={12} /> Falha ao enviar o pedido
                      </span>
                    )}
                    {reviewEmailStatus?.status === 'skipped' && reviewEmailStatus?.reason === 'no_email' && (
                      <span className="flex items-center gap-1 text-xs" style={{ color: '#f59e0b' }}>
                        <AlertTriangle size={12} /> Cliente sem email — não foi possível enviar
                      </span>
                    )}
                    <button
                      onClick={() => setShowCompleteModal(true)}
                      className="text-xs font-bold px-3 py-1.5 rounded-lg transition-colors"
                      style={{ background: 'rgba(99,102,241,0.15)', color: '#818cf8' }}
                    >
                      Reenviar pedido de opinião
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Completude do pedido — só aparece quando falta algo, nunca bloqueia nada */}
        {completeness.missingCount > 0 && (
          <div className="rounded-2xl p-5" style={cardStyle}>
            <h2 className="text-sm font-bold text-gray-400 mb-3">Informação do pedido</h2>
            <div className="space-y-2">
              {completeness.checks.map(c => (
                <div key={c.key} className="flex items-center gap-2 text-sm">
                  <span style={{ color: c.met ? '#34d399' : '#f59e0b' }}>{c.met ? '✓' : '○'}</span>
                  <span className={c.met ? 'text-gray-400' : 'text-gray-300'}>{c.label}</span>
                </div>
              ))}
            </div>
            <p className="text-xs text-gray-600 mt-3">
              Pedido ainda pouco detalhado nalguns pontos — pode valer a pena confirmar com o cliente antes de orçamentar.
            </p>
          </div>
        )}

        {/* Fotos e vídeos enviados pelo cliente */}
        {mediaUrls.length > 0 && (
          <div className="rounded-2xl p-5" style={cardStyle}>
            <h2 className="text-sm font-bold text-gray-400 mb-1 flex items-center gap-2">
              <ImageIcon size={15} />
              Fotos e vídeos do cliente
              {' — '}
              {[
                mediaSummary.photoCount > 0 ? `${mediaSummary.photoCount} foto${mediaSummary.photoCount === 1 ? '' : 's'}` : null,
                mediaSummary.videoCount > 0 ? `${mediaSummary.videoCount} vídeo${mediaSummary.videoCount === 1 ? '' : 's'}` : null,
              ].filter(Boolean).join(', ')}
            </h2>
            <p className="text-xs text-gray-600 mb-4">Contagem automática — a avaliação do que está nas imagens continua a ser sua.</p>
            <div className="grid grid-cols-3 gap-2">
              {mediaUrls.map((url, idx) => (
                <button key={url} onClick={() => setLightboxIndex(idx)}
                  className="relative aspect-square rounded-xl overflow-hidden transition-transform hover:scale-[1.02]"
                  style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.08)' }}>
                  {isVideoUrl(url)
                    ? <video src={url} className="w-full h-full object-cover" />
                    : <img src={url} alt="" className="w-full h-full object-cover" />}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Respostas */}
        {answers.length > 0 && (
          <div className="rounded-2xl p-5" style={cardStyle}>
            <h2 className="text-sm font-bold text-gray-400 mb-4">Respostas do Cliente</h2>
            <div className="space-y-0">
              {answers.map(({ label, value }) => (
                <div key={label} className="flex justify-between items-start gap-4 py-2.5 border-b last:border-0"
                  style={{ borderColor: 'rgba(255,255,255,0.05)' }}>
                  <span className="text-gray-500 text-sm">{label}</span>
                  <span className="text-white text-sm font-medium text-right max-w-[60%]">{value}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Horas estimadas — só profissões "por hora" (o cliente nunca é
            perguntado sobre isto; quem estima é o profissional) */}
        {isHourlyProfession && (
          <div className="rounded-2xl p-5" style={cardStyle}>
            <h2 className="text-sm font-bold text-gray-400 mb-3">Horas estimadas para este trabalho</h2>
            <p className="text-xs text-gray-600 mb-3">
              O cliente não foi perguntado sobre duração — indica aqui quantas horas estimas, para calcular preço por hora × horas (respeitando o teu valor mínimo).
            </p>
            <div className="flex items-center gap-3">
              <input
                type="number"
                min="0"
                step="0.5"
                value={horasInput}
                onChange={e => setHorasInput(e.target.value)}
                placeholder="ex: 3"
                className="w-28 rounded-xl px-4 py-2.5 text-white text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
                style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)' }}
              />
              <span className="text-gray-500 text-sm">horas</span>
              <button
                onClick={handleSetHours}
                disabled={settingHours || !horasInput}
                className="font-bold px-4 py-2.5 rounded-xl text-sm text-white transition-all"
                style={{ background: 'linear-gradient(135deg, #6366f1, #8b5cf6)', opacity: settingHours || !horasInput ? 0.6 : 1 }}
              >
                {settingHours ? 'A calcular...' : 'Calcular proposta'}
              </button>
            </div>
            {quote?.horas_estimadas != null && (
              <p className="text-xs text-gray-600 mt-3">Última estimativa: {quote.horas_estimadas}h → €{quote.valor_final}</p>
            )}
          </div>
        )}

        {/* Calculadora de IVA do orçamento final (2026-12-23) — nunca para
            contas isentas (art. 53.º, facto da conta toda, mostrado como
            badge) nem antes de o profissional escolher o enquadramento em
            /config (vat_regime null): nesse caso só aparece o aviso para
            não presumir isenção nem tributação. */}
        {lead.professionals?.vat_regime === 'isento_art53' && (
          <div className="rounded-2xl p-5 flex items-center gap-3" style={cardStyle}>
            <Receipt size={18} className="text-emerald-400 flex-shrink-0" />
            <div>
              <p className="text-sm font-bold text-white">Isento de IVA</p>
              <p className="text-xs text-gray-500">Artigo 53.º do CIVA — nada a calcular neste orçamento.</p>
            </div>
          </div>
        )}

        {!lead.professionals?.vat_regime && (
          <div className="rounded-2xl p-5" style={cardStyle}>
            <h2 className="text-sm font-bold text-gray-400 mb-2 flex items-center gap-2"><Receipt size={14} /> IVA</h2>
            <p className="text-xs text-gray-500">
              Ainda não configuraste o teu enquadramento de IVA.{' '}
              <a href="/config" className="font-semibold" style={{ color: '#818cf8' }}>Configura em Configurações</a> para a calculadora aparecer aqui.
            </p>
          </div>
        )}

        {lead.professionals?.vat_regime === 'tributavel' && (
          <div className="rounded-2xl p-5" style={cardStyle}>
            <h2 className="text-sm font-bold text-gray-400 mb-3 flex items-center gap-2"><Receipt size={14} /> Calculadora de IVA — orçamento final</h2>
            <p className="text-xs text-gray-600 mb-4">
              Indica a mão de obra e os materiais incorporados que fornece, antes de IVA. O cliente nunca é questionado sobre isto.
            </p>

            <div className="grid grid-cols-2 gap-3 mb-3">
              <div>
                <label className="text-xs font-semibold text-gray-500 mb-1.5 block uppercase tracking-wide">Mão de obra</label>
                <input type="number" min="0" step="1" value={vatMaoObraInput} onChange={e => setVatMaoObraInput(e.target.value)}
                  placeholder="ex: 800" className="w-full rounded-xl px-4 py-2.5 text-white text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
                  style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)' }} />
              </div>
              <div>
                <label className="text-xs font-semibold text-gray-500 mb-1.5 block uppercase tracking-wide">Materiais incorporados</label>
                <input type="number" min="0" step="1" value={vatMateriaisInput} onChange={e => setVatMateriaisInput(e.target.value)}
                  placeholder="ex: 200" className="w-full rounded-xl px-4 py-2.5 text-white text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
                  style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)' }} />
              </div>
            </div>

            {vatClassification && (
              <p className="text-xs mb-3" style={{ color: vatClassification.band === 'acima_20' ? '#fbbf24' : '#34d399' }}>
                Materiais: {vatClassification.pct.toFixed(1)}% do total antes de IVA —{' '}
                {vatClassification.band === 'ate_20'
                  ? 'até 20%, pode aplicar uma taxa única à totalidade, se a obra cumprir a verba 2.27.'
                  : 'acima de 20%, tem de discriminar mão de obra e materiais com taxas diferentes (materiais vão sempre a 23%).'}
              </p>
            )}

            <label className="flex items-center gap-2 mb-4 cursor-pointer select-none">
              <input type="checkbox" checked={vatVerba227} onChange={e => setVatVerba227(e.target.checked)}
                className="w-4 h-4 rounded" />
              <span className="text-xs text-gray-400">Confirmo que esta obra cumpre as condições da verba 2.27 da Lista I do CIVA (ex: conservação/reabilitação de imóvel habitacional, não é construção nova)</span>
            </label>

            {(!vatClassification || vatClassification.band === 'ate_20') ? (
              <div className="flex gap-2 mb-4">
                {([23, 6] as const).map(rate => (
                  <button key={rate} onClick={() => setVatRateUnica(rate)}
                    disabled={rate === 6 && !vatVerba227}
                    className="flex-1 px-3 py-2.5 rounded-xl text-sm font-bold transition-all disabled:opacity-30"
                    style={vatRateUnica === rate
                      ? { background: 'linear-gradient(135deg, #6366f1, #8b5cf6)', color: 'white' }
                      : { background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)', color: '#9ca3af' }}>
                    Taxa única {rate}%
                  </button>
                ))}
              </div>
            ) : (
              <div className="space-y-2 mb-4">
                <div className="flex gap-2 items-center">
                  <span className="text-xs text-gray-500 w-24 flex-shrink-0">Mão de obra:</span>
                  {([23, 6] as const).map(rate => (
                    <button key={rate} onClick={() => setVatRateMaoObra(rate)}
                      disabled={rate === 6 && !vatVerba227}
                      className="px-3 py-2 rounded-xl text-sm font-bold transition-all disabled:opacity-30"
                      style={vatRateMaoObra === rate
                        ? { background: 'linear-gradient(135deg, #6366f1, #8b5cf6)', color: 'white' }
                        : { background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)', color: '#9ca3af' }}>
                      {rate}%
                    </button>
                  ))}
                </div>
                <div className="flex gap-2 items-center">
                  <span className="text-xs text-gray-500 w-24 flex-shrink-0">Materiais:</span>
                  {([23, 6] as const).map(rate => (
                    <button key={rate} onClick={() => setVatRateMateriais(rate)}
                      disabled={rate === 6 && !vatVerba227}
                      className="px-3 py-2 rounded-xl text-sm font-bold transition-all disabled:opacity-30"
                      style={vatRateMateriais === rate
                        ? { background: 'linear-gradient(135deg, #6366f1, #8b5cf6)', color: 'white' }
                        : { background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)', color: '#9ca3af' }}>
                      {rate}%
                    </button>
                  ))}
                </div>
                <p className="text-xs text-gray-600">Cada material fica sujeito à taxa que lhe corresponder — não é sempre 23%, decide consoante o que está a aplicar.</p>
              </div>
            )}

            <button onClick={handleConfirmVat} disabled={savingVat || !vatClassification}
              className="w-full flex items-center justify-center gap-2 py-3 rounded-xl font-bold text-sm text-white transition-all"
              style={{ background: 'linear-gradient(135deg, #6366f1, #8b5cf6)', opacity: savingVat || !vatClassification ? 0.6 : 1 }}>
              {savingVat ? 'A guardar...' : 'Confirmar enquadramento de IVA'}
            </button>

            {quote?.vat_confirmed_at && (
              <div className="mt-4 pt-4 text-sm" style={{ borderTop: '1px solid rgba(255,255,255,0.06)' }}>
                <p className="text-gray-400">
                  Subtotal: €{(quote.valor_mao_obra ?? 0) + (quote.valor_materiais ?? 0)} ·{' '}
                  {quote.vat_final_mode === 'taxa_unica'
                    ? `IVA (${quote.vat_rate_unica}%)`
                    : `IVA mão de obra (${quote.vat_rate_mao_obra}%) + materiais (${quote.vat_rate_materiais}%)`}
                </p>
              </div>
            )}
          </div>
        )}

        {/* Orçamento */}
        {quote ? (
          <div className="rounded-2xl p-5" style={cardStyle}>
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-sm font-bold text-gray-400">Orçamento Gerado</h2>
              <div className="flex items-center gap-2">
                {quote.valor_final != null && (
                  <a
                    href={`/quotes/${quote.id}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-1.5 text-xs font-bold px-3 py-1.5 rounded-lg transition-colors"
                    style={{ background: 'rgba(99,102,241,0.15)', color: '#818cf8', border: '1px solid rgba(99,102,241,0.2)' }}
                  >
                    <FileDown size={12} /> Descarregar PDF
                  </a>
                )}
                <button
                  onClick={handleGenerateQuote}
                  disabled={generating}
                  className="flex items-center gap-1 text-xs text-gray-500 hover:text-white transition-colors"
                >
                  <RefreshCw size={12} className={generating ? 'animate-spin' : ''} /> Recalcular
                </button>
              </div>
            </div>

            {quote.valor_final == null ? (
              // Sem preço do profissional para esta profissão/subserviço e
              // sem referência elegível — nunca inventar um intervalo
              // genérico (ver diagnóstico do fallback 100€–500€ removido).
              <div className="rounded-xl p-4" style={{ background: 'rgba(251,191,36,0.08)', border: '1px solid rgba(251,191,36,0.2)' }}>
                <p className="text-sm font-semibold" style={{ color: '#fbbf24' }}>Estimativa indisponível</p>
                <p className="text-xs text-gray-400 mt-1">Avalie o pedido e indique o seu preço diretamente ao cliente. Configure um preço para esta especialidade em /config para passar a ter uma estimativa automática.</p>
              </div>
            ) : (
              <>
                <div className="flex items-baseline gap-1 mb-4">
                  <Euro size={18} className="text-emerald-400 mb-0.5" />
                  <span className="text-3xl font-black text-emerald-400">{quote.valor_min}–{quote.valor_max}</span>
                </div>

                <div className="grid grid-cols-3 gap-3 mb-4">
                  {[
                    { label: 'Mínimo', value: quote.valor_min, color: '#34d399' },
                    { label: 'Estimado', value: quote.valor_final, color: '#818cf8' },
                    { label: 'Máximo', value: quote.valor_max, color: '#fbbf24' },
                  ].map(item => (
                    <div key={item.label} className="rounded-xl p-3 text-center" style={{ background: 'rgba(255,255,255,0.03)' }}>
                      <div className="text-lg font-bold" style={{ color: item.color }}>€{item.value}</div>
                      <div className="text-xs text-gray-500">{item.label}</div>
                    </div>
                  ))}
                </div>
              </>
            )}

            {/* P2 (2026-09-18): o profissional pode sempre rever, corrigir ou
                substituir o valor à mão — calculado ou não, disponível ou
                não. Fica marcado como manual, nenhum recálculo automático o
                sobrescreve depois (lib/quote-guard.ts). */}
            <div className="mt-4 pt-4" style={{ borderTop: '1px solid rgba(255,255,255,0.06)' }}>
              <p className="text-xs text-gray-500 mb-2">Definir/corrigir o valor manualmente</p>
              <div className="flex items-center gap-3">
                <input
                  type="number"
                  min="0"
                  step="1"
                  value={manualValueInput}
                  onChange={e => setManualValueInput(e.target.value)}
                  placeholder={quote.valor_final != null ? String(quote.valor_final) : 'ex: 350'}
                  className="w-32 rounded-xl px-4 py-2.5 text-white text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
                  style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)' }}
                />
                <span className="text-gray-500 text-sm">€</span>
                <button
                  onClick={handleSetManualValue}
                  disabled={settingManualValue || !manualValueInput}
                  className="font-bold px-4 py-2.5 rounded-xl text-sm text-white transition-all"
                  style={{ background: 'linear-gradient(135deg, #6366f1, #8b5cf6)', opacity: settingManualValue || !manualValueInput ? 0.6 : 1 }}
                >
                  {settingManualValue ? 'A guardar...' : 'Guardar valor'}
                </button>
              </div>
            </div>

            {quote.proposal_text && (
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs text-gray-500 font-semibold tracking-wide">PROPOSTA</span>
                  <button
                    onClick={copyProposal}
                    className="flex items-center gap-1 text-xs font-semibold px-3 py-1.5 rounded-lg transition-all"
                    style={copied
                      ? { background: 'rgba(52,211,153,0.15)', color: '#34d399' }
                      : { background: 'rgba(255,255,255,0.05)', color: '#9ca3af' }}
                  >
                    {copied ? <Check size={12} /> : <Copy size={12} />}
                    {copied ? 'Copiado!' : 'Copiar'}
                  </button>
                </div>
                <pre className="rounded-xl p-4 text-xs text-gray-300 whitespace-pre-wrap font-sans leading-relaxed max-h-64 overflow-y-auto"
                  style={{ background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.05)' }}>
                  {quote.proposal_text}
                </pre>
                <a
                  href={`https://wa.me/${lead.phone?.replace(/\D/g, '')}?text=${encodeURIComponent(quote.proposal_text)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-center gap-2 w-full mt-3 text-black font-bold py-3 rounded-xl text-sm transition-all"
                  style={{ background: '#25d366' }}
                >
                  <MessageCircle size={16} /> Enviar Proposta via WhatsApp
                </a>
              </div>
            )}
          </div>
        ) : (
          <div className="rounded-2xl p-6 text-center" style={cardStyle}>
            <p className="text-gray-500 text-sm mb-4">
              Ainda sem orçamento gerado para este lead.
            </p>
            {canGenerate && (
              <button
                onClick={handleGenerateQuote}
                disabled={generating}
                className="font-bold px-6 py-3 rounded-xl text-sm text-white transition-all"
                style={{ background: 'linear-gradient(135deg, #6366f1, #8b5cf6)', opacity: generating ? 0.6 : 1 }}
              >
                {generating ? 'A calcular...' : 'Gerar Orçamento'}
              </button>
            )}
            {/* P2 (2026-09-18): mesmo sem cálculo automático, o profissional
                pode indicar logo um valor próprio. */}
            <div className="flex items-center justify-center gap-3 mt-4">
              <input
                type="number"
                min="0"
                step="1"
                value={manualValueInput}
                onChange={e => setManualValueInput(e.target.value)}
                placeholder="ex: 350"
                className="w-32 rounded-xl px-4 py-2.5 text-white text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
                style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)' }}
              />
              <span className="text-gray-500 text-sm">€</span>
              <button
                onClick={handleSetManualValue}
                disabled={settingManualValue || !manualValueInput}
                className="font-bold px-4 py-2.5 rounded-xl text-sm text-white transition-all"
                style={{ background: 'rgba(255,255,255,0.08)', opacity: settingManualValue || !manualValueInput ? 0.6 : 1 }}
              >
                {settingManualValue ? 'A guardar...' : 'Definir valor manual'}
              </button>
            </div>
          </div>
        )}

      </div>
    </div>
  )
}
