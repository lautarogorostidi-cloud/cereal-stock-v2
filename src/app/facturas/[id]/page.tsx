'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useParams, useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import {
  FacturaEstado, PagoFactura, CompraVinculable, Moneda, METODOS, ORIGENES,
  n, fmtMonto, fmtFecha, hoyLocal, etiquetaCategoria, etiquetaMetodo, estadoVisual, calcAplicado,
  normalizarNumero, prepararComprobante, subirComprobante, borrarComprobante, abrirComprobante,
} from '@/lib/facturas'

const inp = 'w-full rounded-lg border border-campo-200 px-3 py-2 text-sm text-campo-900 focus:outline-none focus:ring-2 focus:ring-sky-400'
const lbl = 'block text-xs font-medium text-campo-700 mb-1'
const fmtCant = (v: number) => n(v).toLocaleString('es-AR', { maximumFractionDigits: 2 })

export default function DetalleFacturaPage() {
  const supabase = createClient()
  const router = useRouter()
  const params = useParams()
  const id = Number(params.id)

  const [f, setF] = useState<FacturaEstado | null>(null)
  const [pagos, setPagos] = useState<PagoFactura[]>([])
  const [vinculadas, setVinculadas] = useState<CompraVinculable[]>([])
  const [loading, setLoading] = useState(true)
  const [noExiste, setNoExiste] = useState(false)

  // --- formulario de pago ---
  const [showPago, setShowPago] = useState(false)
  const [pFecha, setPFecha] = useState(hoyLocal())
  const [pMoneda, setPMoneda] = useState<Moneda>('USD')
  const [pMonto, setPMonto] = useState('')
  const [pTc, setPTc] = useState('')
  const [pMetodo, setPMetodo] = useState('transferencia')
  const [pRef, setPRef] = useState('')
  const [pObs, setPObs] = useState('')
  const [pArchivo, setPArchivo] = useState<File | null>(null)
  const [pError, setPError] = useState('')
  const [guardandoPago, setGuardandoPago] = useState(false)

  // --- vincular compras ---
  const [showVinc, setShowVinc] = useState(false)
  const [candidatas, setCandidatas] = useState<CompraVinculable[]>([])
  const [cargandoCand, setCargandoCand] = useState(false)
  const [marcadas, setMarcadas] = useState<Set<string>>(new Set())
  const [busqCompra, setBusqCompra] = useState('')

  const cargar = useCallback(async () => {
    const [{ data: fa }, { data: pg }, { data: vc }] = await Promise.all([
      supabase.from('vw_facturas_estado').select('*').eq('id', id).maybeSingle(),
      supabase.from('pagos_factura').select('*').eq('factura_id', id).order('fecha_pago').order('id'),
      supabase.from('vw_compras_para_factura').select('*').eq('factura_id', id).order('fecha'),
    ])
    if (!fa) { setNoExiste(true); setLoading(false); return }
    const fac: FacturaEstado = {
      ...(fa as any),
      monto_total: n(fa.monto_total), pagado: n(fa.pagado), saldo: n(fa.saldo),
      dias_para_vencer: fa.dias_para_vencer == null ? null : n(fa.dias_para_vencer),
    }
    setF(fac)
    setPagos(((pg ?? []) as any[]).map(p => ({ ...p, monto_pago: n(p.monto_pago), monto_aplicado: n(p.monto_aplicado), tipo_cambio: p.tipo_cambio == null ? null : n(p.tipo_cambio) })))
    setVinculadas(((vc ?? []) as any[]).map(c => ({ ...c, cantidad: n(c.cantidad), monto_usd: n(c.monto_usd) })))
    setLoading(false)
    return fac
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id])

  useEffect(() => {
    cargar().then(fac => {
      if (!fac) return
      const q = new URLSearchParams(window.location.search)
      if (q.get('pagar') === '1' && fac.estado !== 'pagada' && fac.estado !== 'anulada') abrirPago(fac)
      if (q.get('vincular') === '1') abrirVincular(fac)
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cargar])

  function abrirPago(fac: FacturaEstado) {
    setPFecha(hoyLocal()); setPMoneda(fac.moneda); setPMonto(fac.saldo > 0 ? fac.saldo.toFixed(2) : '')
    setPTc(''); setPMetodo('transferencia'); setPRef(''); setPObs(''); setPArchivo(null); setPError('')
    setShowPago(true)
  }

  const montoNum = parseFloat(pMonto)
  const tcNum = parseFloat(pTc)
  const aplicadoPrev = useMemo(() => {
    if (!f || !(montoNum > 0)) return null
    return calcAplicado(montoNum, pMoneda, f.moneda, tcNum > 0 ? tcNum : null)
  }, [f, montoNum, pMoneda, tcNum])

  async function guardarPago() {
    if (!f) return
    setPError('')
    if (!pFecha) return setPError('Cargá la fecha de pago.')
    if (!(montoNum > 0)) return setPError('El monto pagado tiene que ser mayor a cero.')
    if (pMoneda !== f.moneda && !(tcNum > 0)) return setPError('Cargá el tipo de cambio (pesos por dólar).')
    if (aplicadoPrev != null && aplicadoPrev > f.saldo + 0.01) return setPError(`El pago supera el saldo de la factura (${fmtMonto(f.saldo, f.moneda)}).`)

    setGuardandoPago(true)
    let path: string | null = null
    try {
      if (pArchivo) {
        const listo = await prepararComprobante(pArchivo)
        path = await subirComprobante(supabase, f.id, listo)
      }
      const { data: { session } } = await supabase.auth.getSession()
      const { error } = await supabase.from('pagos_factura').insert({
        factura_id: f.id, fecha_pago: pFecha, monto_pago: montoNum, moneda_pago: pMoneda,
        tipo_cambio: pMoneda !== f.moneda ? tcNum : null,
        metodo: pMetodo, referencia: pRef.trim() || null, observaciones: pObs.trim() || null,
        comprobante_path: path, usuario_id: session?.user.id ?? null,
      })
      if (error) { await borrarComprobante(supabase, path); throw new Error(error.message) }
      setShowPago(false)
      await cargar()
    } catch (e: any) {
      setPError(e?.message ?? 'No se pudo guardar el pago.')
    }
    setGuardandoPago(false)
  }

  async function borrarPago(p: PagoFactura) {
    if (!confirm(`¿Borrar el pago del ${fmtFecha(p.fecha_pago)} por ${fmtMonto(p.monto_pago, p.moneda_pago)}?`)) return
    const { error } = await supabase.from('pagos_factura').delete().eq('id', p.id)
    if (error) { alert(error.message); return }
    await borrarComprobante(supabase, p.comprobante_path)
    cargar()
  }

  async function cambiarAnulada(anulada: boolean) {
    if (!f) return
    const aviso = anulada
      ? (f.cant_pagos > 0 ? 'Esta factura ya tiene pagos cargados. ¿Anularla igual? (los pagos se conservan)' : '¿Anular esta factura? Dejará de contar como deuda.')
      : '¿Reactivar esta factura?'
    if (!confirm(aviso)) return
    const { error } = await supabase.from('facturas_proveedor').update({ anulada }).eq('id', f.id)
    if (error) { alert(error.message); return }
    cargar()
  }

  async function eliminarFactura() {
    if (!f) return
    const aviso = f.cant_pagos > 0
      ? `Esta factura tiene ${f.cant_pagos} pago(s) cargado(s). Si la eliminás se borran también esos pagos y sus comprobantes. No se puede deshacer. ¿Eliminar igual?`
      : `¿Eliminar definitivamente la factura ${f.numero} de ${f.proveedor}? No se puede deshacer.`
    if (!confirm(aviso)) return
    const paths = pagos.map(p => p.comprobante_path)
    const { error } = await supabase.from('facturas_proveedor').delete().eq('id', f.id)
    if (error) { alert(error.message); return }
    for (const path of paths) await borrarComprobante(supabase, path)
    router.push('/facturas')
  }

  // ---- vincular compras ----
  async function abrirVincular(fac: FacturaEstado) {
    setShowVinc(true); setCargandoCand(true); setBusqCompra('')
    const { data } = await supabase.from('vw_compras_para_factura').select('*')
      .eq('proveedor_id', fac.proveedor_id).is('factura_id', null).order('fecha', { ascending: false })
    const lista = ((data ?? []) as any[]).map(c => ({ ...c, cantidad: n(c.cantidad), monto_usd: n(c.monto_usd) })) as CompraVinculable[]
    setCandidatas(lista)
    // se tildan solas las compras cuyo N° de factura coincide con el de esta factura
    const num = normalizarNumero(fac.numero)
    setMarcadas(new Set(num ? lista.filter(c => normalizarNumero(c.numero_factura) === num).map(c => `${c.origen}:${c.movimiento_id}`) : []))
    setCargandoCand(false)
  }

  async function vincularMarcadas() {
    if (!f || marcadas.size === 0) return
    const filas = Array.from(marcadas).map(k => {
      const [origen, mov] = k.split(':')
      return { factura_id: f.id, origen, movimiento_id: Number(mov) }
    })
    const { error } = await supabase.from('facturas_vinculos').insert(filas)
    if (error) { alert('No se pudo vincular: ' + error.message); return }
    setShowVinc(false)
    cargar()
  }

  async function quitarVinculo(c: CompraVinculable) {
    if (!confirm('¿Quitar esta compra de la factura? La compra no se borra, solo deja de estar vinculada.')) return
    const { error } = await supabase.from('facturas_vinculos').delete().eq('origen', c.origen).eq('movimiento_id', c.movimiento_id)
    if (error) { alert(error.message); return }
    cargar()
  }

  const candFiltradas = useMemo(() => {
    const q = busqCompra.trim().toLowerCase()
    return q ? candidatas.filter(c => `${c.producto ?? ''} ${c.numero_factura ?? ''} ${c.numero_remito ?? ''} ${ORIGENES[c.origen] ?? ''}`.toLowerCase().includes(q)) : candidatas
  }, [candidatas, busqCompra])

  const totalVinculado = vinculadas.reduce((a, c) => a + c.monto_usd, 0)
  const totalMarcado = candidatas.filter(c => marcadas.has(`${c.origen}:${c.movimiento_id}`)).reduce((a, c) => a + c.monto_usd, 0)

  if (loading) return <div className="text-campo-500 text-sm">Cargando…</div>
  if (noExiste || !f) return (
    <div className="space-y-3">
      <div className="text-campo-700">No se encontró la factura.</div>
      <Link href="/facturas" className="text-sky-700 text-sm font-medium">← Volver a Facturas y pagos</Link>
    </div>
  )

  const ev = estadoVisual(f)
  const abierta = f.estado === 'pendiente' || f.estado === 'parcial'
  const otraMoneda = pMoneda !== f.moneda

  return (
    <div className="space-y-6">
      <div>
        <Link href="/facturas" className="text-xs text-campo-500 hover:text-campo-800">← Facturas y pagos</Link>
        <div className="flex items-start justify-between flex-wrap gap-3 mt-1">
          <div>
            <h1 className="text-2xl font-bold text-campo-900">{f.proveedor} <span className="text-campo-400 font-normal">· {f.numero}</span></h1>
            <div className="flex items-center gap-2 mt-1 flex-wrap text-sm text-campo-500">
              <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${ev.cls}`}>{ev.label}</span>
              {f.vencida && <span className="text-xs px-2 py-0.5 rounded-full font-medium bg-red-100 text-red-700">Vencida hace {Math.abs(n(f.dias_para_vencer))} días</span>}
              <span>{etiquetaCategoria(f.categoria)}{f.concepto ? ` · ${f.concepto}` : ''}</span>
            </div>
          </div>
          <div className="flex gap-2 flex-wrap">
            {abierta && !showPago && <button onClick={() => abrirPago(f)} className="bg-sky-700 hover:bg-sky-600 text-white text-sm font-medium px-4 py-2 rounded-lg">Registrar pago</button>}
            <Link href={`/facturas/${f.id}/editar`} className="bg-white border border-campo-200 text-campo-700 hover:bg-campo-50 text-sm font-medium px-4 py-2 rounded-lg">Editar</Link>
            <button onClick={() => cambiarAnulada(!f.anulada)} className="bg-white border border-campo-200 text-campo-700 hover:bg-campo-50 text-sm font-medium px-4 py-2 rounded-lg">{f.anulada ? 'Reactivar' : 'Anular'}</button>
            <button onClick={eliminarFactura} className="bg-white border border-red-200 text-red-700 hover:bg-red-50 text-sm font-medium px-4 py-2 rounded-lg">Eliminar</button>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="card p-4"><div className="text-xs font-semibold text-campo-500 uppercase tracking-wider mb-1">Total</div><div className="text-lg font-bold text-campo-900">{fmtMonto(f.monto_total, f.moneda)}</div></div>
        <div className="card p-4"><div className="text-xs font-semibold text-campo-500 uppercase tracking-wider mb-1">Pagado</div><div className="text-lg font-bold text-emerald-700">{fmtMonto(f.pagado, f.moneda)}</div><div className="text-xs text-campo-400">{f.cant_pagos} {f.cant_pagos === 1 ? 'pago' : 'pagos'}</div></div>
        <div className="card p-4"><div className="text-xs font-semibold text-campo-500 uppercase tracking-wider mb-1">Saldo</div><div className={`text-lg font-bold ${f.saldo > 0.005 && !f.anulada ? 'text-campo-900' : 'text-campo-400'}`}>{fmtMonto(Math.max(f.saldo, 0), f.moneda)}</div></div>
        <div className="card p-4"><div className="text-xs font-semibold text-campo-500 uppercase tracking-wider mb-1">Emisión / vencimiento</div><div className="text-sm font-semibold text-campo-900">{fmtFecha(f.fecha_emision)} → {fmtFecha(f.fecha_vencimiento)}</div></div>
      </div>

      {f.observaciones && <div className="text-sm text-campo-600 bg-white rounded-lg border border-campo-100 px-4 py-2">{f.observaciones}</div>}

      {/* Registrar pago */}
      {showPago && (
        <div className="card p-5 space-y-4 border-sky-200">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold text-campo-900">Registrar pago</h2>
            <span className="text-xs text-campo-500">Saldo de la factura: <b>{fmtMonto(f.saldo, f.moneda)}</b></span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div><label className={lbl}>Fecha de pago *</label><input type="date" value={pFecha} onChange={e => setPFecha(e.target.value)} className={inp} /></div>
            <div>
              <label className={lbl}>Se pagó en *</label>
              <div className="flex gap-2">
                {(['USD', 'ARS'] as Moneda[]).map(m => (
                  <button key={m} type="button" onClick={() => { setPMoneda(m); setPMonto(m === f.moneda && f.saldo > 0 ? f.saldo.toFixed(2) : ''); setPTc('') }}
                    className={`flex-1 px-3 py-2 rounded-lg text-sm font-medium border transition-colors ${pMoneda === m ? 'bg-sky-700 text-white border-sky-700' : 'bg-white text-campo-700 border-campo-200 hover:bg-campo-50'}`}>
                    {m === 'USD' ? 'Dólares' : 'Pesos'}
                  </button>
                ))}
              </div>
            </div>
            <div><label className={lbl}>Monto pagado ({pMoneda}) *</label>
              <input type="number" step="0.01" min="0" inputMode="decimal" value={pMonto} onChange={e => setPMonto(e.target.value)} className={inp} /></div>
          </div>

          {otraMoneda && (
            <div className="rounded-lg bg-sky-50 border border-sky-200 p-3 space-y-2">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className={lbl}>Tipo de cambio (pesos por dólar) *</label>
                  <input type="number" step="0.01" min="0" inputMode="decimal" value={pTc} onChange={e => setPTc(e.target.value)} className={inp} placeholder="Dólar divisa comprador del día del pago" />
                </div>
                <div className="flex items-end text-sm text-campo-700">
                  {aplicadoPrev != null && montoNum > 0
                    ? <span>Equivale a <b>{fmtMonto(aplicadoPrev, f.moneda)}</b> de la factura{aplicadoPrev <= f.saldo + 0.01 ? <> · queda saldo de <b>{fmtMonto(Math.max(f.saldo - aplicadoPrev, 0), f.moneda)}</b></> : <span className="text-red-700"> · supera el saldo</span>}</span>
                    : <span className="text-campo-400">Cargá el monto y el tipo de cambio para ver cuánto se descuenta de la factura.</span>}
                </div>
              </div>
            </div>
          )}
          {!otraMoneda && montoNum > 0 && (
            <div className="text-sm text-campo-600">
              {montoNum > f.saldo + 0.01
                ? <span className="text-red-700">El monto supera el saldo de la factura.</span>
                : montoNum >= f.saldo - 0.01 ? <span>Con este pago la factura queda <b>pagada</b>.</span> : <span>Pago parcial: queda un saldo de <b>{fmtMonto(f.saldo - montoNum, f.moneda)}</b>.</span>}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div><label className={lbl}>Método de pago *</label>
              <select value={pMetodo} onChange={e => setPMetodo(e.target.value)} className={inp}>
                {METODOS.map(m => <option key={m.value} value={m.value}>{m.label}</option>)}
              </select></div>
            <div><label className={lbl}>N° de operación / cheque (opcional)</label>
              <input value={pRef} onChange={e => setPRef(e.target.value)} className={inp} /></div>
          </div>
          <div>
            <label className={lbl}>Comprobante (opcional: PDF o foto)</label>
            <input type="file" accept="application/pdf,image/*" onChange={e => setPArchivo(e.target.files?.[0] ?? null)}
              className="block w-full text-sm text-campo-700 file:mr-3 file:rounded-lg file:border-0 file:bg-campo-100 file:px-3 file:py-2 file:text-sm file:font-medium file:text-campo-700 hover:file:bg-campo-200" />
            <p className="text-xs text-campo-400 mt-1">Las fotos se achican solas. Se guarda aparte de la base de datos, así que no hace lenta la aplicación.</p>
          </div>
          <div><label className={lbl}>Observaciones</label><input value={pObs} onChange={e => setPObs(e.target.value)} className={inp} /></div>

          {pError && <div className="rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm px-3 py-2">{pError}</div>}
          <div className="flex gap-2">
            <button onClick={guardarPago} disabled={guardandoPago} className="bg-sky-700 hover:bg-sky-600 disabled:opacity-50 text-white text-sm font-medium px-5 py-2 rounded-lg">
              {guardandoPago ? 'Guardando…' : 'Guardar pago'}
            </button>
            <button onClick={() => setShowPago(false)} disabled={guardandoPago} className="text-sm text-campo-500 px-4 py-2 rounded-lg hover:bg-campo-100">Cancelar</button>
          </div>
        </div>
      )}

      {/* Pagos */}
      <div className="card p-0 overflow-x-auto">
        <div className="px-4 py-3 border-b border-campo-100 font-semibold text-campo-900">Pagos registrados</div>
        {pagos.length === 0 ? (
          <div className="text-sm text-campo-500 px-4 py-6">Todavía no hay pagos cargados.</div>
        ) : (
          <table className="w-full text-sm">
            <thead><tr className="text-xs text-campo-500 text-left bg-campo-50">
              <th className="px-4 py-2 font-medium">Fecha</th>
              <th className="px-4 py-2 font-medium">Método</th>
              <th className="px-4 py-2 font-medium text-right">Pagado</th>
              <th className="px-4 py-2 font-medium text-right">Aplicado a la factura</th>
              <th className="px-4 py-2 font-medium">Referencia</th>
              <th className="px-4 py-2 font-medium">Comprobante</th>
              <th className="px-4 py-2" />
            </tr></thead>
            <tbody>
              {pagos.map(p => (
                <tr key={p.id} className="border-t border-campo-100">
                  <td className="px-4 py-2 whitespace-nowrap">{fmtFecha(p.fecha_pago)}</td>
                  <td className="px-4 py-2">{etiquetaMetodo(p.metodo)}</td>
                  <td className="px-4 py-2 text-right whitespace-nowrap">
                    {fmtMonto(p.monto_pago, p.moneda_pago)}
                    {p.moneda_pago !== f.moneda && p.tipo_cambio != null && <div className="text-xs text-campo-400">a ${p.tipo_cambio.toLocaleString('es-AR')} por USD</div>}
                  </td>
                  <td className="px-4 py-2 text-right whitespace-nowrap font-medium">{fmtMonto(p.monto_aplicado, f.moneda)}</td>
                  <td className="px-4 py-2 text-campo-600">{p.referencia || '—'}{p.observaciones ? <div className="text-xs text-campo-400">{p.observaciones}</div> : null}</td>
                  <td className="px-4 py-2">
                    {p.comprobante_path
                      ? <button onClick={() => abrirComprobante(supabase, p.comprobante_path!)} className="text-sky-700 hover:text-sky-900 font-medium text-xs">📎 Ver</button>
                      : <span className="text-campo-300">—</span>}
                  </td>
                  <td className="px-4 py-2 text-right"><button onClick={() => borrarPago(p)} className="text-xs text-red-600 hover:text-red-800">Borrar</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Compras vinculadas */}
      <div className="card p-0 overflow-x-auto">
        <div className="px-4 py-3 border-b border-campo-100 flex items-center justify-between flex-wrap gap-2">
          <div>
            <div className="font-semibold text-campo-900">Compras vinculadas</div>
            <div className="text-xs text-campo-500">Las compras cargadas en Agroquímicos, Semillas, Fertilizantes o Combustible que corresponden a esta factura</div>
          </div>
          {!showVinc && <button onClick={() => abrirVincular(f)} className="bg-white border border-sky-300 text-sky-800 hover:bg-sky-50 text-sm font-medium px-4 py-1.5 rounded-lg">Vincular compras</button>}
        </div>

        {vinculadas.length === 0 && !showVinc && <div className="text-sm text-campo-500 px-4 py-6">No hay compras vinculadas.</div>}

        {vinculadas.length > 0 && (
          <>
            <table className="w-full text-sm">
              <thead><tr className="text-xs text-campo-500 text-left bg-campo-50">
                <th className="px-4 py-2 font-medium">Módulo</th><th className="px-4 py-2 font-medium">Fecha</th><th className="px-4 py-2 font-medium">Producto</th>
                <th className="px-4 py-2 font-medium text-right">Cantidad</th><th className="px-4 py-2 font-medium text-right">Monto (USD)</th><th className="px-4 py-2 font-medium">Remito</th><th className="px-4 py-2" />
              </tr></thead>
              <tbody>
                {vinculadas.map(c => (
                  <tr key={`${c.origen}:${c.movimiento_id}`} className="border-t border-campo-100">
                    <td className="px-4 py-2">{ORIGENES[c.origen] ?? c.origen}</td>
                    <td className="px-4 py-2 whitespace-nowrap">{fmtFecha(c.fecha)}</td>
                    <td className="px-4 py-2">{c.producto ?? '—'}</td>
                    <td className="px-4 py-2 text-right">{fmtCant(c.cantidad)}</td>
                    <td className="px-4 py-2 text-right whitespace-nowrap">{c.monto_usd > 0 ? fmtMonto(c.monto_usd, 'USD') : '—'}</td>
                    <td className="px-4 py-2 text-campo-600">{c.numero_remito || '—'}</td>
                    <td className="px-4 py-2 text-right"><button onClick={() => quitarVinculo(c)} className="text-xs text-red-600 hover:text-red-800">Quitar</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="px-4 py-2 border-t border-campo-100 text-sm text-campo-700 flex flex-wrap gap-x-6">
              <span>Compras vinculadas: <b>{fmtMonto(totalVinculado, 'USD')}</b></span>
              {f.moneda === 'USD'
                ? <span>Factura: <b>{fmtMonto(f.monto_total, 'USD')}</b> · Diferencia: <b className={Math.abs(f.monto_total - totalVinculado) < 0.5 ? 'text-emerald-700' : 'text-amber-700'}>{fmtMonto(f.monto_total - totalVinculado, 'USD')}</b></span>
                : <span className="text-campo-400">La factura está en pesos: la diferencia no se calcula.</span>}
            </div>
          </>
        )}

        {showVinc && (
          <div className="border-t border-campo-100 p-4 space-y-3 bg-sky-50/40">
            <div className="flex items-center gap-3 flex-wrap">
              <div className="font-medium text-campo-900 text-sm">Compras de {f.proveedor} sin factura asignada</div>
              <input value={busqCompra} onChange={e => setBusqCompra(e.target.value)} placeholder="Buscar producto, remito…" className="rounded-lg border border-campo-200 px-3 py-1.5 text-sm bg-white flex-1 min-w-[180px]" />
            </div>
            {cargandoCand ? <div className="text-sm text-campo-500">Cargando compras…</div>
              : candFiltradas.length === 0 ? <div className="text-sm text-campo-500">No hay compras sin vincular de este proveedor.</div>
              : (
                <div className="max-h-72 overflow-y-auto rounded-lg border border-campo-100 bg-white">
                  <table className="w-full text-sm">
                    <tbody>
                      {candFiltradas.map(c => {
                        const k = `${c.origen}:${c.movimiento_id}`
                        const coincide = normalizarNumero(c.numero_factura) !== '' && normalizarNumero(c.numero_factura) === normalizarNumero(f.numero)
                        return (
                          <tr key={k} className="border-t border-campo-100 first:border-t-0 hover:bg-sky-50/60">
                            <td className="px-3 py-1.5 w-8"><input type="checkbox" checked={marcadas.has(k)} onChange={e => setMarcadas(s => { const x = new Set(s); e.target.checked ? x.add(k) : x.delete(k); return x })} /></td>
                            <td className="px-2 py-1.5">{ORIGENES[c.origen] ?? c.origen}</td>
                            <td className="px-2 py-1.5 whitespace-nowrap">{fmtFecha(c.fecha)}</td>
                            <td className="px-2 py-1.5">{c.producto ?? '—'}</td>
                            <td className="px-2 py-1.5 text-right">{fmtCant(c.cantidad)}</td>
                            <td className="px-2 py-1.5 text-right whitespace-nowrap">{c.monto_usd > 0 ? fmtMonto(c.monto_usd, 'USD') : '—'}</td>
                            <td className="px-2 py-1.5 text-xs text-campo-500">{c.numero_factura ? `Fact. ${c.numero_factura}` : ''}{coincide ? ' ✓' : ''}</td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            <div className="flex items-center gap-3 flex-wrap">
              <button onClick={vincularMarcadas} disabled={marcadas.size === 0} className="bg-sky-700 hover:bg-sky-600 disabled:opacity-50 text-white text-sm font-medium px-4 py-2 rounded-lg">
                Vincular {marcadas.size > 0 ? `${marcadas.size} ${marcadas.size === 1 ? 'compra' : 'compras'}` : 'seleccionadas'}
              </button>
              <button onClick={() => setShowVinc(false)} className="text-sm text-campo-500 px-3 py-2 rounded-lg hover:bg-campo-100">Cerrar</button>
              {marcadas.size > 0 && <span className="text-xs text-campo-500">Suman {fmtMonto(totalMarcado, 'USD')}</span>}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
