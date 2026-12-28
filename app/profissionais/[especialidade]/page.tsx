import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ArrowLeft } from 'lucide-react'
import { supabaseAdmin } from '@/lib/supabase-admin'
import { specialtyFromSlug } from '@/lib/specialty-slug'
import { PROFESSIONS } from '@/lib/professions'
import ProfessionalCard from '@/components/ProfessionalCard'
import { sortProfessionalsForRanking } from '@/lib/professional-ranking'
import { buildReliabilityScores } from '@/lib/professional-reliability-scores'
import { computeUniqueZones, formatZonesSummary } from '@/lib/specialty-zones'
import Canonical from '@/components/Canonical'

type Props = { params: Promise<{ especialidade: string }> }

// Página indexável por especialidade (/profissionais/[slug]) — só existe
// quando há mesmo oferta real: se a especialidade não tiver nenhum
// profissional ativo, devolve 404 (nunca uma página vazia indexável). Não
// há nenhuma combinação cidade×profissão aqui — com a quantidade atual de
// profissionais isso seria conteúdo fino/artificial; esta arquitetura só
// cresce organicamente à medida que existirem mais especialidades reais.
async function getActiveProfessionalsBySpecialty(specialty: string) {
  const { data } = await supabaseAdmin
    .from('professionals')
    .select('id, name, slug, specialty, specialties, zone, description, avatar_url, plan, created_at, accepting_leads, availability_status, available_from, reviews(rating), professional_portfolio(id, url, type)')
    .eq('active', true)
    .or(`specialty.eq.${specialty},specialties.cs.{${specialty}}`)
  const professionals = data || []

  // Mesmo ranking de /profissionais (lib/professional-ranking.ts) — nunca
  // uma ordenação diferente por página, senão o mesmo profissional aparece
  // em posições contraditórias consoante a página pública visitada.
  // Se a agregação de fiabilidade falhar, cai para {} (ranking só por
  // plano/disponibilidade/antiguidade) em vez de rebentar a página.
  const scores = await buildReliabilityScores().catch(() => ({}))
  return sortProfessionalsForRanking(professionals, scores)
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { especialidade } = await params
  const specialty = specialtyFromSlug(especialidade)
  if (!specialty) return { title: 'Especialidade não encontrada | FaçoPorTi' }

  const professionals = await getActiveProfessionalsBySpecialty(specialty)
  if (professionals.length === 0) return { title: 'Especialidade não encontrada | FaçoPorTi' }

  const label = PROFESSIONS[specialty]?.label || specialty
  const zonesSummary = formatZonesSummary(computeUniqueZones(professionals))
  const title = `${label} em Portugal — ${professionals.length} profissional${professionals.length === 1 ? '' : 'is'} | FaçoPorTi`
  const description = zonesSummary
    ? `Encontre profissionais de ${label.toLowerCase()} em ${zonesSummary}. Peça um orçamento diretamente no FaçoPorTi, sem concorrência entre profissionais.`
    : `Encontre profissionais de ${label.toLowerCase()} no FaçoPorTi. Peça um orçamento diretamente, sem concorrência entre profissionais.`

  return {
    title,
    description,
    openGraph: { title, description, type: 'website' },
  }
}

export default async function EspecialidadePage({ params }: Props) {
  const { especialidade } = await params
  const specialty = specialtyFromSlug(especialidade)
  if (!specialty) notFound()

  const professionals = await getActiveProfessionalsBySpecialty(specialty)
  if (professionals.length === 0) notFound()

  const label = PROFESSIONS[specialty]?.label || specialty
  const zones = computeUniqueZones(professionals)
  const zonesSummary = formatZonesSummary(zones)

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'CollectionPage',
    name: `${label} em Portugal`,
    // areaServed só com zonas reais dos profissionais listados agora — nunca
    // inventadas, nunca uma lista fixa de cidades portuguesas.
    ...(zones.length > 0 ? { areaServed: zones.map(zone => ({ '@type': 'Place', name: zone })) } : {}),
    mainEntity: {
      '@type': 'ItemList',
      itemListElement: professionals.map((p, i) => ({
        '@type': 'ListItem',
        position: i + 1,
        // JSON-LD nunca passa por new URL(), por isso o 'ç' fica literal
        // (ver components/Canonical.tsx) — só sitemap/robots ficam em
        // punycode, por exigência do protocolo.
        url: `https://www.façoporti.com/p/${p.slug}`,
        name: p.name,
      })),
    },
  }

  return (
    <div className="min-h-screen" style={{ background: '#0a0c1a' }}>
      <Canonical path={`/profissionais/${especialidade}`} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />

      <div style={{ background: '#0d0f1e', borderBottom: '1px solid rgba(255,255,255,0.06)' }}>
        <div className="max-w-3xl mx-auto px-6 py-6">
          <div className="flex items-center gap-3 mb-1">
            <Link href="/profissionais" className="text-gray-500 hover:text-gray-300 transition-colors">
              <ArrowLeft size={18} />
            </Link>
            <h1 className="text-2xl font-black text-white">{PROFESSIONS[specialty]?.emoji} {label} em Portugal</h1>
          </div>
          <p className="text-gray-500 text-sm ml-7">
            {professionals.length} profissional{professionals.length === 1 ? '' : 'is'} disponível{professionals.length === 1 ? '' : 'is'}
            {zonesSummary ? ` — ${zonesSummary}` : ''}
          </p>
        </div>
      </div>

      <div className="max-w-3xl mx-auto px-6 py-6 grid gap-4">
        {professionals.map(prof => (
          <ProfessionalCard key={prof.id} prof={prof} />
        ))}
      </div>

      <div className="max-w-3xl mx-auto px-6 pb-10">
        <Link href="/profissionais" className="text-sm font-semibold" style={{ color: '#818cf8' }}>
          Ver todas as especialidades →
        </Link>
      </div>
    </div>
  )
}
