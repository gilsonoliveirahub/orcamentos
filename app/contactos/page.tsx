import type { Metadata } from 'next'
import ContactosClient from './ContactosClient'
import Canonical from '@/components/Canonical'

export const metadata: Metadata = {
  title: 'Contactos | FaçoPorTi',
  description: 'Entre em contacto com o FaçoPorTi por email ou WhatsApp.',
}

const jsonLd = {
  '@context': 'https://schema.org',
  '@type': 'ContactPage',
  name: 'Contactos — FaçoPorTi',
  mainEntity: {
    '@type': 'Organization',
    name: 'FaçoPorTi',
    // JSON-LD nunca passa por new URL(), por isso o 'ç' fica literal (ver
    // components/Canonical.tsx) — mesmo domínio do sitemap/robots (só esses
    // dois ficam em punycode, por exigência do protocolo, não da marca).
    url: 'https://www.façoporti.com',
    contactPoint: {
      '@type': 'ContactPoint',
      email: 'contacto@façoporti.com',
      contactType: 'customer support',
      areaServed: 'PT',
    },
  },
}

export default function ContactosPage() {
  return (
    <>
      <Canonical path="/contactos" />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <ContactosClient />
    </>
  )
}
