import type { Metadata } from 'next'
import ProfissionaisClient from './ProfissionaisClient'
import Canonical from '@/components/Canonical'

export const metadata: Metadata = {
  title: 'Profissionais em Portugal | FaçoPorTi',
  description: 'Encontre profissionais disponíveis perto de si — pintores, eletricistas, canalizadores e outras especialidades.',
}

export default function ProfissionaisPage() {
  return (
    <>
      <Canonical path="/profissionais" />
      <ProfissionaisClient />
    </>
  )
}
