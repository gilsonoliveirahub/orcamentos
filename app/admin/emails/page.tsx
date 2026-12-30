'use client'

import { useEffect, useMemo, useState, useTransition } from 'react'
import { supabase } from '@/lib/supabase'
import { useRouter } from 'next/navigation'
import { Shield, LogOut, Loader2, Mail, AlertTriangle, Send } from 'lucide-react'
import AdminNav from '@/components/admin/AdminNav'
import { Section, cardStyle, fmtDateTime } from '@/components/admin/AdminFicha'

type StepCounts = { sent: number; skipped: number; failed: number; today: { sent: number; skipped: number; failed: number } }
type MissingProf = { id: string; name: string; slug: string | null; status: string | null; reason: string | null }
type Entry = { id: string; professionalId: string; professionalName: string; professionalSlug: string | null; step: string; status: string; reason: string | null; subject: string | null; createdAt: string }
type MissingOrError = { professionalId: string; name: string; slug: string | null; step: string; kind: 'devido' | 'falhado'; dueDate: string; reason: string | null }

type Data = {
  today: { professionalsCreated: number; welcomeSent: number; missing: MissingProf[] }
  total: { professionalsCreated: number; welcomeSent: number; missing: MissingProf[] }
  byStep: Record<'welcome' | 'day2' | 'day5' | 'day7', StepCounts>
  missingOrError: MissingOrError[]
  entries: Entry[]
}

const STEP_LABELS: Record<string, string> = { welcome: 'Email 0 — Boas-vindas', day2: 'Email 1 — Dia 2', day5: 'Email 2 — Dia 5', day7: 'Email 3 — Dia 7', correction: 'Correção', manual: 'Envio avulso' }
const STATUS_LABELS: Record<string, string> = { sent: 'Enviado', skipped: 'Ignorado', failed: 'Falhado' }
const STATUS_COLOR: Record<string, string> = { sent: '#34d399', skipped: '#64748b', failed: '#f87171' }
const STEP_ORDER = ['welcome', 'day2', 'day5', 'day7'] as const

function ProfLink({ id, name, router }: { id: string; name: string; router: ReturnType<typeof useRouter> }) {
  return (
    <button onClick={() => router.push(`/admin/profissionais/${id}`)} className="text-indigo-400 hover:text-indigo-300 font-semibold text-left">
      {name}
    </button>
  )
}

function MismatchList({ missing, router }: { missing: MissingProf[]; router: ReturnType<typeof useRouter> }) {
  if (missing.length === 0) return null
  return (
    <div className="mt-3 pt-3 space-y-1.5" style={{ borderTop: '1px solid rgba(255,255,255,0.06)' }}>
      <p className="text-xs font-semibold" style={{ color: '#fbbf24' }}>Sem Email 0 registado como enviado:</p>
      {missing.map(m => (
        <div key={m.id} className="text-xs text-gray-400 flex items-center gap-2 flex-wrap">
          <ProfLink id={m.id} name={m.name} router={router} />
          {m.status
            ? <span>— {STATUS_LABELS[m.status] || m.status}{m.reason ? ` (${m.reason})` : ''}</span>
            : <span>— nunca tentado</span>}
        </div>
      ))}
    </div>
  )
}

