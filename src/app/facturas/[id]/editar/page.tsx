'use client'

import { useParams } from 'next/navigation'
import FacturaForm from '@/components/facturas/FacturaForm'

export default function EditarFacturaPage() {
  const params = useParams()
  return <FacturaForm facturaId={Number(params.id)} />
}
