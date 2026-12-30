'use client'

import { useEffect, useMemo, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { useRouter } from 'next/navigation'
import { Shield, LogOut, Loader2, Send, ArrowLeft, CheckCircle, XCircle } from 'lucide-react'
import AdminNav from '@/components/admin/AdminNav'
import { Section } from '@/components/admin/AdminFicha'

type Audience = 'all' | 'trial' | 'free' | 'paying' | 'individual'
type Step = 'compose' | 'preview' | 'done'

type ProfRow = { id: string; name: string; email: string | null; active: boolean; effective_plan: 'free' | 'trial' | 'starter' | 'pro' | 'inactive' }
type PreviewData = { subject: string; html: string; recipients: Array<{ id: string; name: string; email: string }>; total: number; skippedNoEmail: number }
type SendResult = { sent: number; failed: number; results: Array<{ professionalId: string; name: string; status: 'sent' | 'failed'; reason?: string }> }

const AUDIENCE_LABELS: Record<Audience, string> = {
  all: 'Todos os profissionais (ativos)',
  trial: 'Só em trial',
  free: 'Só Free',
  paying: 'Só pagantes (Starter/Pro)',
  individual: 'Seleção individual',
}

const inputStyle = { background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)' }

export default function AdminEnviarEmailPage() {
  const router = useRouter()
  const [checking, setChecking] = useState(true)
  const [loadingProfs, setLoadingProfs] = useState(true)
  const [professionals, setProfessionals] = useState<ProfRow[]>([])
  const [loadError, setLoadError] = useState('')

  const [step, setStep] = useState<Step>('compose')
  const [subject, setSubject] = useState('')
  const [body, setBody] = useState('')
  const [audience, setAudience] = useState<Audience>('all')
  const [individualIds, setIndividualIds] = useState<Set<string>>(new Set())
  const [search, setSearch] = useState('')

  const [actionError, setActionError] = useState('')
  const [previewLoading, setPreviewLoading] = useState(false)
  const [previewData, setPreviewData] = useState<PreviewData | null>(null)
  const [sending, setSending] = useState(false)
  const [sendResult, setSendResult] = useState<SendResult | null>(null)
  const [testSending, setTestSending] = useState(false)
  const [testMessage, setTestMessage] = useState('')

  useEffect(() => {
    supabase.auth.getUser().then(async ({ data: { user } }) => {
      if (!user) { router.push('/admin/login'); return }
      const { data: admin } = await supabase.from('admins').select('id').eq('user_id', user.id).maybeSingle()
      if (!admin) { router.push('/dashboard'); return }
      setChecking(false)
    })
  }, [router])

  useEffect(() => {
    if (checking) return
    fetch('/api/admin/professionals')
      .then(async res => {
        const json = await res.json()
        if (!res.ok) throw new Error(json.error || 'Falha ao carregar profissionais')
        setProfessionals(json.professionals)
      })
      .catch(err => setLoadError(err instanceof Error ? err.message : 'Falha ao carregar profissionais'))
      .finally(() => setLoadingProfs(false))
  }, [checking])

  const activeProfs = useMemo(() => professionals.filter(p => p.active), [professionals])
  const audienceCounts = useMemo(() => ({
    all: activeProfs.length,
    trial: activeProfs.filter(p => p.effective_plan === 'trial').length,
    free: activeProfs.filter(p => p.effective_plan === 'free').length,
    paying: activeProfs.filter(p => p.effective_plan === 'starter' || p.effective_plan === 'pro').length,
    individual: individualIds.size,
  }), [activeProfs, individualIds])

  const resolvedIds = useMemo(() => {
    if (audience === 'all') return activeProfs.map(p => p.id)
    if (audience === 'trial') return activeProfs.filter(p => p.effective_plan === 'trial').map(p => p.id)
    if (audience === 'free') return activeProfs.filter(p => p.effective_plan === 'free').map(p => p.id)
    if (audience === 'paying') return activeProfs.filter(p => p.effective_plan === 'starter' || p.effective_plan === 'pro').map(p => p.id)
    return Array.from(individualIds)
  }, [audience, activeProfs, individualIds])

  const searchResults = useMemo(() => {
    const q = search.trim().toLowerCase()
    if (!q) return activeProfs
    return activeProfs.filter(p => p.name.toLowerCase().includes(q) || (p.email || '').toLowerCase().includes(q))
  }, [activeProfs, search])

  function toggleIndividual(id: string) {
    setIndividualIds(prev => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id); else next.add(id)
      return next
    })
  }

  const canCompose = subject.trim().length > 0 && body.trim().length > 0

  async function handlePreview() {
    setActionError('')
    setPreviewLoading(true)
    try {
      const res = await fetch('/api/admin/emails/preview', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ subject, body, professionalIds: resolvedIds }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Falha ao pré-visualizar')
      setPreviewData(json)
      setStep('preview')
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Falha ao pré-visualizar')
    } finally {
      setPreviewLoading(false)
    }
  }

  async function handleConfirmSend() {
    setActionError('')
    setSending(true)
    try {
      const res = await fetch('/api/admin/emails/send', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ subject, body, professionalIds: resolvedIds }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Falha ao enviar')
      setSendResult(json)
      setStep('done')
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Falha ao enviar')
    } finally {
      setSending(false)
    }
  }

  async function handleSendTest() {
    setTestMessage('')
    setTestSending(true)
    try {
      const res = await fetch('/api/admin/emails/send-test', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ subject, body }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Falha ao enviar o teste')
      setTestMessage('Teste enviado para a tua conta.')
    } catch (err) {
      setTestMessage(err instanceof Error ? `Falha: ${err.message}` : 'Falha ao enviar o teste')
    } finally {
      setTestSending(false)
    }
  }

  function startNewEmail() {
    setSubject(''); setBody(''); setAudience('all'); setIndividualIds(new Set())
    setPreviewData(null); setSendResult(null); setTestMessage(''); setActionError('')
    setStep('compose')
  }

  if (checking) return (
    <div className="min-h-screen flex items-center justify-center" style={{ background: '#0a0c1a' }}>
      <Loader2 className="animate-spin text-indigo-500" size={32} />
    </div>
  )

  return (
    <div className="min-h-screen" style={{ background: '#0a0c1a' }}>
      <div style={{ background: '#0d0f1e', borderBottom: '1px solid rgba(255,255,255,0.06)' }}>
        <div className="max-w-4xl mx-auto px-6 py-4 flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl flex items-center justify-center" style={{ background: 'linear-gradient(135deg, #f59e0b, #ef4444)' }}>
                <Shield size={18} className="text-white" />
              </div>
              <div>
                <h1 className="font-black text-white">Admin</h1>
                <p className="text-xs text-gray-600">FaçoPorTi — Enviar email</p>
              </div>
            </div>
            <button onClick={() => supabase.auth.signOut().then(() => router.push('/admin/login'))} className="flex items-center gap-1.5 text-xs text-gray-500 hover:text-gray-300 transition-colors">
              <LogOut size={14} /> Sair
            </button>
          </div>
          <AdminNav active="emails" />
        </div>
      </div>

      <div className="max-w-4xl mx-auto px-6 py-8 space-y-6">
        <button onClick={() => router.push('/admin/emails')} className="flex items-center gap-1.5 text-xs text-gray-500 hover:text-gray-300">
          <ArrowLeft size={14} /> Voltar a Emails enviados
        </button>

        {step === 'compose' && (
          <>
            <Section title="Compor" icon={<Send size={16} />}>
              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-gray-400 mb-1">Assunto</label>
                  <input value={subject} onChange={e => setSubject(e.target.value)} className="w-full rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none" style={inputStyle} placeholder="Assunto do email" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-400 mb-1">Texto</label>
                  <textarea value={body} onChange={e => setBody(e.target.value)} rows={8} className="w-full rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none" style={inputStyle} placeholder="Texto do email — usa o template visual normal da plataforma." />
                </div>
                <div className="flex items-center gap-3">
                  <button onClick={handleSendTest} disabled={!canCompose || testSending}
                    className="text-xs font-bold px-3 py-2 rounded-lg disabled:opacity-40"
                    style={{ background: 'rgba(255,255,255,0.06)', color: '#e2e8f0' }}>
                    {testSending ? 'A enviar...' : 'Enviar teste para mim'}
                  </button>
                  {testMessage && <span className="text-xs" style={{ color: testMessage.startsWith('Falha') ? '#f87171' : '#34d399' }}>{testMessage}</span>}
                </div>
              </div>
            </Section>

            <Section title="Destinatários" icon={<Send size={16} />}>
              {loadingProfs ? (
                <p className="text-sm text-gray-500">A carregar profissionais...</p>
              ) : loadError ? (
                <p className="text-sm" style={{ color: '#f87171' }}>{loadError}</p>
              ) : (
                <div className="space-y-4">
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {(['all', 'trial', 'free', 'paying', 'individual'] as Audience[]).map(a => (
                      <button key={a} onClick={() => setAudience(a)}
                        className="text-left text-xs font-semibold px-3 py-2.5 rounded-xl transition-colors"
                        style={audience === a
                          ? { background: 'rgba(129,140,248,0.15)', color: '#818cf8', border: '1px solid rgba(129,140,248,0.4)' }
                          : { ...inputStyle, color: '#94a3b8' }}>
                        <div>{AUDIENCE_LABELS[a]}</div>
                        <div className="text-base font-black mt-0.5" style={{ color: audience === a ? '#818cf8' : '#fff' }}>{audienceCounts[a]}</div>
                      </button>
                    ))}
                  </div>

                  {audience === 'individual' && (
                    <div className="pt-2" style={{ borderTop: '1px solid rgba(255,255,255,0.06)' }}>
                      <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Pesquisar por nome ou email..."
                        className="w-full rounded-xl px-4 py-2 text-sm text-white focus:outline-none mb-3" style={inputStyle} />
                      <div className="max-h-64 overflow-y-auto space-y-1">
                        {searchResults.map(p => (
                          <label key={p.id} className="flex items-center gap-2 text-sm py-1.5 px-2 rounded-lg hover:bg-white/[0.03] cursor-pointer">
                            <input type="checkbox" checked={individualIds.has(p.id)} onChange={() => toggleIndividual(p.id)} />
                            <span className="text-white">{p.name}</span>
                            <span className="text-gray-500 text-xs">{p.email || 'sem email'}</span>
                          </label>
                        ))}
                        {searchResults.length === 0 && <p className="text-sm text-gray-500 py-2">Nenhum profissional encontrado.</p>}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </Section>

            {actionError && <p className="text-sm" style={{ color: '#f87171' }}>{actionError}</p>}

            <button onClick={handlePreview} disabled={!canCompose || resolvedIds.length === 0 || previewLoading}
              className="w-full py-3 rounded-xl font-bold text-sm disabled:opacity-40"
              style={{ background: 'linear-gradient(135deg,#6366f1,#8b5cf6)', color: 'white' }}>
              {previewLoading ? 'A preparar pré-visualização...' : `Pré-visualizar (${resolvedIds.length} destinatário${resolvedIds.length === 1 ? '' : 's'})`}
            </button>
          </>
        )}

        {step === 'preview' && previewData && (
          <>
            <Section title={`Pré-visualização — ${previewData.total} destinatário${previewData.total === 1 ? '' : 's'}`} icon={<Send size={16} />}>
              <div className="space-y-4">
                <div>
                  <p className="text-xs font-semibold text-gray-500 mb-2 uppercase tracking-wide">Lista exata de destinatários ({previewData.total})</p>
                  <div className="max-h-40 overflow-y-auto rounded-xl p-3 space-y-1" style={inputStyle}>
                    {previewData.recipients.map(r => (
                      <div key={r.id} className="text-sm text-gray-300">{r.name} <span className="text-gray-500 text-xs">{r.email}</span></div>
                    ))}
                  </div>
                  {previewData.skippedNoEmail > 0 && (
                    <p className="text-xs mt-2" style={{ color: '#fbbf24' }}>
                      {previewData.skippedNoEmail} profissional(is) selecionado(s) sem email registado — não entram no envio.
                    </p>
                  )}
                </div>
                <div>
                  <p className="text-xs font-semibold text-gray-500 mb-2 uppercase tracking-wide">Email final</p>
                  <p className="text-sm text-white font-semibold mb-2">Assunto: {previewData.subject}</p>
                  <div className="rounded-xl overflow-hidden border" style={{ borderColor: 'rgba(255,255,255,0.1)' }}>
                    <div dangerouslySetInnerHTML={{ __html: previewData.html }} />
                  </div>
                </div>
              </div>
            </Section>

            {actionError && <p className="text-sm" style={{ color: '#f87171' }}>{actionError}</p>}

            <div className="flex items-center gap-3">
              <button onClick={() => setStep('compose')} className="flex-1 py-3 rounded-xl font-bold text-sm" style={{ background: 'rgba(255,255,255,0.06)', color: '#e2e8f0' }}>
                Voltar a editar
              </button>
              <button onClick={handleConfirmSend} disabled={sending}
                className="flex-1 py-3 rounded-xl font-bold text-sm disabled:opacity-40"
                style={{ background: 'linear-gradient(135deg,#ef4444,#f97316)', color: 'white' }}>
                {sending ? 'A enviar...' : `Confirmar e enviar a ${previewData.total} pessoa${previewData.total === 1 ? '' : 's'}`}
              </button>
            </div>
          </>
        )}

        {step === 'done' && sendResult && (
          <Section title="Envio concluído" icon={<CheckCircle size={16} />}>
            <div className="flex items-center gap-6 mb-4">
              <div><div className="text-2xl font-black" style={{ color: '#34d399' }}>{sendResult.sent}</div><div className="text-xs text-gray-500">Enviados</div></div>
              <div><div className="text-2xl font-black" style={{ color: sendResult.failed > 0 ? '#f87171' : '#64748b' }}>{sendResult.failed}</div><div className="text-xs text-gray-500">Falhados</div></div>
            </div>
            <div className="space-y-1.5 mb-5">
              {sendResult.results.map(r => (
                <div key={r.professionalId} className="flex items-center gap-2 text-sm">
                  {r.status === 'sent' ? <CheckCircle size={14} color="#34d399" /> : <XCircle size={14} color="#f87171" />}
                  <span className="text-gray-300">{r.name}</span>
                  {r.reason && <span className="text-gray-500 text-xs">— {r.reason}</span>}
                </div>
              ))}
            </div>
            <button onClick={startNewEmail} className="w-full py-3 rounded-xl font-bold text-sm" style={{ background: 'rgba(129,140,248,0.15)', color: '#818cf8' }}>
              Novo email
            </button>
          </Section>
        )}
      </div>
    </div>
  )
}
