'use client'

import { useEffect, useRef, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { useParams } from 'next/navigation'
import Link from 'next/link'
import { MessageCircle, ChevronRight, ChevronLeft, Star, MapPin, Briefcase, Camera, X, Loader2, Play, Mic, Square, UserPlus, Mail, Phone, CheckCircle } from 'lucide-react'
import { getProfession, PROFESSIONS, mapAnswersToLeadFields, matchesShowIf, generateAnswersSummary, formatCodigoPostal, type Question, type ProfessionConfig } from '@/lib/professions'
import { track, currentCampaignContext } from '@/lib/track-client'
import { estimatePriceRange, PUBLIC_ESTIMATE_MAX_MARGIN, PUBLIC_ESTIMATE_ENABLED } from '@/lib/quote-estimate'
import { useDictation } from '@/lib/useDictation'
import { computeEffectiveAvailability } from '@/lib/professional-availability'

function AvailabilityBadge({ prof }: { prof: { availability_status?: string | null; available_from?: string | null; accepting_leads?: boolean | null } }) {
  const availability = computeEffectiveAvailability(prof)
  if (availability === 'disponivel') return null
  const isParcial = availability === 'parcial'
  const label = isParcial
    ? 'Disponibilidade limitada'
    : `Indisponível${prof.available_from ? ` até ${new Date(prof.available_from + 'T00:00:00').toLocaleDateString('pt-PT', { day: '2-digit', month: 'short' })}` : ''}`
  return (
    <span className="flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-lg"
      style={isParcial ? { background: 'rgba(251,191,36,0.15)', color: '#fbbf24' } : { background: 'rgba(248,113,113,0.15)', color: '#f87171' }}>
      {label}
    </span>
  )
}

// Pedido de avaliação por um visitante do perfil público (sem login) —
// nunca publica nada sozinho: cria só um pedido em estado 'requested', que
// o profissional tem de confirmar em /perfil antes de qualquer link ser
// enviado (ver app/api/review-invites/request/route.ts). Mesmo padrão
// visual do InviteReviewModal em app/perfil/page.tsx, adaptado a quem
// preenche é o próprio cliente, não o profissional.
function RequestReviewModal({ professionalId, professionalName, onClose }: { professionalId: string; professionalName: string; onClose: () => void }) {
  const [channel, setChannel] = useState<'email' | 'whatsapp'>('whatsapp')
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState(false)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setSaving(true)
    setError('')
    try {
      const res = await fetch('/api/review-invites/request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          professional_id: professionalId,
          client_name: name,
          channel,
          client_email: channel === 'email' ? email : undefined,
          client_phone: channel === 'whatsapp' ? phone : undefined,
        }),
      })
      const json = await res.json()
      if (!res.ok) {
        setError(json.error || 'Não foi possível enviar o pedido.')
        setSaving(false)
        return
      }
      setDone(true)
    } catch {
      setError('Não foi possível enviar o pedido. Tenta novamente.')
      setSaving(false)
    }
  }

  const inputClass = "w-full rounded-xl px-4 py-3 text-sm text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
  const inputStyle = { background: '#0d0f1a', border: '1px solid rgba(255,255,255,0.08)' }

  return (
    <div className="fixed inset-0 flex items-end sm:items-center justify-center z-50 p-0 sm:p-4"
      style={{ background: 'rgba(0,0,0,0.7)', backdropFilter: 'blur(8px)' }}>
      <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl"
        style={{ background: '#13152a', border: '1px solid rgba(255,255,255,0.08)' }}>
        <div className="flex items-center justify-between p-6" style={{ borderBottom: '1px solid rgba(255,255,255,0.06)' }}>
          <div>
            <h2 className="font-black text-xl text-white">Avaliar {professionalName}</h2>
            <p className="text-sm text-gray-500">Foste cliente? Deixa a tua opinião</p>
          </div>
          <button onClick={onClose} className="text-gray-500 hover:text-white transition-colors p-2 rounded-xl" style={{ background: 'rgba(255,255,255,0.06)' }}>
            <X size={18} />
          </button>
        </div>

        {done ? (
          <div className="p-6 space-y-4 text-center">
            <CheckCircle size={40} className="mx-auto text-emerald-400" />
            <p className="text-sm text-gray-300 leading-relaxed">
              Pedido enviado a <strong className="text-white">{professionalName}</strong>. Quando confirmar que foste cliente, vais receber um link para avaliar por {channel === 'email' ? 'email' : 'WhatsApp'}.
            </p>
            <button onClick={onClose}
              className="w-full font-bold py-3 rounded-xl text-sm text-white transition-all"
              style={{ background: 'rgba(255,255,255,0.08)' }}>
              Fechar
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="p-6 space-y-4">
            <p className="text-sm text-gray-400 leading-relaxed">
              O teu pedido só fica visível para <strong className="text-white">{professionalName}</strong> confirmar que foste mesmo cliente — só depois disso é enviado um link para avaliares.
            </p>

            <div className="flex rounded-xl overflow-hidden" style={{ border: '1px solid rgba(255,255,255,0.08)' }}>
              <button type="button" onClick={() => setChannel('whatsapp')}
                className="flex-1 flex items-center justify-center gap-1.5 py-2.5 text-xs font-bold transition-colors"
                style={channel === 'whatsapp' ? { background: 'rgba(37,211,102,0.15)', color: '#25d366' } : { color: '#64748b' }}>
                <Phone size={13} /> WhatsApp
              </button>
              <button type="button" onClick={() => setChannel('email')}
                className="flex-1 flex items-center justify-center gap-1.5 py-2.5 text-xs font-bold transition-colors"
                style={channel === 'email' ? { background: 'rgba(99,102,241,0.2)', color: '#818cf8' } : { color: '#64748b' }}>
                <Mail size={13} /> Email
              </button>
            </div>

            <div>
              <label className="text-xs font-semibold text-gray-500 mb-1.5 block uppercase tracking-wide">O teu nome</label>
              <input required value={name} onChange={e => setName(e.target.value)} placeholder="Maria Santos" className={inputClass} style={inputStyle} />
            </div>
            {channel === 'email' ? (
              <div>
                <label className="text-xs font-semibold text-gray-500 mb-1.5 block uppercase tracking-wide">O teu email</label>
                <input required type="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="maria@exemplo.com" className={inputClass} style={inputStyle} />
              </div>
            ) : (
              <div>
                <label className="text-xs font-semibold text-gray-500 mb-1.5 block uppercase tracking-wide">O teu telemóvel</label>
                <input required type="tel" value={phone} onChange={e => setPhone(e.target.value)} placeholder="351 912 345 678" className={inputClass} style={inputStyle} />
              </div>
            )}
            {error && <p className="text-red-400 text-xs">{error}</p>}
            <button type="submit" disabled={saving}
              className="w-full font-bold py-3.5 rounded-xl text-sm text-white transition-all flex items-center justify-center gap-2"
              style={{ background: 'linear-gradient(135deg, #c9a84c, #e0bf6a)', color: '#000', opacity: saving ? 0.7 : 1 }}>
              {saving ? <Loader2 size={16} className="animate-spin" /> : <Star size={16} />}
              {saving ? 'A enviar...' : 'Pedir para avaliar'}
            </button>
          </form>
        )}
      </div>
    </div>
  )
}

// Estrelas + lista de avaliações — mostrado no ecrã de escolha de
// especialidade (quando há mais de uma) e no perfil completo, para quem
// tem só uma especialidade não deixar de ver isto antes de pedir orçamento.
type PublicReview = { id: string; rating: number; comment: string | null; client_name: string; source: string }

