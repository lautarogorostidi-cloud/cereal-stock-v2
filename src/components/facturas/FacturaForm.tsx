'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { CATEGORIAS, hoyLocal, sumarDias, Moneda } from '@/lib/facturas'

type Proveedor = { id: number; nombre: string; cuit: string | null; activo: boolean }

const inp = 'w-full rounded-lg border border-campo-200 px-3 py-2 text-sm text-campo-900 focus:outline-none focus:ring-2 focus:ring-sky-400'
const lbl = 'block text-xs font-medium text-campo-700 mb-1'

// Formulario para cargar o editar una factura que nos emitió un proveedor.
export default function FacturaForm({ facturaId }: { facturaId?: number }) {
  const supabase = createClient()
  const router = useRouter()
  const editando = facturaId != null

  const [proveedores, setProveedores] = useState<Proveedor[]>([])
  const [cargando, setCargando] = useState(true)
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState('')
  const [cantPagos, setCantPagos] = useState(0)

  const [proveedorId, setProveedorId] = useState('')
  const [numero, setNumero] = useState('')
  const [emision, setEmision] = useState(hoyLocal())
  const [venc, setVenc] = useState('')
  const [moneda, setMoneda] = useState<Moneda>('USD')
  const [monto, setMonto] = useState('')
  const [categoria, setCategoria] = useState('insumos')
  const [concepto, setConcepto] = useState('')
  const [obs, setObs] = useState('')

  const [showProv, setShowProv] = useState(false)
  const [nuevoProv, setNuevoProv] = useState({ nombre: '', cuit: '' })

  useEffect(() => {
    async function cargar() {
      const { data: pv } = await supabase.from('proveedores').select('id, nombre, cuit, activo').order('nombre')
      setProveedores((pv ?? []) as Proveedor[])
      if (editando) {
        const [{ data: f }, { count }] = await Promise.all([
          supabase.from('facturas_proveedor').select('*').eq('id', facturaId).single(),
          supabase.from('pagos_factura').select('id', { count: 'exact', head: true }).eq('factura_id', facturaId),
        ])
        if (f) {
          setProveedorId(String(f.proveedor_id)); setNumero(f.numero); setEmision(f.fecha_emision)
          setVenc(f.fecha_vencimiento ?? ''); setMoneda(f.moneda); setMonto(String(f.monto_total))
          setCategoria(f.categoria); setConcepto(f.concepto ?? ''); setObs(f.observaciones ?? '')
        }
        setCantPagos(count ?? 0)
      }
      setCargando(false)
    }
    cargar()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  async function crearProveedor() {
    if (!nuevoProv.nombre.trim()) return
    const { data, error } = await supabase.from('proveedores')
      .insert({ nombre: nuevoProv.nombre.trim(), cuit: nuevoProv.cuit.trim() || null })
      .select('id, nombre, cuit, activo').single()
    if (error || !data) { setError('No se pudo crear el proveedor: ' + (error?.message ?? '')); return }
    setProveedores(p => [...p, data as Proveedor].sort((a, b) => a.nombre.localeCompare(b.nombre)))
    setProveedorId(String(data.id))
    setNuevoProv({ nombre: '', cuit: '' }); setShowProv(false); setError('')
  }

  async function guardar(irAVincular: boolean) {
    setError('')
    const montoNum = parseFloat(monto)
    if (!proveedorId) return setError('Elegí el proveedor.')
    if (!numero.trim()) return setError('Cargá el número de factura.')
    if (!emision) return setError('Cargá la fecha de emisión.')
    if (!(montoNum > 0)) return setError('El monto total tiene que ser mayor a cero.')
    if (venc && venc < emision) return setError('El vencimiento no puede ser anterior a la emisión.')

    setGuardando(true)
    const payload = {
      proveedor_id: Number(proveedorId),
      numero: numero.trim(),
      fecha_emision: emision,
      fecha_vencimiento: venc || null,
      moneda,
      monto_total: montoNum,
      categoria,
      concepto: concepto.trim() || null,
      observaciones: obs.trim() || null,
    }

    if (editando) {
      const { error } = await supabase.from('facturas_proveedor').update(payload).eq('id', facturaId)
      setGuardando(false)
      if (error) return setError(mensaje(error))
      router.push(`/facturas/${facturaId}`)
      return
    }

    const { data: { session } } = await supabase.auth.getSession()
    const { data, error } = await supabase.from('facturas_proveedor')
      .insert({ ...payload, usuario_id: session?.user.id ?? null }).select('id').single()
    setGuardando(false)
    if (error || !data) return setError(mensaje(error))
    router.push(`/facturas/${data.id}${irAVincular ? '?vincular=1' : ''}`)
  }

  function mensaje(e: any) {
    if (e?.code === '23505') return 'Ya existe una factura con ese número de este proveedor.'
    return e?.message ?? 'No se pudo guardar.'
  }

  if (cargando) return <div className="text-campo-500 text-sm">Cargando…</div>

  const provsVisibles = proveedores.filter(p => p.activo || String(p.id) === proveedorId)

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <Link href={editando ? `/facturas/${facturaId}` : '/facturas'} className="text-xs text-campo-500 hover:text-campo-800">← Volver</Link>
        <h1 className="text-2xl font-bold text-campo-900 mt-1">{editando ? 'Editar factura' : 'Nueva factura'}</h1>
        <p className="text-campo-500 text-sm mt-0.5">Factura que nos emitió un proveedor. Los pagos se cargan después, desde el detalle.</p>
      </div>

      <div className="card p-5 space-y-4">
        <div>
          <div className="flex items-center justify-between">
            <label className={lbl}>Proveedor *</label>
            <button type="button" onClick={() => setShowProv(!showProv)} className="text-xs text-sky-700 hover:text-sky-900 font-medium">+ Nuevo proveedor</button>
          </div>
          <select value={proveedorId} onChange={e => setProveedorId(e.target.value)} className={inp}>
            <option value="">Elegí un proveedor…</option>
            {provsVisibles.map(p => <option key={p.id} value={p.id}>{p.nombre}{p.cuit ? ` — ${p.cuit}` : ''}{p.activo ? '' : ' (inactivo)'}</option>)}
          </select>
        </div>

        {showProv && (
          <div className="rounded-lg border border-sky-200 bg-sky-50 p-3 grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
            <div><label className={lbl}>Nombre *</label><input value={nuevoProv.nombre} onChange={e => setNuevoProv(p => ({ ...p, nombre: e.target.value }))} className={inp} /></div>
            <div><label className={lbl}>CUIT</label><input value={nuevoProv.cuit} onChange={e => setNuevoProv(p => ({ ...p, cuit: e.target.value }))} className={inp} /></div>
            <button type="button" onClick={crearProveedor} disabled={!nuevoProv.nombre.trim()}
              className="bg-sky-700 hover:bg-sky-600 disabled:opacity-50 text-white text-sm font-medium px-4 py-2 rounded-lg">Crear proveedor</button>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div><label className={lbl}>Número de factura *</label>
            <input value={numero} onChange={e => setNumero(e.target.value)} placeholder="0001-00001234" className={inp} /></div>
          <div><label className={lbl}>Categoría</label>
            <select value={categoria} onChange={e => setCategoria(e.target.value)} className={inp}>
              {CATEGORIAS.map(c => <option key={c.value} value={c.value}>{c.label}</option>)}
            </select></div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div><label className={lbl}>Fecha de emisión *</label>
            <input type="date" value={emision} onChange={e => setEmision(e.target.value)} className={inp} /></div>
          <div>
            <label className={lbl}>Vencimiento</label>
            <input type="date" value={venc} onChange={e => setVenc(e.target.value)} className={inp} />
            <div className="flex gap-1.5 mt-1.5 flex-wrap">
              {[0, 15, 30, 60, 90].map(d => (
                <button key={d} type="button" onClick={() => emision && setVenc(sumarDias(emision, d))}
                  className="text-xs px-2 py-0.5 rounded border border-campo-200 text-campo-600 hover:bg-campo-50">
                  {d === 0 ? 'Contado' : `+${d} días`}
                </button>
              ))}
              {venc && <button type="button" onClick={() => setVenc('')} className="text-xs px-2 py-0.5 text-campo-400 hover:text-campo-700">Quitar</button>}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className={lbl}>Moneda de la factura *</label>
            <div className="flex gap-2">
              {(['USD', 'ARS'] as Moneda[]).map(m => (
                <button key={m} type="button" onClick={() => setMoneda(m)} disabled={editando && cantPagos > 0}
                  className={`flex-1 px-3 py-2 rounded-lg text-sm font-medium border transition-colors disabled:opacity-60 ${moneda === m ? 'bg-sky-700 text-white border-sky-700' : 'bg-white text-campo-700 border-campo-200 hover:bg-campo-50'}`}>
                  {m === 'USD' ? 'Dólares (USD)' : 'Pesos (ARS)'}
                </button>
              ))}
            </div>
            {editando && cantPagos > 0 && <p className="text-xs text-campo-400 mt-1">No se puede cambiar la moneda: la factura ya tiene pagos.</p>}
          </div>
          <div><label className={lbl}>Monto total ({moneda}) *</label>
            <input type="number" step="0.01" min="0" inputMode="decimal" value={monto} onChange={e => setMonto(e.target.value)} className={inp} /></div>
        </div>

        <div><label className={lbl}>Concepto</label>
          <input value={concepto} onChange={e => setConcepto(e.target.value)} placeholder="Ej: semilla de soja, glifosato, gasoil…" className={inp} /></div>
        <div><label className={lbl}>Observaciones</label>
          <textarea value={obs} onChange={e => setObs(e.target.value)} rows={2} className={inp} /></div>

        {error && <div className="rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm px-3 py-2">{error}</div>}

        <div className="flex gap-2 flex-wrap pt-1">
          <button onClick={() => guardar(false)} disabled={guardando}
            className="bg-sky-700 hover:bg-sky-600 disabled:opacity-50 text-white text-sm font-medium px-5 py-2 rounded-lg">
            {guardando ? 'Guardando…' : editando ? 'Guardar cambios' : 'Guardar factura'}
          </button>
          {!editando && (
            <button onClick={() => guardar(true)} disabled={guardando}
              className="bg-white border border-sky-300 text-sky-800 hover:bg-sky-50 disabled:opacity-50 text-sm font-medium px-5 py-2 rounded-lg">
              Guardar y vincular compras
            </button>
          )}
          <Link href={editando ? `/facturas/${facturaId}` : '/facturas'} className="text-sm text-campo-500 px-4 py-2 rounded-lg hover:bg-campo-100">Cancelar</Link>
        </div>
      </div>
    </div>
  )
}
