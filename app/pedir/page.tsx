import type { Metadata } from 'next'
import PedirClient from './PedirClient'
import Canonical from '@/components/Canonical'

export const metadata: Metadata = {
  title: 'Pedir Orçamento | FaçoPorTi',
  description: 'Peça um orçamento a um profissional em Portugal — pintura, eletricidade, canalização e outras especialidades.',
}

export default function PedirPage() {
  return (
    <>
      <Canonical path="/pedir" />
      <PedirClient />
    </>
  )
}