function PublicReviewsSummary({ reviews, avgRating, onAvaliar }: { reviews: PublicReview[]; avgRating: number; onAvaliar: () => void }) {
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        {reviews.length > 0 ? (
          <span className="flex items-center gap-1.5 text-sm font-bold text-amber-400">
            <Star size={14} fill="currentColor" />
            {avgRating.toFixed(1)}
            <span className="text-gray-500 font-normal text-xs">({reviews.length} avaliações)</span>
          </span>
        ) : (
          <span className="text-xs text-gray-600">Ainda sem avaliações</span>
        )}
        <button onClick={onAvaliar}
          className="flex items-center gap-1.5 text-xs font-bold px-3 py-2 rounded-xl flex-shrink-0"
          style={{ background: 'rgba(201,168,76,0.15)', color: '#c9a84c' }}>
          <Star size={12} /> Avaliar
        </button>
      </div>
      {reviews.length > 0 && (
        <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
          {reviews.slice(0, 5).map(r => (
            <div key={r.id} className="p-3 rounded-xl text-left"
              style={{ background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.05)' }}>
              <div className="flex gap-0.5 mb-1">
                {[1, 2, 3, 4, 5].map(n => (
                  <Star key={n} size={11} fill={n <= r.rating ? '#fbbf24' : 'none'}
                    className={n <= r.rating ? 'text-amber-400' : 'text-gray-700'} />
                ))}
              </div>
              {r.comment && <p className="text-xs text-gray-300 leading-relaxed">{r.comment}</p>}
              <div className="flex items-center gap-2 mt-1">
                <p className="text-xs text-gray-500 font-semibold">— {r.client_name}</p>
                {r.source === 'convidado' && (
                  <span className="text-xs font-bold px-2 py-0.5 rounded-full flex items-center gap-1"
                    style={{ background: 'rgba(201,168,76,0.15)', color: '#c9a84c' }}>
                    <UserPlus size={9} /> Convidado
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

export default function ProfessionalPublicPage() {
  const { slug } = useParams()
  const source = typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('ref') === 'marketplace' ? 'marketplace' : 'pessoal'
  const [professional, setProfessional] = useState<any>(null)
  const [profession, setProfession] = useState<ProfessionConfig | null>(null)
  const [portfolio, setPortfolio] = useState<any[]>([])
  const [reviews, setReviews] = useState<any[]>([])
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null)
  const touchStartX = useRef<number | null>(null)
  const requestStartedTracked = useRef(false)
  // P0 (2026-09-18): chave de idempotência da submissão — gerada uma única
  // vez (na primeira tentativa) e reutilizada em qualquer nova tentativa
  // (duplo clique, retry depois de "Não foi possível enviar o pedido").
  // Nunca regenerada durante a mesma visita, para que o servidor consiga
  // reconhecer "isto é a mesma submissão outra vez" e nunca criar um
  // segundo lead — ver app/api/leads/public/route.ts.
  const idempotencyKeyRef = useRef<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [step, setStep] = useState(0)
  const [answers, setAnswers] = useState<Record<string, any>>({})
  const [mediaUrls, setMediaUrls] = useState<string[]>([])
  // P4 (2026-09-19): resumo final automático e editável (lib/professions.ts,
  // generateAnswersSummary), gerado só na primeira vez que se chega ao
  // passo de resumo — ver isResumoStep abaixo.
  const [resumo, setResumo] = useState('')
  const [resumoInitialized, setResumoInitialized] = useState(false)
  const [codigoPostal, setCodigoPostal] = useState('')
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [email, setEmail] = useState('')
  const [marketingOptIn, setMarketingOptIn] = useState(false)
  const [submitted, setSubmitted] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [submitError, setSubmitError] = useState('')
  // Estimativa inicial em PDF — exclusiva do link pessoal de um profissional
  // Pro (decisão de negócio, 2026-12-23; ver app/api/leads/initial-estimate).
  // 'idle' nunca chega a aparecer no ecrã de confirmação: ou nem se chama
  // (lead do marketplace) ou passa logo a 'loading' em handleSubmit.
  const [estimateState, setEstimateState] = useState<'idle' | 'loading' | 'ready' | 'unavailable' | 'error'>('idle')
  const [estimateData, setEstimateData] = useState<any>(null)
  const createdLeadIdRef = useRef<string | null>(null)
  const [selectedSpecialty, setSelectedSpecialty] = useState<string | null>(null)
  const [showAvaliarModal, setShowAvaliarModal] = useState(false)

  async function loadSpecialtyConfig(spec: string) {
    if (PROFESSIONS[spec]) {
      setProfession(getProfession(spec))
    } else {
      const { data: row } = await supabase.from('profession_configs').select('config').eq('specialty', spec).maybeSingle()
      if (row?.config) {
        setProfession(row.config as ProfessionConfig)
      } else {
        fetch('/api/professions/generate', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ specialty: spec }) })
          .then(r => r.json()).then(({ config }) => { if (config) setProfession(config) }).catch(() => {})
        setProfession(getProfession(spec))
      }
    }
    setLoading(false)
  }

  useEffect(() => {
    supabase
      .from('professionals')
      .select('*')
      .eq('slug', slug)
      .eq('active', true)
      .maybeSingle()
      .then(async ({ data: prof }) => {
        if (!prof) { setLoading(false); return }
        setProfessional(prof)
        track({ event_type: 'page_view', path: '/p/[slug]', professional_slug: String(slug), source })
        const [{ data: portfolioData }, { data: reviewsData }] = await Promise.all([
          supabase.from('professional_portfolio').select('*').eq('professional_id', prof.id).order('sort_order').order('created_at'),
          supabase.from('reviews').select('*').eq('professional_id', prof.id).order('created_at', { ascending: false }),
        ])
        setPortfolio(portfolioData || [])
        setReviews(reviewsData || [])
        const specs: string[] = prof.specialties?.length ? prof.specialties : [prof.specialty]
        if (specs.length > 1) {
          setLoading(false)
        } else {
          setSelectedSpecialty(specs[0])
          await loadSpecialtyConfig(specs[0])
        }
      })
  }, [slug])

  async function handleSelectSpecialty(spec: string) {
    setSelectedSpecialty(spec)
    setLoading(true)
    await loadSpecialtyConfig(spec)
  }

  const avgRating = reviews.length > 0 ? reviews.reduce((s, r) => s + r.rating, 0) / reviews.length : 0

  if (loading) return (
    <div className="min-h-screen flex items-center justify-center" style={{ background: '#0a0c1a' }}>
      <div className="w-10 h-10 border-4 border-indigo-900 border-t-indigo-500 rounded-full animate-spin" />
    </div>
  )

  if (professional && !selectedSpecialty) {
    const specs: string[] = professional.specialties?.length ? professional.specialties : [professional.specialty]
    return (
      <div className="min-h-screen" style={{ background: '#0a0c1a' }}>
        {showAvaliarModal && (
          <RequestReviewModal professionalId={professional.id} professionalName={professional.name} onClose={() => setShowAvaliarModal(false)} />
        )}
        <div style={{ background: 'linear-gradient(135deg, #0d0f1e, #13152a)', borderBottom: '1px solid rgba(255,255,255,0.06)' }}>
          <div className="max-w-lg mx-auto px-6 py-6">
            <div className="flex items-center gap-4">
              <Avatar prof={professional} size={14} emoji="💼" />
              <div>
                <h1 className="text-xl font-black text-white">{professional.name}</h1>
                {professional.zone && (
                  <span className="flex items-center gap-1 text-xs text-gray-500 mt-1">
                    <MapPin size={11} /> {professional.zone}
                  </span>
                )}
              </div>
            </div>
            <div className="mt-3"><AvailabilityBadge prof={professional} /></div>
          </div>
        </div>
        <div className="max-w-lg mx-auto px-6 pt-6">
          <PublicReviewsSummary reviews={reviews} avgRating={avgRating} onAvaliar={() => setShowAvaliarModal(true)} />
        </div>
        <div className="max-w-lg mx-auto px-6 py-8">
          <h2 className="text-2xl font-black text-white mb-2">Qual o serviço?</h2>
          <p className="text-gray-400 mb-6">Escolha o serviço que pretende orçamentar.</p>
          <div className="space-y-3">
            {specs.map((spec: string) => {
              const pConf = getProfession(spec)
              return (
                <button key={spec} onClick={() => handleSelectSpecialty(spec)}
                  className="w-full flex items-center gap-4 p-5 rounded-2xl text-left transition-all hover:opacity-90"
                  style={{ background: 'rgba(99,102,241,0.08)', border: '1px solid rgba(99,102,241,0.2)' }}>
                  <span className="text-3xl">{pConf.emoji}</span>
                  <div>
                    <div className="font-black text-white">{pConf.label}</div>
                    <div className="text-xs text-gray-500 mt-0.5">Pedido de orçamento rápido</div>
                  </div>
                  <ChevronRight size={16} className="text-gray-500 ml-auto" />
                </button>
              )
            })}
          </div>
        </div>
      </div>
    )
  }

  if (!professional || !profession) return (
    <div className="min-h-screen flex items-center justify-center" style={{ background: '#0a0c1a' }}>
      <div className="text-center">
        <div className="text-5xl mb-4">😕</div>
        <h1 className="text-white text-xl font-bold">Profissional não encontrado</h1>
        <p className="text-gray-500 mt-2">Este link pode ter expirado ou estar incorrecto.</p>
      </div>
    </div>
  )

  const allQuestions = profession.questions
  function filterQuestions(ans: Record<string, any>) {
    return allQuestions.filter(q => matchesShowIf(q.showIf, ans))
  }
  const questions = filterQuestions(answers)
  // Pintura usa os preços próprios do profissional (calculateQuote com
  // professional.price_m2_*, só conhecidos depois da submissão, em
  // /api/quote/generate) — mostrar aqui uma pré-visualização com a tabela
  // genérica arriscava divergir do orçamento real gerado a seguir, o que é
  // pior do que não mostrar nada. As restantes especialidades usam sempre a
  // mesma tabela genérica (lib/quote-estimate.ts) tanto aqui como em
  // /api/quote/estimate, por isso podem mostrar, sem qualquer risco de
  // inconsistência, a mesma pré-visualização já usada em /pedir.
  const isPintura = selectedSpecialty === 'Pintura'
  // Pintura salta sempre este passo (preços próprios do profissional, ver
  // comentário acima); o interruptor PUBLIC_ESTIMATE_ENABLED (Fase 1,
  // lib/quote-estimate.ts) estende o mesmo salto a todas as especialidades
  // enquanto estiver desligado. Quando for reativado, skipEstimate volta a
  // reduzir-se a isPintura sozinho — comportamento da Pintura preservado.
  const skipEstimate = isPintura || !PUBLIC_ESTIMATE_ENABLED
  // P4 (2026-09-19): +1 pelo novo passo de resumo, entre media e contacto.
  const totalSteps = questions.length + (skipEstimate ? 0 : 1) + 3
  const isEstimateStep = !skipEstimate && step === questions.length + 1
  const isMediaStep = step === questions.length + (skipEstimate ? 1 : 2)
  const isResumoStep = step === questions.length + (skipEstimate ? 2 : 3)
  const isContactStep = step === totalSteps

  function answerAndAdvance(key: string, value: any) {
    if (!requestStartedTracked.current) {
      requestStartedTracked.current = true
      track({ event_type: 'request_started', path: '/p/[slug]', professional_slug: String(slug), source })
    }
    const next = { ...answers, [key]: value }
    setAnswers(next)
    setStep(s => s + 1)
  }

  // Nunca re-submete o pedido — só volta a chamar esta rota idempotente
  // (write-once no servidor, ver app/api/leads/initial-estimate) com o
  // mesmo lead_id já criado. Usado tanto logo após a submissão como no
  // botão "Tentar novamente" se a primeira chamada falhar.
  async function loadInitialEstimate(leadId: string) {
    setEstimateState('loading')
    try {
      const res = await fetch('/api/leads/initial-estimate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ lead_id: leadId }),
      })
      if (!res.ok) throw new Error('Falha ao preparar a estimativa')
      const { estimate } = await res.json()
      if (estimate?.available) {
        setEstimateData(estimate)
        setEstimateState('ready')
      } else {
        setEstimateState('unavailable')
      }
    } catch {
      setEstimateState('error')
    }
  }

  async function handleSubmit() {
    if (submitting) return
    setSubmitting(true)
    setSubmitError('')

    // O pedido nunca é bloqueado na submissão — o limite do plano (10
    // Starter / 30 Pro por ciclo) só se aplica à ABERTURA do lead pelo
    // profissional, não à criação (ver lib/personal-link-limits.ts).
    const legacyFields = mapAnswersToLeadFields(answers)
    // Gerada só na primeira tentativa desta submissão — uma nova tentativa
    // (o utilizador clica de novo depois de ver "Não foi possível enviar")
    // reenvia sempre a mesma chave, nunca uma nova.
    if (!idempotencyKeyRef.current) idempotencyKeyRef.current = crypto.randomUUID()

    try {
      const res = await fetch('/api/leads/public', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          professional_id: professional.id,
          name,
          phone,
          email: email || null,
          status: 'novo',
          source,
          marketing_opt_in: marketingOptIn,
          idempotency_key: idempotencyKeyRef.current,
          ...legacyFields,
          // P4 (2026-09-19): resumo final (auto-gerado, editável pelo
          // cliente) e código postal — guardados no metadata, sem alterar o
          // esquema da tabela `leads` nem os campos legacy já existentes.
          metadata: {
            ...answers,
            _service_specialty: selectedSpecialty,
            ...(mediaUrls.length > 0 ? { media_urls: mediaUrls } : {}),
            ...(resumo.trim() ? { resumo_cliente: resumo.trim() } : {}),
            ...(codigoPostal.trim() ? { codigo_postal: codigoPostal.trim() } : {}),
          },
          ...currentCampaignContext(),
        }),
      })
      const data = await res.json()
      // Um erro do servidor (400/500) devolve sempre `{ error }`, nunca
      // `lead` — sem esta verificação o ecrã de confirmação aparecia mesmo
      // quando o pedido não chegou a ser criado.
      if (!res.ok || !data.lead) throw new Error(data.error || 'Falha ao enviar o pedido')
      const lead = data.lead

      // O cálculo do orçamento inicial (rascunho) passou a correr sempre no
      // servidor — nunca mais um insert direto em `quotes` a partir do
      // browser (a policy pública de INSERT foi removida). Pintura usa
      // /api/quote/generate (reproduz exatamente o mesmo cálculo que corria
      // aqui, incluindo a área de teto precisa via calcPaintingAreas a
      // partir do metadata já gravado no lead); as restantes especialidades
      // continuam a usar /api/quote/estimate, como já acontecia.
      if (selectedSpecialty === 'Pintura' && legacyFields.q3_area_m2) {
        fetch('/api/quote/generate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ lead_id: lead.id }),
        }).catch(() => {})
      }

      if (selectedSpecialty !== 'Pintura') {
        fetch('/api/quote/estimate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ lead_id: lead.id }),
        }).catch(() => {})
      }

      // P0 (2026-09-18): a notificação ao profissional deixou de depender
      // de um fetch sem `await` disparado a partir daqui — agora é enviada
      // pelo próprio servidor, dentro do mesmo pedido que cria o lead (ver
      // app/api/leads/public/route.ts), antes de a resposta chegar a este
      // `await fetch('/api/leads/public', ...)` acima. Nada a fazer aqui.

      setSubmitted(true)

      // Estimativa inicial em PDF — só faz sentido para o link pessoal
      // ('pessoal'; o marketplace nunca a tem, ver app/api/leads/initial-estimate,
      // que também recusa sozinha se o profissional não for Pro). Chamada à
      // parte da geração do orçamento do profissional acima (que continua
      // bloqueada por isLeadAuthorized até o profissional abrir o lead) —
      // esta é sempre calculável de imediato, porque é o próprio cliente a
      // receber o seu próprio valor.
      if (source !== 'marketplace') {
        createdLeadIdRef.current = lead.id
        loadInitialEstimate(lead.id)
      }
    } catch {
      setSubmitError('Não foi possível enviar o pedido. Verifique a sua ligação à internet e tente novamente.')
    } finally {
      setSubmitting(false)
    }
  }

  const waLines = Object.entries(answers)
    .filter(([, v]) => v)
    .map(([k, v]) => `• ${k.replace(/_/g, ' ')}: ${v}`)
    .join('\n')

  const waText = encodeURIComponent(
    `Olá ${professional.name}! 👋\n\nO meu nome é ${name} e pedi um orçamento pelo FaçoPorTi.\n\n${waLines}\n\nPode confirmar disponibilidade?`
  )

  if (submitted) return (
    <div className="min-h-screen flex items-center justify-center px-4 py-10" style={{ background: '#0a0c1a' }}>
      <div className="text-center max-w-sm">
        <div className="text-6xl mb-4">🎉</div>
        <h1 className="text-2xl font-black text-white mb-2">Pedido enviado!</h1>
        <p className="text-gray-400 mb-8">
          O seu pedido foi registado. Clique abaixo para falar directamente com {professional.name}.
        </p>
        <a
          href={`https://wa.me/${professional.phone}?text=${waText}`}
          target="_blank" rel="noopener noreferrer"
          onClick={() => track({ event_type: 'whatsapp_click', path: '/p/[slug]', professional_slug: String(slug), source })}
          className="flex items-center justify-center gap-3 w-full py-4 rounded-2xl text-black font-black text-lg"
          style={{ background: '#25d366', boxShadow: '0 8px 24px rgba(37,211,102,0.4)' }}
        >
          <MessageCircle size={22} /> Falar no WhatsApp
        </a>

        {/* Estimativa inicial + PDF — link pessoal de um profissional Pro
            (ver app/api/leads/initial-estimate). 'idle'/'unavailable' não
            mostram nada: mantém o ecrã exatamente como era antes para
            marketplace, planos não-Pro ou especialidades sem preço/fórmula. */}
        {estimateState === 'loading' && (
          <div className="mt-6 flex items-center justify-center gap-2 text-sm text-gray-500">
            <Loader2 size={16} className="animate-spin" /> A preparar a estimativa...
          </div>
        )}

        {estimateState === 'error' && (
          <div className="mt-6 rounded-2xl p-4" style={{ background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.2)' }}>
            <p className="text-sm mb-3" style={{ color: '#f87171' }}>Não foi possível preparar a estimativa agora.</p>
            <button
              onClick={() => createdLeadIdRef.current && loadInitialEstimate(createdLeadIdRef.current)}
              className="text-sm font-bold px-4 py-2 rounded-xl"
              style={{ background: 'rgba(255,255,255,0.08)', color: 'white' }}
            >
              Tentar novamente
            </button>
          </div>
        )}

        {estimateState === 'ready' && estimateData && (
          <div className="mt-6 rounded-2xl p-5 text-left" style={{ background: 'rgba(99,102,241,0.08)', border: '1px solid rgba(99,102,241,0.2)' }}>
            <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2 text-center">Estimativa inicial</div>
            <div className="text-2xl font-black text-center mb-2" style={{ color: '#818cf8' }}>
              {estimateData.min === estimateData.max ? `€${estimateData.min}` : `€${estimateData.min} – €${estimateData.max}`}
            </div>
            <p className="text-xs text-gray-500 text-center mb-1">{estimateData.vat_note}</p>
            <p className="text-xs text-gray-600 text-center mb-4">O valor final será confirmado pelo profissional.</p>
            <a
              href={`/api/leads/${createdLeadIdRef.current}/estimate-pdf`}
              download
              className="flex items-center justify-center gap-2 w-full py-3 rounded-xl font-bold text-sm text-white transition-all"
              style={{ background: 'linear-gradient(135deg, #6366f1, #8b5cf6)' }}
            >
              Descarregar estimativa em PDF
            </a>
          </div>
        )}

        <p className="text-gray-600 text-xs mt-6">Powered by FaçoPorTi</p>
      </div>
    </div>
  )

  // ── Perfil público (step 0) ────────────────────────────────────────────────
  if (step === 0) {
    return (
      <div className="min-h-screen pb-10" style={{ background: '#0a0c1a' }}>

        {/* Hero */}
        <div style={{ background: 'linear-gradient(180deg, #13152a 0%, #0d0f1e 100%)', borderBottom: '1px solid rgba(255,255,255,0.06)' }}>
          <div className="max-w-lg mx-auto px-6 pt-10 pb-8 flex flex-col items-center text-center">
            {professional.avatar_url ? (
              <img src={professional.avatar_url} alt={professional.name}
                className="w-24 h-24 rounded-full object-cover mb-4"
                style={{ border: '3px solid rgba(99,102,241,0.5)', boxShadow: '0 4px 24px rgba(99,102,241,0.35)' }} />
            ) : (
              <div className="w-24 h-24 rounded-full flex items-center justify-center text-4xl font-black text-white mb-4"
                style={{ background: 'linear-gradient(135deg, #6366f1, #8b5cf6)', boxShadow: '0 4px 24px rgba(99,102,241,0.4)', border: '3px solid rgba(99,102,241,0.3)' }}>
                {professional.name?.[0]}
              </div>
            )}
            <h1 className="text-2xl font-black text-white">{professional.name}</h1>
            <div className="flex flex-wrap justify-center gap-2 mt-2">
              {(professional.specialties?.length ? professional.specialties : [professional.specialty]).map((s: string) => (
                <span key={s} className="flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-lg"
                  style={{ background: 'rgba(99,102,241,0.15)', color: '#818cf8' }}>
                  {PROFESSIONS[s]?.emoji} {PROFESSIONS[s]?.label || s}
                </span>
              ))}
            </div>
            <div className="flex items-center justify-center gap-4 mt-3 flex-wrap">
              {professional.zone && (
                <span className="flex items-center gap-1 text-sm text-gray-500">
                  <MapPin size={13} /> {professional.zone}
                </span>
              )}
              {reviews.length > 0 ? (
                <span className="flex items-center gap-1 text-sm font-bold text-amber-400">
                  <Star size={13} fill="currentColor" />
                  {avgRating.toFixed(1)}
                  <span className="text-gray-500 font-normal text-xs">({reviews.length} avaliações)</span>
                </span>
              ) : (
                <span className="text-xs text-gray-600">Novo profissional</span>
              )}
              <AvailabilityBadge prof={professional} />
            </div>
          </div>
        </div>

        <div className="max-w-lg mx-auto px-6 pt-6 space-y-8">

          {/* Sobre mim */}
          {professional.description && (
            <div>
              <h2 className="text-sm font-black text-white uppercase tracking-wider mb-2" style={{ color: '#818cf8' }}>Sobre mim</h2>
              <p className="text-gray-300 text-sm leading-relaxed">{professional.description}</p>
            </div>
          )}

          {/* Portfolio */}
          {portfolio.length > 0 && (
            <div>
              <h2 className="text-sm font-black uppercase tracking-wider mb-3" style={{ color: '#818cf8' }}>
                Trabalhos realizados
              </h2>
              <div className="grid grid-cols-3 gap-2">
                {portfolio.map((item, idx) => (
                  <button key={item.id} onClick={() => setLightboxIndex(idx)}
                    className="relative aspect-square rounded-xl overflow-hidden transition-transform hover:scale-[1.02] active:scale-95"
                    style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.08)' }}>
                    {item.type === 'video' ? (
                      <>
                        <video src={item.url} className="w-full h-full object-cover" muted playsInline />
                        <div className="absolute inset-0 flex items-center justify-center"
                          style={{ background: 'rgba(0,0,0,0.45)' }}>
                          <div className="w-9 h-9 rounded-full flex items-center justify-center"
                            style={{ background: 'rgba(255,255,255,0.9)' }}>
                            <Play size={16} className="text-black ml-0.5" fill="currentColor" />
                          </div>
                        </div>
                      </>
                    ) : (
                      <img src={item.url} alt={item.caption || ''} className="w-full h-full object-cover" />
                    )}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Avaliações */}
          {reviews.length > 0 && (
            <div>
              <h2 className="text-sm font-black uppercase tracking-wider mb-3" style={{ color: '#818cf8' }}>
                O que dizem os clientes
              </h2>
              <div className="space-y-3">
                {reviews.map(r => (
                  <div key={r.id} className="p-4 rounded-2xl"
                    style={{ background: '#0d0f1e', border: '1px solid rgba(255,255,255,0.07)' }}>
                    <div className="flex items-center justify-between mb-2">
                      <div className="flex gap-0.5">
                        {[1, 2, 3, 4, 5].map(n => (
                          <Star key={n} size={13} fill={n <= r.rating ? '#fbbf24' : 'none'}
                            className={n <= r.rating ? 'text-amber-400' : 'text-gray-700'} />
                        ))}
                      </div>
                      <span className="text-xs text-gray-600">
                        {new Date(r.created_at).toLocaleDateString('pt-PT', { month: 'short', year: 'numeric' })}
                      </span>
                    </div>
                    {r.comment && <p className="text-sm text-gray-300 leading-relaxed">{r.comment}</p>}
                    <div className="flex items-center gap-2 mt-2">
                      <p className="text-xs text-gray-500 font-semibold">— {r.client_name}</p>
                      {r.source === 'convidado' && (
                        <span className="text-xs font-bold px-2 py-0.5 rounded-full flex items-center gap-1"
                          style={{ background: 'rgba(201,168,76,0.15)', color: '#c9a84c' }}>
                          <UserPlus size={10} /> Cliente convidado pelo profissional
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* CTA */}
          <div>
            <button
              onClick={() => {
                track({ event_type: 'quote_cta_click', path: '/p/[slug]', professional_slug: String(slug), source })
                setStep(1)
              }}
              className="w-full flex items-center justify-center gap-2 py-4 rounded-2xl font-black text-white text-lg"
              style={{ background: 'linear-gradient(135deg, #6366f1, #8b5cf6)', boxShadow: '0 8px 32px rgba(99,102,241,0.45)' }}
            >
              {profession.emoji} Pedir Orçamento <ChevronRight size={20} />
            </button>
            <p className="text-center text-gray-600 text-xs mt-3">⚡ Menos de 2 minutos · Sem compromisso</p>
          </div>

        </div>

        {/* Lightbox */}
        {lightboxIndex !== null && portfolio[lightboxIndex] && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4"
            style={{ background: 'rgba(0,0,0,0.95)' }}
            onClick={() => setLightboxIndex(null)}
            onTouchStart={e => { touchStartX.current = e.touches[0].clientX }}
            onTouchEnd={e => {
              if (touchStartX.current === null) return
              const diff = e.changedTouches[0].clientX - touchStartX.current
              touchStartX.current = null
              if (Math.abs(diff) < 50) return
              setLightboxIndex(i => {
                if (i === null) return i
                if (diff < 0) return i < portfolio.length - 1 ? i + 1 : i
                return i > 0 ? i - 1 : i
              })
            }}
          >
            <button
              className="absolute top-4 right-4 z-10 text-white/60 hover:text-white transition-colors"
              onClick={() => setLightboxIndex(null)}
            >
              <X size={28} />
            </button>
            {lightboxIndex > 0 && (
              <button
                className="absolute left-3 sm:left-4 z-10 text-white/60 hover:text-white transition-colors p-2"
                onClick={e => { e.stopPropagation(); setLightboxIndex(i => (i as number) - 1) }}
              >
                <ChevronLeft size={32} />
              </button>
            )}
            {lightboxIndex < portfolio.length - 1 && (
              <button
                className="absolute right-3 sm:right-4 z-10 text-white/60 hover:text-white transition-colors p-2"
                onClick={e => { e.stopPropagation(); setLightboxIndex(i => (i as number) + 1) }}
              >
                <ChevronRight size={32} />
              </button>
            )}
            <div onClick={e => e.stopPropagation()} className="flex flex-col items-center max-w-full">
              {portfolio[lightboxIndex].type === 'video' ? (
                <video src={portfolio[lightboxIndex].url} controls autoPlay className="max-w-full rounded-xl" style={{ maxHeight: '80vh' }} />
              ) : (
                <img src={portfolio[lightboxIndex].url} alt={portfolio[lightboxIndex].caption || ''} className="max-w-full rounded-xl object-contain" style={{ maxHeight: '80vh' }} />
              )}
              {portfolio[lightboxIndex].caption && (
                <p className="text-white/60 text-sm text-center mt-3">{portfolio[lightboxIndex].caption}</p>
              )}
            </div>
          </div>
        )}
      </div>
    )
  }

  // ── Wizard (steps 1+) ──────────────────────────────────────────────────────
  return (
    <div className="min-h-screen" style={{ background: '#0a0c1a' }}>
      <div style={{ background: 'linear-gradient(135deg, #0d0f1e, #13152a)', borderBottom: '1px solid rgba(255,255,255,0.06)' }}>
        <div className="max-w-lg mx-auto px-6 py-5">
          <button onClick={() => setStep(0)} className="flex items-center gap-3 text-left w-full group">
            <Avatar prof={professional} size={12} emoji={profession.emoji} />
            <div className="flex-1 min-w-0">
              <h1 className="text-base font-black text-white leading-tight">{professional.name}</h1>
              <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                <span className="flex items-center gap-1 text-xs" style={{ color: '#818cf8' }}>
                  <Briefcase size={10} /> {profession.label}
                </span>
                {professional.zone && (
                  <span className="flex items-center gap-1 text-xs text-gray-500">
                    <MapPin size={10} /> {professional.zone}
                  </span>
                )}
              </div>
            </div>
            <span className="text-xs text-gray-600 group-hover:text-gray-400 transition-colors flex-shrink-0">Ver perfil</span>
          </button>
        </div>
      </div>

      <div className="max-w-lg mx-auto px-6 py-8">
        {step >= 1 && step <= questions.length && (
          <QuestionStep
            question={questions[step - 1]}
            current={step}
            total={totalSteps}
            answer={answers[questions[step - 1].key]}
            onAnswer={(value) => answerAndAdvance(questions[step - 1].key, value)}
            onTextNext={(value) => answerAndAdvance(questions[step - 1].key, value)}
            onBack={() => setStep(s => s - 1)}
          />
        )}
        {isEstimateStep && (
          <EstimateStep
            current={questions.length + 1}
            total={totalSteps}
            specialty={selectedSpecialty as string}
            answers={answers}
            onNext={() => setStep(s => s + 1)}
            onBack={() => setStep(s => s - 1)}
          />
        )}
        {isMediaStep && (
          <MediaStep
            current={questions.length + (skipEstimate ? 1 : 2)}
            total={totalSteps}
            mediaUrls={mediaUrls}
            onMediaChange={setMediaUrls}
            onNext={() => {
              // P4 (2026-09-19): gera o resumo automático só na primeira vez
              // que se avança daqui — se o cliente voltar atrás e avançar de
              // novo, o texto já editado não é substituído.
              if (!resumoInitialized) {
                setResumo(generateAnswersSummary(profession, answers))
                setResumoInitialized(true)
              }
              setStep(s => s + 1)
            }}
            onBack={() => setStep(s => s - 1)}
          />
        )}
        {isResumoStep && (
          <ResumoStep
            current={questions.length + (skipEstimate ? 2 : 3)}
            total={totalSteps}
            resumo={resumo}
            onResumoChange={setResumo}
            onNext={() => setStep(s => s + 1)}
            onBack={() => setStep(s => s - 1)}
          />
        )}
        {isContactStep && (
          <ContactStep
            name={name}
            phone={phone}
            email={email}
            marketingOptIn={marketingOptIn}
            codigoPostal={codigoPostal}
            total={totalSteps}
            submitting={submitting}
            submitError={submitError}
            onNameChange={setName}
            onPhoneChange={setPhone}
            onEmailChange={setEmail}
            onMarketingOptInChange={setMarketingOptIn}
            onCodigoPostalChange={setCodigoPostal}
            onBack={() => setStep(s => s - 1)}
            onSubmit={handleSubmit}
          />
        )}
      </div>
    </div>
  )
}

// ── Avatar helper ─────────────────────────────────────────────────────────────

function Avatar({ prof, size, emoji }: { prof: any; size: number; emoji: string }) {
  const cls = `w-${size} h-${size} rounded-2xl flex-shrink-0`
  if (prof?.avatar_url) {
    return <img src={prof.avatar_url} alt={prof.name} className={`${cls} object-cover`} />
  }
  return (
    <div className={`${cls} flex items-center justify-center font-black text-white`}
      style={{ background: 'linear-gradient(135deg, #6366f1, #8b5cf6)', boxShadow: '0 4px 16px rgba(99,102,241,0.4)', fontSize: size > 12 ? '1.5rem' : '1rem' }}>
      {emoji}
    </div>
  )
}

// ── Upload de media ───────────────────────────────────────────────────────────

function MediaStep({
  current, total, mediaUrls, onMediaChange, onNext, onBack,
}: {
  current: number
  total: number
  mediaUrls: string[]
  onMediaChange: (urls: string[]) => void
  onNext: () => void
  onBack: () => void
}) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState('')

  async function handleFiles(files: FileList | null) {
    if (!files || files.length === 0) return
    setError('')
    setUploading(true)

    const newUrls: string[] = []
    for (const file of Array.from(files)) {
      const isImage = file.type.startsWith('image/')
      const isVideo = file.type.startsWith('video/')
      if (!isImage && !isVideo) {
        setError('Tipo de ficheiro não suportado — escolha uma foto ou vídeo.')
        continue
      }
      if (file.size > 50 * 1024 * 1024) { setError('Ficheiro demasiado grande (máx 50MB)'); continue }

      const ext = file.name.split('.').pop()
      const path = `leads/${Date.now()}_${Math.random().toString(36).slice(2)}.${ext}`
      const { data, error: upErr } = await supabase.storage.from('lead-media').upload(path, file, { upsert: false })
      if (upErr) { setError('Erro ao carregar ficheiro. Tente novamente.'); continue }
      const { data: { publicUrl } } = supabase.storage.from('lead-media').getPublicUrl(data.path)
      newUrls.push(publicUrl)
    }

    onMediaChange([...mediaUrls, ...newUrls])
    setUploading(false)
  }

  function removeUrl(url: string) {
    onMediaChange(mediaUrls.filter(u => u !== url))
  }

  return (
    <div>
      <ProgressBar current={current} total={total} />
      <h2 className="text-xl font-black text-white mb-1">Fotos, vídeos e/ou planta</h2>
      <p className="text-gray-400 text-sm mb-6">Opcional — fotos do espaço ou uma planta ajudam o profissional a preparar um orçamento mais preciso, mas não substituem uma avaliação presencial quando for necessária.</p>

      {mediaUrls.length > 0 && (
        <div className="grid grid-cols-3 gap-2 mb-4">
          {mediaUrls.map(url => (
            <div key={url} className="relative aspect-square rounded-xl overflow-hidden"
              style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)' }}>
              {url.match(/\.(mp4|mov|webm)$/i) ? (
                <video src={url} className="w-full h-full object-cover" />
              ) : (
                <img src={url} alt="" className="w-full h-full object-cover" />
              )}
              <button
                onClick={() => removeUrl(url)}
                className="absolute top-1 right-1 w-5 h-5 rounded-full flex items-center justify-center"
                style={{ background: 'rgba(0,0,0,0.7)' }}
              >
                <X size={12} className="text-white" />
              </button>
            </div>
          ))}
        </div>
      )}

      <input
        ref={inputRef}
        type="file"
        accept="image/*,video/*"
        multiple
        className="hidden"
        onChange={e => handleFiles(e.target.files)}
      />
      <button
        onClick={() => inputRef.current?.click()}
        disabled={uploading}
        className="w-full flex items-center justify-center gap-3 py-5 rounded-2xl font-semibold text-sm transition-all"
        style={{ background: 'rgba(255,255,255,0.04)', border: '2px dashed rgba(255,255,255,0.12)', color: '#9ca3af' }}
      >
        {uploading ? <><Loader2 size={18} className="animate-spin" /> A carregar...</> : <><Camera size={18} /> Adicionar fotos e/ou vídeos</>}
      </button>
      {error && <p className="text-red-400 text-xs mt-2">{error}</p>}

      <button
        onClick={onNext}
        className="w-full mt-4 flex items-center justify-center gap-2 py-4 rounded-2xl font-black text-white"
        style={{ background: 'linear-gradient(135deg, #6366f1, #8b5cf6)', boxShadow: '0 8px 24px rgba(99,102,241,0.4)' }}
      >
        {mediaUrls.length > 0 ? 'Continuar' : 'Saltar'} <ChevronRight size={18} />
      </button>
      <button onClick={onBack} className="flex items-center gap-1 text-gray-500 hover:text-gray-300 text-sm mt-4 transition-colors">
        <ChevronLeft size={15} /> Voltar
      </button>
    </div>
  )
}

// ── Resumo final — automático e editável (P4, 2026-09-19) ─────────────────────
function ResumoStep({ current, total, resumo, onResumoChange, onNext, onBack }: {
  current: number
  total: number
  resumo: string
  onResumoChange: (value: string) => void
  onNext: () => void
  onBack: () => void
}) {
  return (
    <div>
      <ProgressBar current={current} total={total} />
      <p className="text-sm text-gray-500 mb-4">
        Isto é um resumo automático do que respondeu. Pode corrigir, acrescentar ou apagar o que quiser antes de enviar.
      </p>
      <textarea
        value={resumo}
        onChange={e => onResumoChange(e.target.value)}
        rows={10}
        className="w-full rounded-2xl px-5 py-4 text-white text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/50 resize-none"
        style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)' }}
      />
      <button onClick={onNext}
        className="w-full mt-4 flex items-center justify-center gap-2 py-4 rounded-2xl font-black text-white"
        style={{ background: 'linear-gradient(135deg, #6366f1, #8b5cf6)', boxShadow: '0 8px 24px rgba(99,102,241,0.4)' }}>
        Confirmar <ChevronRight size={18} />
      </button>
      <button onClick={onBack} className="flex items-center gap-1 text-gray-500 hover:text-gray-300 text-sm mt-4 transition-colors">
        <ChevronLeft size={15} /> Voltar
      </button>
    </div>
  )
}

// ── Estimativa indicativa ─────────────────────────────────────────────────────
// Mesma tabela genérica e a mesma margem pública (lib/quote-estimate.ts) já
// usadas em app/pedir — nunca duplicadas aqui, só reutilizadas.

function EstimateStep({ current, total, specialty, answers, onNext, onBack }: {
  current: number
  total: number
  specialty: string
  answers: Record<string, any>
  onNext: () => void
  onBack: () => void
}) {
  // P0 (2026-09-18): ver nota equivalente em app/pedir/PedirClient.tsx —
  // este ecrã está inteiramente desativado por PUBLIC_ESTIMATE_ENABLED=false,
  // o fallback 0/0 é só para manter o TypeScript feliz num caminho morto.
  const estimate = estimatePriceRange(specialty, answers)
  const min = estimate.available ? estimate.min : 0
  const maxInterno = estimate.available ? estimate.max : 0
  const maxPublico = Math.round(maxInterno * PUBLIC_ESTIMATE_MAX_MARGIN)

  return (
    <div>
      <ProgressBar current={current} total={total} />
      <h2 className="text-xl font-black text-white mb-1">A sua estimativa</h2>
      <p className="text-sm text-gray-500 mb-6">Com base nas respostas que deu.</p>

      <div className="rounded-2xl p-6 text-center mb-4"
        style={{ background: 'rgba(99,102,241,0.08)', border: '1px solid rgba(99,102,241,0.2)' }}>
        <div className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Intervalo estimado</div>
        <div className="text-3xl font-black" style={{ color: '#818cf8' }}>
          €{min} – €{maxPublico}
        </div>
      </div>

      <p className="text-xs text-gray-500 leading-relaxed mb-6">
        Estimativa baseada nas informações fornecidas. O valor final poderá variar e será confirmado
        pelo profissional após avaliar o trabalho.
      </p>

      <button onClick={onNext}
        className="w-full flex items-center justify-center gap-2 py-4 rounded-2xl font-black text-white transition-all"
        style={{ background: 'linear-gradient(135deg, #6366f1, #8b5cf6)', boxShadow: '0 8px 24px rgba(99,102,241,0.4)' }}>
        Continuar <ChevronRight size={18} />
      </button>
      <button onClick={onBack} className="flex items-center gap-1 text-gray-500 hover:text-gray-300 text-sm mt-4 transition-colors">
        <ChevronLeft size={15} /> Voltar
      </button>
    </div>
  )
}

// ── Barra de progresso ────────────────────────────────────────────────────────

function ProgressBar({ current, total }: { current: number; total: number }) {
  return (
    <div className="flex items-center gap-2 mb-6">
      <div className="flex-1 h-1.5 rounded-full" style={{ background: 'rgba(255,255,255,0.08)' }}>
        <div
          className="h-1.5 rounded-full transition-all duration-300"
          style={{ width: `${(current / total) * 100}%`, background: 'linear-gradient(90deg, #6366f1, #8b5cf6)' }}
        />
      </div>
      <span className="text-xs text-gray-500">{current}/{total}</span>
    </div>
  )
}

// ── Pergunta individual ───────────────────────────────────────────────────────

function QuestionStep({
  question, current, total, answer, onAnswer, onTextNext, onBack,
}: {
  question: Question
  current: number
  total: number
  answer: any
  onAnswer: (v: any) => void
  onTextNext: (v: any) => void
  onBack: () => void
}) {
  const [text, setText] = useState(answer || '')
  const [selected, setSelected] = useState<string[]>(Array.isArray(answer) ? answer : [])
  const [outroVal, setOutroVal] = useState('')
  const [outroMode, setOutroMode] = useState(false)
  // P4 (2026-09-19): tem de ser chamado incondicionalmente, ANTES de
  // qualquer "return" antecipado por tipo de pergunta (multiselect/choice)
  // abaixo — hooks nunca podem ser condicionais (Rules of Hooks). Esta
  // instância de QuestionStep é reutilizada entre perguntas (mesma posição
  // na árvore), por isso uma chamada só dentro do ramo 'text' fazia o
  // número de hooks variar consoante o tipo da pergunta anterior/seguinte.
  const dictation = useDictation(setText)

  function toggleMulti(opt: string) {
    setSelected(prev => prev.includes(opt) ? prev.filter(o => o !== opt) : [...prev, opt])
  }

  if (question.type === 'multiselect' && question.options) {
    return (
      <div>
        <ProgressBar current={current} total={total} />
        <h2 className="text-xl font-black text-white mb-2">{question.text}</h2>
        <p className="text-sm text-gray-500 mb-5">Pode selecionar várias opções.</p>
        <div className="space-y-2">
          {question.options.map(opt => {
            const active = selected.includes(opt)
            return (
              <button key={opt} onClick={() => toggleMulti(opt)}
                className="w-full text-left px-5 py-4 rounded-2xl font-semibold text-white transition-all flex items-center gap-3"
                style={{
                  background: active ? 'linear-gradient(135deg, #6366f1, #8b5cf6)' : 'rgba(255,255,255,0.05)',
                  border: active ? 'none' : '1px solid rgba(255,255,255,0.08)',
                }}>
                <div className="w-5 h-5 rounded-md flex-shrink-0 flex items-center justify-center"
                  style={{ background: active ? 'rgba(255,255,255,0.3)' : 'rgba(255,255,255,0.1)', border: active ? 'none' : '1px solid rgba(255,255,255,0.2)' }}>
                  {active && <span className="text-xs font-black">✓</span>}
                </div>
                {opt}
              </button>
            )
          })}
        </div>
        <button onClick={() => onAnswer(selected.length > 0 ? selected : null)}
          disabled={selected.length === 0}
          className="w-full mt-5 flex items-center justify-center gap-2 py-4 rounded-2xl font-black text-white transition-all"
          style={{
            background: selected.length > 0 ? 'linear-gradient(135deg, #6366f1, #8b5cf6)' : 'rgba(255,255,255,0.05)',
            opacity: selected.length === 0 ? 0.4 : 1,
            boxShadow: selected.length > 0 ? '0 8px 24px rgba(99,102,241,0.4)' : 'none',
          }}>
          Continuar ({selected.length} selecionado{selected.length !== 1 ? 's' : ''}) <ChevronRight size={18} />
        </button>
        <button onClick={onBack} className="flex items-center gap-1 text-gray-500 hover:text-gray-300 text-sm mt-4 transition-colors">
          <ChevronLeft size={15} /> Voltar
        </button>
      </div>
    )
  }

  if (question.type === 'choice' && question.options) {
    const hasOutro = question.options.includes('Outro')
    const showOutroInput = hasOutro && (outroMode || (answer && !question.options.includes(answer)))

    return (
      <div>
        <ProgressBar current={current} total={total} />
        <h2 className={`text-xl font-black text-white ${question.desc ? 'mb-2' : 'mb-6'}`}>{question.text}</h2>
        {question.desc && <p className="text-sm text-gray-500 mb-4">{question.desc}</p>}
        <div className="space-y-3">
          {question.options.map(opt => (
            <button
              key={opt}
              onClick={() => opt === 'Outro' ? setOutroMode(true) : onAnswer(opt)}
              className="w-full text-left px-5 py-4 rounded-2xl font-semibold text-white transition-all"
              style={{
                background: (opt === 'Outro' ? showOutroInput : answer === opt) ? 'linear-gradient(135deg, #6366f1, #8b5cf6)' : 'rgba(255,255,255,0.05)',
                border: (opt === 'Outro' ? showOutroInput : answer === opt) ? 'none' : '1px solid rgba(255,255,255,0.08)',
              }}
            >
              {opt}
            </button>
          ))}
        </div>
        {showOutroInput && (
          <div className="mt-4">
            <label className="text-xs font-semibold text-gray-500 mb-1.5 block uppercase tracking-wide">
              Altura em metros
            </label>
            <input
              type="number"
              step="0.1"
              min="1"
              max="10"
              value={outroVal}
              onChange={e => setOutroVal(e.target.value)}
              placeholder="ex: 2.6"
              className="w-full rounded-2xl px-5 py-4 text-white text-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
              style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)' }}
              autoFocus
            />
            <p className="text-xs text-gray-600 mt-1">metros</p>
            <button
              onClick={() => outroVal && onAnswer(outroVal + 'm')}
              disabled={!outroVal}
              className="w-full mt-3 flex items-center justify-center gap-2 py-4 rounded-2xl font-black text-white transition-all"
              style={{
                background: outroVal ? 'linear-gradient(135deg, #6366f1, #8b5cf6)' : 'rgba(255,255,255,0.05)',
                opacity: !outroVal ? 0.4 : 1,
                boxShadow: outroVal ? '0 8px 24px rgba(99,102,241,0.4)' : 'none',
              }}
            >
              Continuar <ChevronRight size={18} />
            </button>
          </div>
        )}
        <button onClick={onBack} className="flex items-center gap-1 text-gray-500 hover:text-gray-300 text-sm mt-4 transition-colors">
          <ChevronLeft size={15} /> Voltar
        </button>
      </div>
    )
  }

  const minLen = question.minLength || 0
  const meetsMin = !minLen || text.length >= minLen
  const canContinue = meetsMin && (text.length > 0 || question.optional)
  // P4 (2026-09-19): microfone só no campo final de descrição ('notas') —
  // nunca noutro campo. Ditado só preenche o textarea (editável a seguir),
  // nunca avança/envia sozinho. `dictation` já vem do hook chamado
  // incondicionalmente no topo do componente.
  const isNotasField = question.key === 'notas'

  return (
    <div>
      <ProgressBar current={current} total={total} />
      <h2 className={`text-xl font-black text-white ${question.desc ? 'mb-2' : 'mb-6'}`}>{question.text}</h2>
      {question.desc && <p className="text-sm text-gray-500 mb-4">{question.desc}</p>}
      {question.type === 'text' && !question.unit ? (
        <div className="relative">
          <textarea
            value={text}
            onChange={e => setText(e.target.value)}
            placeholder={question.placeholder || ''}
            rows={4}
            className="w-full rounded-2xl px-5 py-4 text-white text-base focus:outline-none focus:ring-2 focus:ring-indigo-500/50 resize-none"
            style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)' }}
            autoFocus
          />
          {isNotasField && dictation.supported && (
            <button
              type="button"
              onClick={() => dictation.toggle(text)}
              title={dictation.listening ? 'Parar ditado' : 'Ditar por voz'}
              className="absolute bottom-3 right-3 w-9 h-9 rounded-full flex items-center justify-center transition-all"
              style={{ background: dictation.listening ? '#ef4444' : 'rgba(255,255,255,0.1)', color: '#fff' }}
            >
              {dictation.listening ? <Square size={14} /> : <Mic size={16} />}
            </button>
          )}
        </div>
      ) : (
        <input
          type={question.type === 'number' ? 'number' : 'text'}
          value={text}
          onChange={e => setText(e.target.value)}
          placeholder={question.placeholder || ''}
          className="w-full rounded-2xl px-5 py-4 text-white text-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
          style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)' }}
          autoFocus
        />
      )}
      {question.unit && <p className="text-xs text-gray-600 mt-1">{question.unit}</p>}
      {isNotasField && dictation.listening && (
        <p className="text-xs mt-2" style={{ color: '#ef4444' }}>🎤 A ouvir... pode corrigir o texto a qualquer momento.</p>
      )}
      {minLen > 0 && (
        <p className="text-xs mt-2 transition-colors" style={{ color: meetsMin ? '#34d399' : text.length > 0 ? '#fbbf24' : '#6b7280' }}>
          {text.length}/{minLen} caracteres mínimos
        </p>
      )}
      <button
        onClick={() => onTextNext(text)}
        disabled={!canContinue}
        className="w-full mt-4 flex items-center justify-center gap-2 py-4 rounded-2xl font-bold text-white transition-all"
        style={{
          background: canContinue ? 'linear-gradient(135deg, #6366f1, #8b5cf6)' : 'rgba(255,255,255,0.05)',
          opacity: !canContinue ? 0.4 : 1,
          boxShadow: canContinue ? '0 8px 24px rgba(99,102,241,0.4)' : 'none',
        }}
      >
        {question.optional && !text ? 'Saltar' : 'Continuar'} <ChevronRight size={18} />
      </button>
      <button onClick={onBack} className="flex items-center gap-1 text-gray-500 hover:text-gray-300 text-sm mt-4 transition-colors">
        <ChevronLeft size={15} /> Voltar
      </button>
    </div>
  )
}

// ── Dados de contacto ─────────────────────────────────────────────────────────

function ContactStep({
  name, phone, email, marketingOptIn, codigoPostal, total, submitting, submitError,
  onNameChange, onPhoneChange, onEmailChange, onMarketingOptInChange, onCodigoPostalChange, onBack, onSubmit,
}: {
  name: string
  phone: string
  email: string
  marketingOptIn: boolean
  codigoPostal: string
  total: number
  submitting: boolean
  submitError: string
  onNameChange: (v: string) => void
  onPhoneChange: (v: string) => void
  onEmailChange: (v: string) => void
  onMarketingOptInChange: (v: boolean) => void
  onCodigoPostalChange: (v: string) => void
  onBack: () => void
  onSubmit: () => void
}) {
  const [rgpd, setRgpd] = useState(false)
  const ready = name.trim().length > 1 && phone.trim().length >= 9 && rgpd

  return (
    <div>
      <ProgressBar current={total} total={total} />
      <h2 className="text-xl font-black text-white mb-2">Quase pronto!</h2>
      <p className="text-gray-400 text-sm mb-6">Deixe os seus dados para receber o orçamento.</p>
      <div className="space-y-4">
        <div>
          <label className="text-xs font-semibold text-gray-500 mb-1.5 block uppercase tracking-wide">O seu nome</label>
          <input
            value={name}
            onChange={e => onNameChange(e.target.value)}
            placeholder="João Silva"
            className="w-full rounded-2xl px-5 py-4 text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
            style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)' }}
          />
        </div>
        <div>
          <label className="text-xs font-semibold text-gray-500 mb-1.5 block uppercase tracking-wide">Telemóvel / WhatsApp</label>
          <input
            value={phone}
            onChange={e => onPhoneChange(e.target.value)}
            placeholder="351912345678"
            type="tel"
            className="w-full rounded-2xl px-5 py-4 text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
            style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)' }}
          />
        </div>
        <div>
          <label className="text-xs font-semibold text-gray-500 mb-1.5 block uppercase tracking-wide">Email <span className="text-gray-600 normal-case">(opcional)</span></label>
          <input
            value={email}
            onChange={e => onEmailChange(e.target.value)}
            placeholder="joao@email.com"
            type="email"
            className="w-full rounded-2xl px-5 py-4 text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
            style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)' }}
          />
        </div>
        <div>
          <label className="text-xs font-semibold text-gray-500 mb-1.5 block uppercase tracking-wide">Código postal <span className="text-gray-600 normal-case">(opcional)</span></label>
          <input
            value={codigoPostal}
            onChange={e => onCodigoPostalChange(formatCodigoPostal(e.target.value))}
            placeholder="1000-001"
            inputMode="numeric"
            className="w-full rounded-2xl px-5 py-4 text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/50"
            style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)' }}
          />
          <p className="text-xs text-gray-600 mt-1">Ajuda o profissional a avaliar a distância antes de responder.</p>
        </div>
        <label className="flex items-start gap-3 cursor-pointer">
          <input type="checkbox" checked={rgpd} onChange={e => setRgpd(e.target.checked)}
            className="mt-1 w-4 h-4 rounded accent-indigo-500 flex-shrink-0" />
          <span className="text-xs text-gray-400">
            Aceito a{' '}
            <Link href="/privacidade" target="_blank" className="text-indigo-400 underline hover:text-indigo-300">
              Política de Privacidade
            </Link>
            {' '}e consinto o tratamento dos meus dados pessoais para receber um orçamento.
          </span>
        </label>
        {/* Consentimento de marketing — facultativo, desmarcado por omissão,
            nunca condiciona o envio do pedido de orçamento (não entra em "ready") */}
        <label className="flex items-start gap-3 cursor-pointer">
          <input type="checkbox" checked={marketingOptIn} onChange={e => onMarketingOptInChange(e.target.checked)}
            className="mt-1 w-4 h-4 rounded accent-indigo-500 flex-shrink-0" />
          <span className="text-xs text-gray-400">
            Quero receber por email novidades, lembretes e informações sobre serviços do FaçoPorTi. Posso cancelar a qualquer momento.
          </span>
        </label>
      </div>
      {submitError && (
        <p className="text-red-400 text-xs mt-4 text-center">{submitError}</p>
      )}
      <button
        onClick={onSubmit}
        disabled={!ready || submitting}
        className="w-full mt-6 flex items-center justify-center gap-2 py-4 rounded-2xl font-black text-white transition-all"
        style={{
          background: ready && !submitting ? 'linear-gradient(135deg, #6366f1, #8b5cf6)' : 'rgba(255,255,255,0.05)',
          boxShadow: ready && !submitting ? '0 8px 24px rgba(99,102,241,0.4)' : 'none',
          opacity: !ready || submitting ? 0.4 : 1,
        }}
      >
        {submitting ? 'A enviar...' : <>Ver Orçamento <ChevronRight size={18} /></>}
      </button>
      <button onClick={onBack} className="flex items-center gap-1 text-gray-500 hover:text-gray-300 text-sm mt-4 transition-colors">
        <ChevronLeft size={15} /> Voltar
      </button>
    </div>
  )
}
