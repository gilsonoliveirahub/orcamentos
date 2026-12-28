'use client'

import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { ArrowLeft, TrendingUp, Users, Euro, CheckCircle, Clock, Target, Zap, Eye, MousePointerClick, MessageCircle, ShieldCheck, Timer, FileText, Trophy, ShoppingCart } from 'lucide-react'
import { useRouter } from 'next/navigation'
import { calcFaturacaoReal } from '@/lib/closed-value-stats'
import { computeReliabilityScore } from '@/lib/reliability'
import { computeAvgResponseHours, computeConversionRate } from '@/lib/conversion'
import { computeProposalRate } from '@/lib/lead-funnel'
import { groupPerformance } from '@/lib/lead-performance'
import { comparePeriods, type Period } from '@/lib/period-balance'
import { summarizeAIVisibility } from '@/lib/ai-visibility'
import { summarizeLeadEconomics } from '@/lib/lead-economics'

type FunnelData = {
  totals: { page_view: number; quote_cta_click: number; request_started: number; request_completed: number; whatsapp_click: number; email_click: number }
  conversion: { view_to_completed: number }
  unique_visitors: { by_day: Array<{ day: string; unique_visitors: number }>; daily_sum: number }
  by_origin_channel?: Array<{ origin_channel: string; event_count: number }>
}

