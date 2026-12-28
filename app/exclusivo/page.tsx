import type { Metadata } from 'next'
import ExclusivoClient from './ExclusivoClient'
import Canonical from '@/components/Canonical'

export const metadata: Metadata = {
  title: 'Acesso Exclusivo | FaçoPorTi',
  description: 'Já não precisas de ser o mais rápido a responder para ganhar o cliente. Cria o teu link pessoal e recebe pedidos que são só teus, nunca partilhados com outro profissional.',
  robots: { index: false, follow: true },
}

export default function ExclusivoPage() {
  return (
    <>
      <Canonical path="/exclusivo" />
      <ExclusivoClient />
    </>
  )
}
