// Helpers del módulo "Facturas y pagos": facturas que nos emiten los proveedores y sus pagos.
import type { SupabaseClient } from '@supabase/supabase-js'

export type Moneda = 'USD' | 'ARS'
export type EstadoFactura = 'pendiente' | 'parcial' | 'pagada' | 'anulada'

// Fila de la vista vw_facturas_estado (factura + lo pagado + saldo + estado)
export type FacturaEstado = {
  id: number
  proveedor_id: number
  proveedor: string
  numero: string
  fecha_emision: string
  fecha_vencimiento: string | null
  moneda: Moneda
  monto_total: number
  categoria: string
  concepto: string | null
  observaciones: string | null
  anulada: boolean
  pagado: number
  saldo: number
  cant_pagos: number
  ultimo_pago: string | null
  estado: EstadoFactura
  vencida: boolean
  dias_para_vencer: number | null
  compras_vinculadas: number
}

export type PagoFactura = {
  id: number
  factura_id: number
  fecha_pago: string
  monto_pago: number
  moneda_pago: Moneda
  tipo_cambio: number | null
  monto_aplicado: number
  metodo: string
  referencia: string | null
  comprobante_path: string | null
  observaciones: string | null
}

// Fila de la vista vw_compras_para_factura (compras ya cargadas en cada módulo)
export type CompraVinculable = {
  origen: string
  movimiento_id: number
  proveedor_id: number | null
  fecha: string
  producto: string | null
  cantidad: number
  precio_unitario: number | null
  monto_usd: number
  numero_factura: string | null
  numero_remito: string | null
  factura_id: number | null
}

export const n = (v: any) => Number(v ?? 0)

export const MESES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic']

export const fmtMonto = (v: number | null | undefined, moneda: Moneda) =>
  (moneda === 'USD' ? 'USD ' : 'ARS ') +
  n(v).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

export const fmtFecha = (f: string | null | undefined) => {
  if (!f) return '—'
  const [y, m, d] = f.slice(0, 10).split('-')
  return `${d}/${m}/${y}`
}

const pad = (x: number) => String(x).padStart(2, '0')