export default function AdminEmailsPage() {
  const router = useRouter()
  const [checking, setChecking] = useState(true)
  const [loading, setLoading] = useState(true)
  const [, startTransition] = useTransition()
  const [data, setData] = useState<Data | null>(null)
  const [error, setError] = useState('')
  const [stepFilter, setStepFilter] = useState('')
  const [statusFilter, setStatusFilter] = useState('')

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
    startTransition(() => { setLoading(true); setError('') })
    fetch('/api/admin/email-log')
      .then(async res => {
        const json = await res.json()
        if (!res.ok) throw new Error(json.error || 'Falha ao carregar emails enviados')
        setData(json)
      })
      .catch(err => setError(err instanceof Error ? err.message : 'Falha ao carregar emails enviados'))
      .finally(() => setLoading(false))
  }, [checking])

  const filteredEntries = useMemo(() => {
    if (!data) return []
    return data.entries.filter(e => (!stepFilter || e.step === stepFilter) && (!statusFilter || e.status === statusFilter))
  }, [data, stepFilter, statusFilter])

  if (checking || loading) return (
    <div className="min-h-screen flex items-center justify-center" style={{ background: '#0a0c1a' }}>
      <Loader2 className="animate-spin text-indigo-500" size={32} />
    </div>
  )

  if (error || !data) {
    return (
      <div className="min-h-screen flex items-center justify-center" style={{ background: '#0a0c1a' }}>
        <p className="text-sm" style={{ color: '#f87171' }}>{error || 'Falha ao carregar'}</p>
      </div>
    )
  }

  return (
    <div className="min-h-screen" style={{ background: '#0a0c1a' }}>
      <div style={{ background: '#0d0f1e', borderBottom: '1px solid rgba(255,255,255,0.06)' }}>
        <div className="max-w-6xl mx-auto px-6 py-4 flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl flex items-center justify-center" style={{ background: 'linear-gradient(135deg, #f59e0b, #ef4444)' }}>
                <Shield size={18} className="text-white" />
              </div>
              <div>
                <h1 className="font-black text-white">Admin</h1>
                <p className="text-xs text-gray-600">FaçoPorTi — Emails enviados</p>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <button onClick={() => router.push('/admin/emails/enviar')}
                className="flex items-center gap-1.5 text-xs font-bold px-3 py-1.5 rounded-lg transition-colors"
                style={{ background: 'rgba(129,140,248,0.15)', color: '#818cf8' }}>
                <Send size={14} /> Enviar email
              </button>
              <button onClick={() => supabase.auth.signOut().then(() => router.push('/admin/login'))} className="flex items-center gap-1.5 text-xs text-gray-500 hover:text-gray-300 transition-colors">
                <LogOut size={14} /> Sair
              </button>
            </div>
          </div>
          <AdminNav active="emails" />
        </div>
      </div>

      <div className="max-w-6xl mx-auto px-6 py-8 space-y-6">

        {/* Resumo de hoje + total — cruzamento criados vs Email 0 enviado */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="rounded-2xl p-5" style={cardStyle}>
            <h2 className="text-sm font-bold text-gray-400 mb-3">Hoje</h2>
            <div className="flex items-center gap-6">
              <div>
                <div className="text-2xl font-black text-white">{data.today.professionalsCreated}</div>
                <div className="text-xs text-gray-500">Perfis criados</div>
              </div>
              <div>
                <div className="text-2xl font-black" style={{ color: data.today.professionalsCreated === data.today.welcomeSent ? '#34d399' : '#f87171' }}>
                  {data.today.welcomeSent}
                </div>
                <div className="text-xs text-gray-500">Boas-vindas enviados</div>
              </div>
            </div>
            <MismatchList missing={data.today.missing} router={router} />
          </div>

          <div className="rounded-2xl p-5" style={cardStyle}>
            <h2 className="text-sm font-bold text-gray-400 mb-3">Total</h2>
            <div className="flex items-center gap-6">
              <div>
                <div className="text-2xl font-black text-white">{data.total.professionalsCreated}</div>
                <div className="text-xs text-gray-500">Perfis criados</div>
              </div>
              <div>
                <div className="text-2xl font-black" style={{ color: data.total.professionalsCreated === data.total.welcomeSent ? '#34d399' : '#f87171' }}>
                  {data.total.welcomeSent}
                </div>
                <div className="text-xs text-gray-500">Boas-vindas enviados</div>
              </div>
            </div>
            <MismatchList missing={data.total.missing} router={router} />
          </div>
        </div>

        {/* Em falta ou com erro */}
        <Section title="Em falta ou com erro" icon={<AlertTriangle size={16} />}>
          {data.missingOrError.length === 0 ? (
            <p className="text-sm text-gray-500">Nada em falta nem com erro neste momento.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-xs text-gray-500 text-left">
                    <th className="pb-2 pr-4">Profissional</th>
                    <th className="pb-2 pr-4">Passo</th>
                    <th className="pb-2 pr-4">Estado</th>
                    <th className="pb-2 pr-4">Devia ter saído em</th>
                    <th className="pb-2">Motivo</th>
                  </tr>
                </thead>
                <tbody>
                  {data.missingOrError.map((m, i) => (
                    <tr key={`${m.professionalId}-${m.step}-${i}`} style={{ borderTop: '1px solid rgba(255,255,255,0.04)' }}>
                      <td className="py-2 pr-4"><ProfLink id={m.professionalId} name={m.name} router={router} /></td>
                      <td className="py-2 pr-4 text-gray-300">{STEP_LABELS[m.step] || m.step}</td>
                      <td className="py-2 pr-4 font-semibold" style={{ color: m.kind === 'falhado' ? '#f87171' : '#fbbf24' }}>
                        {m.kind === 'falhado' ? 'Falhado' : 'Devido, por enviar'}
                      </td>
                      <td className="py-2 pr-4 text-gray-500">{fmtDateTime(m.dueDate)}</td>
                      <td className="py-2 text-gray-500">{m.reason || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Section>

        {/* Contadores por passo */}
        <Section title="Por passo" icon={<Mail size={16} />}>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-xs text-gray-500 text-left">
                  <th className="pb-2 pr-4">Passo</th>
                  <th className="pb-2 pr-4">Enviados</th>
                  <th className="pb-2 pr-4">Enviados hoje</th>
                  <th className="pb-2 pr-4">Ignorados</th>
                  <th className="pb-2 pr-4">Ignorados hoje</th>
                  <th className="pb-2 pr-4">Falhados</th>
                  <th className="pb-2">Falhados hoje</th>
                </tr>
              </thead>
              <tbody>
                {STEP_ORDER.map(step => {
                  const c = data.byStep[step]
                  return (
                    <tr key={step} style={{ borderTop: '1px solid rgba(255,255,255,0.04)' }}>
                      <td className="py-2 pr-4 text-white font-semibold">{STEP_LABELS[step]}</td>
                      <td className="py-2 pr-4" style={{ color: '#34d399' }}>{c.sent}</td>
                      <td className="py-2 pr-4" style={{ color: '#34d399' }}>{c.today.sent}</td>
                      <td className="py-2 pr-4 text-gray-400">{c.skipped}</td>
                      <td className="py-2 pr-4 text-gray-400">{c.today.skipped}</td>
                      <td className="py-2 pr-4" style={{ color: c.failed > 0 ? '#f87171' : '#64748b' }}>{c.failed}</td>
                      <td className="py-2" style={{ color: c.today.failed > 0 ? '#f87171' : '#64748b' }}>{c.today.failed}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </Section>

        {/* Lista cronológica + filtros */}
        <Section title={`Todos os registos (${filteredEntries.length})`} icon={<Mail size={16} />}>
          <div className="flex items-center gap-3 mb-4">
            <select value={stepFilter} onChange={e => setStepFilter(e.target.value)} className="bg-transparent border rounded-lg px-2 py-1.5 text-sm text-white" style={{ borderColor: 'rgba(255,255,255,0.1)' }}>
              <option value="">Todos os passos</option>
              {Object.entries(STEP_LABELS).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
            </select>
            <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)} className="bg-transparent border rounded-lg px-2 py-1.5 text-sm text-white" style={{ borderColor: 'rgba(255,255,255,0.1)' }}>
              <option value="">Todos os estados</option>
              {Object.entries(STATUS_LABELS).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
            </select>
          </div>

          {filteredEntries.length === 0 ? (
            <p className="text-sm text-gray-500">Nenhum registo com estes filtros.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-xs text-gray-500 text-left">
                    <th className="pb-2 pr-4">Profissional</th>
                    <th className="pb-2 pr-4">Passo</th>
                    <th className="pb-2 pr-4">Assunto</th>
                    <th className="pb-2 pr-4">Estado</th>
                    <th className="pb-2 pr-4">Motivo</th>
                    <th className="pb-2">Data/hora</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredEntries.map(e => (
                    <tr key={e.id} style={{ borderTop: '1px solid rgba(255,255,255,0.04)' }}>
                      <td className="py-2 pr-4"><ProfLink id={e.professionalId} name={e.professionalName} router={router} /></td>
                      <td className="py-2 pr-4 text-gray-300">{STEP_LABELS[e.step] || e.step}</td>
                      <td className="py-2 pr-4 text-gray-500">{e.subject || '—'}</td>
                      <td className="py-2 pr-4 font-semibold" style={{ color: STATUS_COLOR[e.status] || '#94a3b8' }}>{STATUS_LABELS[e.status] || e.status}</td>
                      <td className="py-2 pr-4 text-gray-500">{e.reason || '—'}</td>
                      <td className="py-2 text-gray-500">{fmtDateTime(e.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Section>
      </div>
    </div>
  )
}