export default function StatsPage() {
  const router = useRouter()
  const [leads, setLeads] = useState<any[]>([])
  const [quotes, setQuotes] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [funnel, setFunnel] = useState<FunnelData | null>(null)
  const [funnelLoading, setFunnelLoading] = useState(true)
  const [period, setPeriod] = useState<Period>('mes')

  useEffect(() => {
    // Estatísticas avançadas são exclusivas do plano Pro (decisão de
    // negócio) — Free e Starter são redirecionados para /upgrade, mesmo
    // padrão já usado em app/leads/[id]/page.tsx para o gate de plano free.
    // "loading" fica true durante o redirecionamento, por isso nunca chega
    // a mostrar o conteúdo da página a quem não tem acesso.
    supabase.auth.getUser().then(async ({ data: { user } }) => {
      if (!user) { router.replace('/login'); return }
      const { data: prof } = await supabase.from('professionals').select('plan').eq('user_id', user.id).maybeSingle()
      if (!prof || prof.plan !== 'pro') {
        router.replace('/upgrade')
        return
      }

      // dashboard_leads() (RPC) — nunca select direto: um lead do link
      // pessoal ainda não aberto pelo profissional ficou invisível para
      // select('*') direto (RLS exige lead_is_authorized), mas esta função
      // devolve sempre o resumo de TODOS os leads do profissional (aberto ou
      // não), o que é o que as métricas agregadas aqui precisam — nenhum dos
      // cálculos nesta página usa nome/telefone/notas.
      const [{ data: l }, { data: q }] = await Promise.all([
        supabase.rpc('dashboard_leads'),
        supabase.from('quotes').select('*'),
      ])
      const sorted = [...(l || [])].sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime())
      setLeads(sorted)
      setQuotes(q || [])
      setLoading(false)

      fetch('/api/professional/metrics')
        .then(res => res.ok ? res.json() : null)
        .then(json => setFunnel(json))
        .catch(() => setFunnel(null))
        .finally(() => setFunnelLoading(false))
    })
  }, [router])

  if (loading) return (
    <div className="min-h-screen flex items-center justify-center" style={{ background: '#0a0c1a' }}>
      <div className="w-8 h-8 border-4 border-indigo-900 border-t-indigo-500 rounded-full animate-spin" />
    </div>
  )

  const totalLeads = leads.length
  const fechados = leads.filter(l => l.status === 'fechado')
  const perdidos = leads.filter(l => l.status === 'perdido')
  const ativos = leads.filter(l => !['fechado', 'perdido'].includes(l.status))
  const conversao = totalLeads > 0 ? Math.round((fechados.length / totalLeads) * 100) : 0

  // Pipeline mantém-se pela estimativa (só faz sentido para trabalho ainda
  // não fechado nem perdido — ver dashboard/page.tsx, mesma definição).
  // Faturação/ticket médio nunca usam esta estimativa como fallback — só
  // leads.valor_fechado realmente informado.
  const faturacaoPotencial = quotes
    .filter(q => ativos.some(l => l.id === q.lead_id))
    .reduce((sum, q) => sum + ((q.valor_min + q.valor_max) / 2), 0)
  const { faturacaoReal, ticketMedio, comValorCount, totalFechados } = calcFaturacaoReal(fechados)
  // Fiabilidade de processo — leva os pedidos a um estado terminal
  // (fechado/perdido) em vez de os deixar por resolver. Não é a mesma coisa
  // que a nota das reviews (isso é qualidade do trabalho, não do processo).
  const reliability = computeReliabilityScore(leads)
  const reliabilityDecided = reliability.resolved + reliability.abandoned
  const coberturaValorLabel = totalFechados > 0
    ? `${comValorCount} de ${totalFechados} trabalhos com valor registado`
    : 'sem obras fechadas ainda'

  // Velocidade de resposta — só considera leads do link pessoal (têm
  // opened_at); leads do marketplace autorizam por aquisição, não por
  // abertura, por isso nunca entram nesta média.
  const avgResponseHours = computeAvgResponseHours(leads)

  // Lead → Proposta: não há histórico de transições de estado gravado, por
  // isso usa-se o artefacto real (existe uma linha em `quotes`) em vez de
  // tentar adivinhar pelo estado atual.
  const proposalStats = computeProposalRate(leads, quotes)

  // Fechado vs. Perdido — só entre os já decididos (nunca conta os ainda em
  // aberto). Distinto da CONVERSÃO acima, que divide pelo total de leads.
  const winRate = computeConversionRate(leads)
  const winRateDecided = fechados.length + perdidos.length

  // Desempenho por especialidade/origem — só mostra grupos com amostra
  // mínima (lib/lead-performance.ts), nunca finge precisão com 1 ou 2 leads.
  const performanceByType = groupPerformance(leads, l => l.metadata?.tipo_trabalho || l.q1_tipo_trabalho || 'Outro')
  const performanceByOrigin = groupPerformance(leads, l => l.source === 'marketplace' ? 'Marketplace' : 'Link pessoal')

  // Valor económico dos leads adquiridos no marketplace — só quando o
  // profissional realmente os usa. O custo em créditos gasto por lead não
  // é mostrado aqui de propósito: marketplace_credits é só um saldo
  // corrente, sem histórico do preço pago (lib/lead-economics.ts,
  // LEAD_COST_DATA_GAP) — mostrar isso seria inventar um número.
  const leadEconomics = summarizeLeadEconomics(leads)

  // Balanço por período — mesmos dados, só numa janela de tempo. "Fechados"
  // conta pela data em que o lead foi marcado como tal (updated_at), por
  // isso manter os leads atualizados afeta diretamente este balanço.
  const periodComparison = comparePeriods(leads, period)

  // Tempo médio para fechar (dias)
  const tempoMedio = fechados.length > 0
    ? Math.round(fechados.reduce((sum, l) => {
        const dias = (new Date(l.updated_at || l.created_at).getTime() - new Date(l.created_at).getTime()) / 86400000
        return sum + dias
      }, 0) / fechados.length)
    : 0

  // Leads dos últimos 30 dias
  const now30 = new Date(); now30.setDate(now30.getDate() - 30)
  const leadsUltimos30 = leads.filter(l => new Date(l.created_at) > now30).length

  // Por mês (últimos 6 meses)
  const now = new Date()
  const meses = Array.from({ length: 6 }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() - (5 - i), 1)
    return { label: d.toLocaleDateString('pt-PT', { month: 'short' }), year: d.getFullYear(), month: d.getMonth() }
  })
  const leadsPorMes = meses.map(m => ({
    ...m,
    total: leads.filter(l => { const d = new Date(l.created_at); return d.getFullYear() === m.year && d.getMonth() === m.month }).length,
    fechados: fechados.filter(l => { const d = new Date(l.created_at); return d.getFullYear() === m.year && d.getMonth() === m.month }).length,
  }))
  const maxCount = Math.max(...leadsPorMes.map(m => m.total), 1)

  // Por estado
  const porStatus = [
    { id: 'novo', label: 'Novo', color: '#6366f1' },
    { id: 'qualificado', label: 'Qualificado', color: '#f59e0b' },
    { id: 'visita', label: 'Visita', color: '#3b82f6' },
    { id: 'proposta', label: 'Proposta', color: '#8b5cf6' },
    { id: 'fechado', label: 'Fechado', color: '#10b981' },
    { id: 'perdido', label: 'Perdido', color: '#ef4444' },
  ].map(s => ({ ...s, count: leads.filter(l => l.status === s.id).length })).filter(s => s.count > 0)

  // Por especialidade / tipo de trabalho
  const porTipo = Object.entries(
    leads.reduce((acc: Record<string, number>, l) => {
      const tipo = l.metadata?.tipo_trabalho || l.q1_tipo_trabalho || 'Outro'
      acc[tipo] = (acc[tipo] || 0) + 1
      return acc
    }, {})
  ).sort((a, b) => b[1] - a[1]).slice(0, 5)

  const kpiStyle = { background: '#0d0f1e', border: '1px solid rgba(255,255,255,0.07)' }

  return (
    <div className="min-h-screen" style={{ background: '#0a0c1a' }}>
      <div style={{ background: '#0d0f1e', borderBottom: '1px solid rgba(255,255,255,0.06)' }}>
        <div className="max-w-2xl mx-auto px-6 py-4 flex items-center gap-4">
          <button onClick={() => router.push('/dashboard')} className="text-gray-500 hover:text-white transition-colors">
            <ArrowLeft size={20} />
          </button>
          <div>
            <h1 className="text-lg font-black text-white">Estatísticas</h1>
            <p className="text-gray-500 text-xs">Resumo do negócio</p>
          </div>
        </div>
      </div>

      <div className="max-w-2xl mx-auto p-6 space-y-5">

        {/* Balanço por período — mesmos dados de sempre, só numa janela de
            tempo, com comparação ao período anterior equivalente. */}
        <div className="rounded-2xl p-5" style={kpiStyle}>
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-bold text-gray-400">Balanço do Negócio</h2>
            <div className="flex gap-1 rounded-xl p-1" style={{ background: 'rgba(255,255,255,0.04)' }}>
              {([
                { id: 'semana', label: 'Semana' },
                { id: 'mes', label: 'Mês' },
                { id: 'ano', label: 'Ano' },
              ] as const).map(p => (
                <button key={p.id} onClick={() => setPeriod(p.id)}
                  className="text-xs font-bold px-3 py-1.5 rounded-lg transition-all"
                  style={period === p.id
                    ? { background: 'linear-gradient(135deg, #6366f1, #8b5cf6)', color: '#fff' }
                    : { color: '#64748b' }}>
                  {p.label}
                </button>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            {[
              { label: 'Trabalhos fechados', value: periodComparison.current.fechados, delta: periodComparison.deltaPercent.fechados },
              { label: 'Faturação real', value: `€${Math.round(periodComparison.current.faturacaoReal)}`, delta: periodComparison.deltaPercent.faturacaoReal },
              { label: 'Ticket médio real', value: `€${periodComparison.current.ticketMedio}`, delta: periodComparison.deltaPercent.ticketMedio },
              {
                label: 'Conversão',
                value: periodComparison.current.conversionRate !== null ? `${Math.round(periodComparison.current.conversionRate * 100)}%` : '—',
                delta: null,
              },
            ].map((m, i) => (
              <div key={i}>
                <div className="text-xl font-black text-white">{m.value}</div>
                <div className="text-xs text-gray-500 mb-1">{m.label}</div>
                {m.delta !== null && (
                  <span className="text-xs font-bold" style={{ color: m.delta >= 0 ? '#34d399' : '#f87171' }}>
                    {m.delta >= 0 ? '↑' : '↓'} {Math.abs(Math.round(m.delta))}% vs período anterior
                  </span>
                )}
              </div>
            ))}
          </div>
          <p className="text-xs text-gray-600 mt-4">
            Fechados contam pela data em que marcaste o lead como fechado — mantê-los atualizados torna este balanço mais fiel ao teu negócio real.
          </p>
        </div>

        {/* KPIs principais */}
        <div className="grid grid-cols-2 gap-3">
          {[
            { icon: <Users size={15} className="text-indigo-400" />, label: 'TOTAL LEADS', value: totalLeads, sub: `${leadsUltimos30} nos últimos 30 dias`, color: '#818cf8' },
            { icon: <CheckCircle size={15} className="text-emerald-400" />, label: 'CONVERSÃO', value: `${conversao}%`, sub: `${fechados.length} fechados`, color: '#34d399' },
            { icon: <Euro size={15} className="text-green-400" />, label: 'FATURAÇÃO REAL', value: `€${Math.round(faturacaoReal)}`, sub: coberturaValorLabel, color: '#4ade80' },
            { icon: <TrendingUp size={15} className="text-amber-400" />, label: 'PIPELINE', value: `€${Math.round(faturacaoPotencial)}`, sub: `${ativos.length} ativos`, color: '#fbbf24' },
            { icon: <Target size={15} className="text-purple-400" />, label: 'TICKET MÉDIO', value: `€${ticketMedio}`, sub: 'por obra com valor', color: '#c084fc' },
            { icon: <Clock size={15} className="text-blue-400" />, label: 'TEMPO FECHO', value: tempoMedio > 0 ? `${tempoMedio}d` : '—', sub: 'média para fechar', color: '#60a5fa' },
            { icon: <Zap size={15} className="text-red-400" />, label: 'PERDIDOS', value: perdidos.length, sub: `${totalLeads > 0 ? Math.round(perdidos.length / totalLeads * 100) : 0}% do total`, color: '#f87171' },
            { icon: <CheckCircle size={15} className="text-cyan-400" />, label: 'EM CURSO', value: ativos.length, sub: 'leads ativos', color: '#22d3ee' },
            ...(reliabilityDecided > 0 ? [{
              icon: <ShieldCheck size={15} className="text-teal-400" />,
              label: 'FIABILIDADE',
              value: `${Math.round(reliability.score * 100)}%`,
              sub: `${reliability.abandoned} pedido${reliability.abandoned === 1 ? '' : 's'} nunca resolvido${reliability.abandoned === 1 ? '' : 's'}`,
              color: '#2dd4bf',
            }] : []),
            ...(avgResponseHours !== null ? [{
              icon: <Timer size={15} className="text-sky-400" />,
              label: 'RESPOSTA',
              value: avgResponseHours < 24 ? `${Math.round(avgResponseHours)}h` : `${Math.round(avgResponseHours / 24)}d`,
              sub: 'tempo médio até abrir o pedido',
              color: '#38bdf8',
            }] : []),
            ...(proposalStats.rate !== null ? [{
              icon: <FileText size={15} className="text-violet-400" />,
              label: 'PROPOSTA',
              value: `${Math.round(proposalStats.rate * 100)}%`,
              sub: `${proposalStats.withQuote} de ${proposalStats.total} chegaram a orçamento`,
              color: '#a78bfa',
            }] : []),
            ...(winRateDecided > 0 ? [{
              icon: <Trophy size={15} className="text-yellow-400" />,
              label: 'TAXA DE VITÓRIA',
              value: `${Math.round(winRate * 100)}%`,
              sub: `${fechados.length} ganhos, ${perdidos.length} perdidos`,
              color: '#facc15',
            }] : []),
          ].map((k, i) => (
            <div key={i} className="rounded-2xl p-4" style={kpiStyle}>
              <div className="flex items-center gap-2 mb-2">
                {k.icon}
                <span className="text-xs text-gray-500 font-semibold tracking-wide">{k.label}</span>
              </div>
              <div className="text-2xl font-black" style={{ color: k.color }}>{k.value}</div>
              <div className="text-xs text-gray-500 mt-0.5">{k.sub}</div>
            </div>
          ))}
        </div>

        {/* Gráfico de barras por mês */}
        <div className="rounded-2xl p-5" style={kpiStyle}>
          <h2 className="text-sm font-bold text-gray-400 mb-5">Leads por Mês</h2>
          <div className="flex items-end gap-2 h-28">
            {leadsPorMes.map(m => (
              <div key={`${m.year}-${m.month}`} className="flex-1 flex flex-col items-center gap-1">
                {m.total > 0 && <span className="text-xs text-gray-500">{m.total}</span>}
                <div className="w-full relative" style={{ height: `${(m.total / maxCount) * 88}px`, minHeight: m.total > 0 ? '6px' : '0' }}>
                  <div className="w-full h-full rounded-t-lg" style={{ background: 'rgba(99,102,241,0.25)' }} />
                  {m.fechados > 0 && (
                    <div
                      className="absolute bottom-0 w-full rounded-t-lg"
                      style={{ height: `${(m.fechados / m.total) * 100}%`, background: '#34d399' }}
                    />
                  )}
                </div>
                <span className="text-xs text-gray-500 capitalize">{m.label}</span>
              </div>
            ))}
          </div>
          <div className="flex items-center gap-4 mt-3">
            <div className="flex items-center gap-1.5"><div className="w-3 h-3 rounded-sm" style={{ background: 'rgba(99,102,241,0.25)' }} /><span className="text-xs text-gray-500">Leads</span></div>
            <div className="flex items-center gap-1.5"><div className="w-3 h-3 rounded-sm bg-emerald-400" /><span className="text-xs text-gray-500">Fechados</span></div>
          </div>
        </div>

        {/* Distribuição por estado */}
        {porStatus.length > 0 && (
          <div className="rounded-2xl p-5" style={kpiStyle}>
            <h2 className="text-sm font-bold text-gray-400 mb-4">Pipeline por Estado</h2>
            <div className="space-y-3">
              {porStatus.map(s => (
                <div key={s.id} className="flex items-center gap-3">
                  <div className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: s.color }} />
                  <span className="text-sm text-gray-300 w-24">{s.label}</span>
                  <div className="flex-1 rounded-full h-2" style={{ background: 'rgba(255,255,255,0.05)' }}>
                    <div className="h-2 rounded-full transition-all" style={{ width: `${(s.count / totalLeads) * 100}%`, background: s.color }} />
                  </div>
                  <span className="text-sm font-bold text-white w-6 text-right">{s.count}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Top tipos de trabalho */}
        {porTipo.length > 0 && (
          <div className="rounded-2xl p-5" style={kpiStyle}>
            <h2 className="text-sm font-bold text-gray-400 mb-4">Top Serviços Pedidos</h2>
            <div className="space-y-3">
              {porTipo.map(([tipo, count], i) => (
                <div key={tipo} className="flex items-center gap-3">
                  <span className="text-xs font-black text-gray-600 w-4">{i + 1}</span>
                  <span className="text-sm text-gray-300 flex-1 capitalize">{tipo}</span>
                  <span className="text-sm font-black text-white">{count as number}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Desempenho por especialidade — só especialidades com amostra
            mínima (lib/lead-performance.ts); distinto de "Top Serviços"
            acima, que é só popularidade, não desempenho. */}
        {performanceByType.length > 0 && (
          <div className="rounded-2xl p-5" style={kpiStyle}>
            <h2 className="text-sm font-bold text-gray-400 mb-4">Desempenho por Especialidade</h2>
            <PerformanceTable rows={performanceByType} />
          </div>
        )}

        {/* Desempenho por origem (link pessoal vs. marketplace) */}
        {performanceByOrigin.length > 0 && (
          <div className="rounded-2xl p-5" style={kpiStyle}>
            <h2 className="text-sm font-bold text-gray-400 mb-4">Desempenho por Origem</h2>
            <PerformanceTable rows={performanceByOrigin} />
          </div>
        )}

        {/* Valor económico dos leads adquiridos no marketplace */}
        {leadEconomics.acquiredCount > 0 && (
          <div className="rounded-2xl p-5" style={kpiStyle}>
            <h2 className="text-sm font-bold text-gray-400 mb-4 flex items-center gap-2">
              <ShoppingCart size={15} /> Valor dos Leads do Marketplace
            </h2>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <div className="text-xl font-black text-white">{leadEconomics.acquiredCount}</div>
                <div className="text-xs text-gray-500">leads adquiridos</div>
              </div>
              <div>
                <div className="text-xl font-black text-white">{leadEconomics.fechadosCount}</div>
                <div className="text-xs text-gray-500">trabalhos fechados</div>
              </div>
              <div>
                <div className="text-xl font-black" style={{ color: '#4ade80' }}>€{Math.round(leadEconomics.totalValueGenerated)}</div>
                <div className="text-xs text-gray-500">valor real gerado</div>
              </div>
              <div>
                <div className="text-xl font-black" style={{ color: '#c084fc' }}>
                  {leadEconomics.successRate !== null ? `${Math.round(leadEconomics.successRate * 100)}%` : '—'}
                </div>
                <div className="text-xs text-gray-500">taxa de sucesso</div>
              </div>
            </div>
            <p className="text-xs text-gray-600 mt-4">
              €{leadEconomics.avgValuePerAcquired !== null ? Math.round(leadEconomics.avgValuePerAcquired) : 0} de valor médio por lead adquirido (inclui os que não fecharam). Não mostramos o custo em créditos por lead — o saldo de créditos não guarda a que preço cada crédito gasto foi comprado.
            </p>
          </div>
        )}

        {/* Funil de visitas e cliques do link pessoal */}
        {!funnelLoading && funnel && (
          <div className="rounded-2xl p-5" style={kpiStyle}>
            <h2 className="text-sm font-bold text-gray-400 mb-4">Visitas e cliques (últimos 30 dias)</h2>
            <div className="grid grid-cols-2 gap-3">
              {[
                { icon: <Eye size={14} className="text-indigo-400" />, label: 'Visitas', value: funnel.totals.page_view },
                { icon: <MousePointerClick size={14} className="text-purple-400" />, label: 'Pedidos iniciados', value: funnel.totals.request_started },
                { icon: <CheckCircle size={14} className="text-emerald-400" />, label: 'Pedidos concluídos', value: funnel.totals.request_completed },
                { icon: <MessageCircle size={14} className="text-[#25d366]" />, label: 'Cliques WhatsApp', value: funnel.totals.whatsapp_click },
              ].map((f, i) => (
                <div key={i} className="flex items-center gap-2">
                  {f.icon}
                  <span className="text-xs text-gray-500">{f.label}</span>
                  <span className="text-sm font-black text-white ml-auto">{f.value}</span>
                </div>
              ))}
            </div>
            <p className="text-xs text-gray-600 mt-4">
              Visitantes únicos aproximados por dia — soma do período: {funnel.unique_visitors.daily_sum} (pode contar a mesma pessoa em dias diferentes). Conversão visita → pedido: {Math.round(funnel.conversion.view_to_completed * 100)}%. &quot;Clique no WhatsApp&quot; é abertura do link, não confirma envio da mensagem.
            </p>
            {(() => {
              const aiVisibility = summarizeAIVisibility(funnel.by_origin_channel || [])
              if (aiVisibility.observedReferralCount === 0) return null
              return (
                <p className="text-xs text-gray-600 mt-2 pt-2" style={{ borderTop: '1px solid rgba(255,255,255,0.05)' }}>
                  🤖 {aiVisibility.observedReferralCount} visita{aiVisibility.observedReferralCount === 1 ? '' : 's'} com origem em ferramentas de IA (ChatGPT, Claude, Gemini...) — sinal parcial, não confirma que foste recomendado, só que alguém chegou a partir daí.
                </p>
              )
            })()}
          </div>
        )}

        {totalLeads === 0 && (
          <div className="text-center py-16">
            <div className="text-5xl mb-4">📊</div>
            <p className="text-gray-500">Ainda sem dados. Começa a receber leads!</p>
          </div>
        )}
      </div>
    </div>
  )
}

function PerformanceTable({ rows }: { rows: { label: string; total: number; fechados: number; conversionRate: number; faturacaoReal: number }[] }) {
  return (
    <div className="space-y-3">
      {rows.map(r => (
        <div key={r.label} className="flex items-center gap-3">
          <span className="text-sm text-gray-300 flex-1 capitalize truncate">{r.label}</span>
          <span className="text-xs text-gray-500 w-16 text-right">{r.total} leads</span>
          <span className="text-xs font-bold w-12 text-right" style={{ color: r.conversionRate >= 0.5 ? '#34d399' : '#9ca3af' }}>
            {Math.round(r.conversionRate * 100)}%
          </span>
          <span className="text-sm font-black text-white w-16 text-right">€{Math.round(r.faturacaoReal)}</span>
        </div>
      ))}
    </div>
  )
}