// Fecha de hoy en la hora local (no en UTC, para que de noche no salte al día siguiente)
export const hoyLocal = () => {
  const d = new Date()
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

export const sumarDias = (fecha: string, dias: number) => {
  const [y, m, d] = fecha.split('-').map(Number)
  const x = new Date(y, m - 1, d + dias)
  return `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}`
}

export const etiquetaMes = (clave: string) => {
  const [y, m] = clave.split('-')
  return `${MESES[parseInt(m, 10) - 1]} ${y}`
}

export const CATEGORIAS: { value: string; label: string }[] = [
  { value: 'insumos',       label: 'Insumos (semillas, agroquímicos, fertilizantes)' },
  { value: 'combustible',   label: 'Combustible' },
  { value: 'servicios',     label: 'Servicios (siembra, aplicación, cosecha)' },
  { value: 'arrendamiento', label: 'Arrendamiento' },
  { value: 'flete',         label: 'Flete' },
  { value: 'hacienda',      label: 'Hacienda / ganadería' },
  { value: 'mantenimiento', label: 'Mantenimiento / repuestos' },
  { value: 'otros',         label: 'Otros' },
]
export const etiquetaCategoria = (v: string) => CATEGORIAS.find(c => c.value === v)?.label.split(' (')[0] ?? v

export const METODOS: { value: string; label: string }[] = [
  { value: 'transferencia', label: 'Transferencia' },
  { value: 'cheque',        label: 'Cheque' },
  { value: 'echeq',         label: 'E-cheq' },
  { value: 'efectivo',      label: 'Efectivo' },
  { value: 'canje',         label: 'Canje (granos u otro)' },
  { value: 'otro',          label: 'Otro' },
]
export const etiquetaMetodo = (v: string) => METODOS.find(m => m.value === v)?.label ?? v

export const ORIGENES: Record<string, string> = {
  agroquimicos: 'Agroquímicos',
  semillas: 'Semillas',
  fertilizantes: 'Fertilizantes',
  combustible: 'Combustible',
}

// Normaliza un número de factura para compararlo (saca guiones, espacios y ceros a la izquierda)
export const normalizarNumero = (s: string | null | undefined) =>
  (s ?? '').replace(/\D/g, '').replace(/^0+/, '')

// Monto que se aplica a la factura (en la moneda de la factura). Igual que hace la base de datos.
export const calcAplicado = (monto: number, monedaPago: Moneda, monedaFactura: Moneda, tc: number | null) => {
  if (monedaPago === monedaFactura) return monto
  if (!tc || tc <= 0) return null
  return monedaFactura === 'USD' ? Math.round((monto / tc) * 100) / 100 : Math.round(monto * tc * 100) / 100
}

export const estadoVisual = (f: Pick<FacturaEstado, 'estado'>) => {
  switch (f.estado) {
    case 'pagada':   return { label: 'Pagada',    cls: 'bg-emerald-100 text-emerald-800' }
    case 'parcial':  return { label: 'Pago parcial', cls: 'bg-amber-100 text-amber-800' }
    case 'anulada':  return { label: 'Anulada',   cls: 'bg-gray-100 text-gray-500' }
    default:         return { label: 'Pendiente', cls: 'bg-sky-100 text-sky-800' }
  }
}

// ---------------------------------------------------------------------------
//  Comprobantes de pago (PDF o foto). Se guardan en Supabase Storage, NO en la base,
//  y las listas nunca los descargan: solo se pide un link temporal cuando se toca "Ver".
// ---------------------------------------------------------------------------
export const BUCKET_COMPROBANTES = 'comprobantes-pagos'
const MAX_BYTES = 5 * 1024 * 1024

// Si es una foto grande la achica (máx. 1600 px, JPG) para que pese poco; el PDF se sube tal cual.
export async function prepararComprobante(file: File): Promise<File> {
  if (file.type === 'application/pdf') {
    if (file.size > MAX_BYTES) throw new Error('El PDF pesa más de 5 MB. Probá con uno más liviano.')
    return file
  }
  if (!file.type.startsWith('image/')) throw new Error('Solo se aceptan PDF o fotos (JPG, PNG).')
  if (file.size <= 400 * 1024) return file
  try {
    const bmp = await createImageBitmap(file)
    const escala = Math.min(1, 1600 / Math.max(bmp.width, bmp.height))
    const w = Math.round(bmp.width * escala), h = Math.round(bmp.height * escala)
    const canvas = document.createElement('canvas')
    canvas.width = w; canvas.height = h
    const ctx = canvas.getContext('2d')
    if (!ctx) return file
    ctx.drawImage(bmp, 0, 0, w, h)
    const blob: Blob | null = await new Promise(res => canvas.toBlob(res, 'image/jpeg', 0.8))
    if (!blob) return file
    const chico = new File([blob], file.name.replace(/\.[^.]+$/, '') + '.jpg', { type: 'image/jpeg' })
    if (chico.size > MAX_BYTES) throw new Error('La foto sigue pesando más de 5 MB.')
    return chico
  } catch (e: any) {
    if (e?.message?.includes('5 MB')) throw e
    if (file.size > MAX_BYTES) throw new Error('No se pudo leer la imagen y pesa más de 5 MB.')
    return file
  }
}

export async function subirComprobante(supabase: SupabaseClient, facturaId: number, file: File): Promise<string> {
  const ext = file.type === 'application/pdf' ? 'pdf' : file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg'
  const path = `${facturaId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`
  const { error } = await supabase.storage.from(BUCKET_COMPROBANTES).upload(path, file, { contentType: file.type, upsert: false })
  if (error) throw new Error('No se pudo subir el comprobante: ' + error.message)
  return path
}

export async function borrarComprobante(supabase: SupabaseClient, path: string | null) {
  if (!path) return
  await supabase.storage.from(BUCKET_COMPROBANTES).remove([path])
}

// Abre el comprobante en otra pestaña con un link que vence a los 2 minutos
export async function abrirComprobante(supabase: SupabaseClient, path: string) {
  const w = window.open('', '_blank')
  const { data, error } = await supabase.storage.from(BUCKET_COMPROBANTES).createSignedUrl(path, 120)
  if (error || !data?.signedUrl) { w?.close(); alert('No se pudo abrir el comprobante.'); return }
  if (w) w.location.href = data.signedUrl
  else window.location.href = data.signedUrl
}
