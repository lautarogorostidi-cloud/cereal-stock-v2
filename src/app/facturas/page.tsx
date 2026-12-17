'use client'

import { useEffect, useMemo, useState, type MouseEvent } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { fetchAllRows } from '@/lib/supabase/fetchAll'
import {
  FacturaEstado, Moneda, n, fmtMonto, fmtFecha, hoyLocal, etiquetaCategoria, estadoVisual, etiquetaMes, MESES, borrarComprobante,
} from '@/lib/facturas'

type Periodo = 'mes' | 'trimestre' | 'anio' | 'todo' | 'custom'
type EstadoFiltro = 'abiertas' | 'todas' | 'pendiente' | 'parcial' | 'vencida' | 'pagada' | 'anulada'

const pad = (x: number) => String(x).padStart(2, '0')
const ultimoDia = (y: number, m: number) => new Date(y, m, 0).getDate()

// Suma por moneda (los pesos y los dólares no se mezclan)
const porMoneda = (lista: FacturaEstado[], f: (x: FacturaEstado) => number) => {
  const r = { USD: 0, ARS: 0 }
  lista.forEach(x => { r[x.moneda] += f(x) })
  return r
}

function Montos({ v }: { v: { USD: number; ARS: number } }) {
  if (Math.abs(v.USD) < 0.005 && Math.abs(v.ARS) < 0.005) return <div className="text-lg font-bold text-campo-900">—</div>
  return (
    <div>
      {Math.abs(v.USD) >= 0.005 && <div className="text-lg font-bold text-campo-900 leading-tight">{fmtMonto(v.USD, 'USD')}</div>}
      {Math.abs(v.ARS) >= 0.005 && <div className="text-lg font-bold text-campo-900 leading-tight">{fmtMonto(v.ARS, 'ARS')}</div>}
    </div>
  )
}

function Kpi({ titulo, v, sub, rojo }: { titulo: string; v: { USD: number; ARS: number }; sub: string; rojo?: boolean }) {
  return (
    <div className={`card p-4 ${rojo ? 'border-red-200 bg-red-50/40' : ''}`}>
      <div className={`text-xs font-semibold uppercase tracking-wider mb-1 ${rojo ? 'text-red-600' : 'text-campo-500'}`}>{titulo}</div>
      <Montos v={v} />
      <div className="text-xs text-campo-400 mt-0.5">{sub}</div>
    </div>
  )
}

export default function FacturasPage() {
  const supabase = createClient()
  const router = useRouter()
  const ahora = new Date()
  const [facturas, setFacturas] = useState<FacturaEstado[]>([])
  const [loading, setLoading] = useState(true)
  const [vista, setVista] = useState<'facturas' | 'proveedores'>('facturas')

  const [estadoFiltro, setEstadoFiltro] = useState<EstadoFiltro>('abiertas')
  const [proveedorFiltro, setProveedorFiltro] = useState('')
  const [monedaFiltro, setMonedaFiltro] = useState<'' | Moneda>('')
  const [busqueda, setBusqueda] = useState('')

  const [periodo, setPeriodo] = useState<Periodo>('todo')
  const [anio, setAnio] = useState(ahora.getFullYear())
  const [mes, setMes] = useState(ahora.getMonth() + 1)
  const [trim, setTrim] = useState(Math.floor(ahora.getMonth() / 3) + 1)
  const [desdeC, setDesdeC] = useState('')
  const [hastaC, setHastaC] = useState('')

  useEffect(() => {
    async function cargar() {
      const { data, error } = await fetchAllRows<FacturaEstado>(() =>
        supabase.from('vw_facturas_estado').select('*').order('id'))
      if (error) console.error(error)
      setFacturas((data ?? []).map(f => ({
        ...f,
        monto_total: n(f.monto_total), pagado: n(f.pagado), saldo: n(f.saldo),
        dias_para_vencer: f.dias_para_vencer == null ? null : n(f.dias_para_vencer),
      })))
      setLoading(false)
    }
    cargar()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])


  async function eliminarFactura(f: FacturaEstado) {
    const aviso = f.cant_pagos > 0
      ? `La factura ${f.numero} de ${f.proveedor} tiene ${f.cant_pagos} pago(s) cargado(s). Si la eliminás se borran también esos pagos y sus comprobantes. No se puede deshacer. ¿Eliminar igual?`
      : `¿Eliminar definitivamente la factura ${f.numero} de ${f.proveedor}? No se puede deshacer.`
    if (!confirm(aviso)) return
    const { data: pagos } = await supabase.from('pagos_factura').select('comprobante_path').eq('factura_id', f.id)
    const { error } = await supabase.from('facturas_proveedor').delete().eq('id', f.id)
    if (error) { alert(error.message); return }
    for (const p of (pagos ?? []) as { comprobante_path: string | null }[]) await borrarComprobante(supabase, p.comprobante_path)
    setFacturas(prev => prev.filter(x => x.id !== f.id))
  }

  const anios = useMemo(() => {
    const s = new Set<number>([ahora.getFullYear()])
    facturas.forEach(f => s.add(parseInt(f.fecha_emision.slice(0, 4), 10)))
    return Array.from(s).sort((a, b) => b - a)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [facturas])

  const [desde, hasta] = useMemo<[string, string]>(() => {
    if (periodo === 'mes') return [`${anio}-${pad(mes)}-01`, `${anio}-${pad(mes)}-${ultimoDia(anio, mes)}`]
    if (periodo === 'trimestre') {
      const m1 = (trim - 1) * 3 + 1, m3 = m1 + 2
      return [`${anio}-${pad(m1)}-01`, `${anio}-${pad(m3)}-${ultimoDia(anio, m3)}`]
    }
    if (periodo === 'anio') return [`${anio}-01-01`, `${anio}-12-31`]
    if (periodo === 'custom') return [desdeC || '0000-01-01', hastaC || '9999-12-31']
    return ['0000-01-01', '9999-12-31']
  }, [periodo, anio, mes, trim, desdeC, hastaC])

  const proveedores = useMemo(() => {
    const m = new Map<number, string>()
    facturas.forEach(f => m.set(f.proveedor_id, f.proveedor))
    return Array.from(m.entries()).sort((a, b) => a[1].localeCompare(b[1]))
  }, [facturas])

  const visibles = useMemo(() => {
    const q = busqueda.trim().toLowerCase()
    return facturas.filter(f => {
      if (f.fecha_emision < desde || f.fecha_emision > hasta) return false
      if (proveedorFiltro && String(f.proveedor_id) !== proveedorFiltro) return false
      if (monedaFiltro && f.moneda !== monedaFiltro) return false
      if (q && !(`${f.proveedor} ${f.numero} ${f.concepto ?? ''}`.toLowerCase().includes(q))) return false
      switch (estadoFiltro) {
        case 'abiertas': return f.estado === 'pendiente' || f.estado === 'parcial'
        case 'vencida':  return f.vencida
        case 'todas':    return true
        default:         return f.estado === estadoFiltro
      }
    }).sort((a, b) => {
      // las que vencen antes primero; sin vencimiento al final
      const va = a.fecha_vencimiento ?? '9999-12-31', vb = b.fecha_vencimiento ?? '9999-12-31'
      return va.localeCompare(vb) || a.id - b.id
    })
  }, [facturas, desde, hasta, proveedorFiltro, monedaFiltro, busqueda, estadoFiltro])

  const vivas = visibles.filter(f => !f.anulada)
  const abiertas = vivas.filter(f => f.saldo > 0.005)
  const kSaldo = porMoneda(abiertas, f => f.saldo)
  const vencidas = abiertas.filter(f => f.vencida)
  const kVencido = porMoneda(vencidas, f => f.saldo)
  const prox7 = abiertas.filter(f => !f.vencida && f.dias_para_vencer != null && f.dias_para_vencer <= 7)
  const kProx7 = porMoneda(prox7, f => f.saldo)
  const kFacturado = porMoneda(vivas, f => f.monto_total)
  const kPagado = porMoneda(vivas, f => f.pagado)

  // Vencimientos por mes (lo que hay que tener disponible)
  const porMes = useMemo(() => {
    const hoy = hoyLocal()
    const m = new Map<string, { USD: number; ARS: number; cant: number }>()
    abiertas.forEach(f => {
      const clave = f.vencida ? 'vencidas' : f.fecha_vencimiento ? f.fecha_vencimiento.slice(0, 7) : 'sin'
      const r = m.get(clave) ?? { USD: 0, ARS: 0, cant: 0 }
      r[f.moneda] += f.saldo; r.cant += 1
      m.set(clave, r)
    })
    const ordenadas = Array.from(m.entries()).sort((a, b) => {
      const rank = (k: string) => k === 'vencidas' ? '0' : k === 'sin' ? '9' : '5' + k
      return rank(a[0]).localeCompare(rank(b[0]))
    })
    return { filas: ordenadas, hoy }
  }, [abiertas])

  const cuentas = useMemo(() => {
    const m = new Map<number, { id: number; nombre: string; facturas: number; abiertas: number; vencidas: number; facturado: { USD: number; ARS: number }; pagado: { USD: number; ARS: number }; saldo: { USD: number; ARS: number } }>()
    vivas.forEach(f => {
      const r = m.get(f.proveedor_id) ?? { id: f.proveedor_id, nombre: f.proveedor, facturas: 0, abiertas: 0, vencidas: 0, facturado: { USD: 0, ARS: 0 }, pagado: { USD: 0, ARS: 0 }, saldo: { USD: 0, ARS: 0 } }
      r.facturas += 1
      r.facturado[f.moneda] += f.monto_total
      r.pagado[f.moneda] += f.pagado
      r.saldo[f.moneda] += f.saldo
      if (f.saldo > 0.005) { r.abiertas += 1; if (f.vencida) r.vencidas += 1 }
      m.set(f.proveedor_id, r)
    })
    return Array.from(m.values()).sort((a, b) => b.vencidas - a.vencidas || (b.saldo.USD - a.saldo.USD) || (b.saldo.ARS - a.saldo.ARS) || a.nombre.localeCompare(b.nombre))
  }, [vivas])

  const tituloPeriodo =
    periodo === 'mes' ? `${MESES[mes - 1]} ${anio}` :
    periodo === 'trimestre' ? `T${trim} ${anio}` :
    periodo === 'anio' ? String(anio) :
    periodo === 'todo' ? 'Todas las fechas de emisión' : 'Período personalizado'

  const selCls = 'rounded-lg border border-campo-200 px-3 py-1.5 text-sm bg-white'

  function chipVencimiento(f: FacturaEstado) {
    if (f.estado === 'pagada' || f.estado === 'anulada' || !f.fecha_vencimiento) return null
    const d = f.dias_para_vencer ?? 0
    if (f.vencida) return <span className="ml-1.5 text-[11px] px-1.5 py-0.5 rounded-full bg-red-100 text-red-700 font-medium">Vencida hace {Math.abs(d)} d</span>
    if (d === 0) return <span className="ml-1.5 text-[11px] px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-800 font-medium">Vence hoy</span>
    if (d <= 7) return <span className="ml-1.5 text-[11px] px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-800 font-medium">Vence en {d} d</span>
    return null
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-campo-900">Facturas y pagos</h1>
          <p className="text-campo-500 text-sm mt-0.5">Facturas que nos emiten los proveedores: qué hay que pagar, qué vence y qué ya se pagó (USD y ARS por separado)</p>
        </div>
        <Link href="/facturas/nueva" className="bg-sky-700 hover:bg-sky-600 text-white text-sm font-medium px-4 py-2 rounded-lg">+ Nueva factura</Link>
      </div>

      {/* Filtros */}
      <div className="card p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <select value={estadoFiltro} onChange={e => setEstadoFiltro(e.target.value as EstadoFiltro)} className={selCls}>
            <option value="abiertas">Con saldo a pagar</option>
            <option value="vencida">Vencidas</option>
            <option value="pendiente">Pendientes (sin pagos)</option>
            <option value="parcial">Pago parcial</option>
            <option value="pagada">Pagadas</option>
            <option value="anulada">Anuladas</option>
            <option value="todas">Todas</option>
          </select>
          <select value={proveedorFiltro} onChange={e => setProveedorFiltro(e.target.value)} className={selCls}>
            <option value="">Todos los proveedores</option>
            {proveedores.map(([id, nombre]) => <option key={id} value={id}>{nombre}</option>)}
          </select>
          <select value={monedaFiltro} onChange={e => setMonedaFiltro(e.target.value as '' | Moneda)} className={selCls}>
            <option value="">USD y ARS</option>
            <option value="USD">Solo USD</option>
            <option value="ARS">Solo ARS</option>
          </select>
          <input value={busqueda} onChange={e => setBusqueda(e.target.value)} placeholder="Buscar proveedor, N° o concepto…"
            className="rounded-lg border border-campo-200 px-3 py-1.5 text-sm bg-white flex-1 min-w-[200px]" />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-campo-500 mr-1">Emitidas en:</span>
          {([['mes', 'Mes'], ['trimestre', 'Trimestre'], ['anio', 'Año'], ['todo', 'Todo'], ['custom', 'Personalizado']] as [Periodo, string][]).map(([k, l]) => (
            <button key={k} onClick={() => setPeriodo(k)}
              className={`px-3 py-1.5 rounded-lg text-sm font-medium border transition-colors ${periodo === k ? 'bg-sky-700 text-white border-sky-700' : 'bg-white text-campo-700 border-campo-200 hover:bg-campo-50'}`}>
              {l}
            </button>
          ))}
          {(periodo === 'mes' || periodo === 'trimestre' || periodo === 'anio') && (
            <select value={anio} onChange={e => setAnio(Number(e.target.value))} className={selCls}>
              {anios.map(a => <option key={a} value={a}>{a}</option>)}
            </select>
          )}
          {periodo === 'mes' && (
            <select value={mes} onChange={e => setMes(Number(e.target.value))} className={selCls}>
              {MESES.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
            </select>
          )}
          {periodo === 'trimestre' && (
            <select value={trim} onChange={e => setTrim(Number(e.target.value))} className={selCls}>
              {[1, 2, 3, 4].map(t => <option key={t} value={t}>T{t}</option>)}
            </select>
          )}
          {periodo === 'custom' && (
            <>
              <input type="date" value={desdeC} onChange={e => setDesdeC(e.target.value)} className={selCls} />
              <span className="text-xs text-campo-500">a</span>
              <input type="date" value={hastaC} onChange={e => setHastaC(e.target.value)} className={selCls} />
            </>
          )}
          <div className="ml-auto text-sm font-semibold text-campo-700">{tituloPeriodo}</div>
        </div>
      </div>

      {/* Indicadores */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
        <Kpi titulo="Saldo a pagar" v={kSaldo} sub={`${abiertas.length} ${abiertas.length === 1 ? 'factura abierta' : 'facturas abiertas'}`} />
        <Kpi titulo="Vencido" v={kVencido} sub={`${vencidas.length} ${vencidas.length === 1 ? 'factura vencida' : 'facturas vencidas'}`} rojo={vencidas.length > 0} />
        <Kpi titulo="Vence en 7 días" v={kProx7} sub={`${prox7.length} ${prox7.length === 1 ? 'factura' : 'facturas'}`} />
        <div className="card p-4">
          <div className="text-xs font-semibold uppercase tracking-wider mb-1 text-campo-500">Facturado / pagado</div>
          <Montos v={kFacturado} />
          <div className="text-xs text-campo-400 mt-0.5">
            Pagado: {Math.abs(kPagado.USD) < 0.005 && Math.abs(kPagado.ARS) < 0.005 ? '—' :
              [Math.abs(kPagado.USD) >= 0.005 ? fmtMonto(kPagado.USD, 'USD') : '', Math.abs(kPagado.ARS) >= 0.005 ? fmtMonto(kPagado.ARS, 'ARS') : ''].filter(Boolean).join(' · ')}
          </div>
        </div>
      </div>

      {/* Vencimientos por mes */}
      {porMes.filas.length > 0 && (
        <div className="card p-4">
          <div className="text-sm font-semibold text-campo-800 mb-2">Cuánta plata hay que tener, mes a mes (saldo a pagar según vencimiento)</div>
          <div className="overflow-x-auto">
            <table className="text-sm min-w-[360px]">
              <thead><tr className="text-xs text-campo-500 text-left">
                <th className="pr-6 py-1 font-medium">Vencimiento</th>
                <th className="pr-6 py-1 font-medium text-right">USD</th>
                <th className="pr-6 py-1 font-medium text-right">ARS</th>
                <th className="py-1 font-medium text-right">Facturas</th>
              </tr></thead>
              <tbody>
                {porMes.filas.map(([k, r]) => (
                  <tr key={k} className={`border-t border-campo-100 ${k === 'vencidas' ? 'text-red-700 font-medium' : 'text-campo-800'}`}>
                    <td className="pr-6 py-1">{k === 'vencidas' ? 'Ya vencidas' : k === 'sin' ? 'Sin fecha de vencimiento' : etiquetaMes(k)}</td>
                    <td className="pr-6 py-1 text-right">{r.USD >= 0.005 ? fmtMonto(r.USD, 'USD') : '—'}</td>
                    <td className="pr-6 py-1 text-right">{r.ARS >= 0.005 ? fmtMonto(r.ARS, 'ARS') : '—'}</td>
                    <td className="py-1 text-right">{r.cant}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Pestañas */}
      <div className="flex gap-1 border-b border-campo-200">
        {([['facturas', `Facturas (${visibles.length})`], ['proveedores', `Por proveedor (${cuentas.length})`]] as ['facturas' | 'proveedores', string][]).map(([k, l]) => (
          <button key={k} onClick={() => setVista(k)}
            className={`px-4 py-2 text-sm font-medium border-b-2 -mb-px transition-colors ${vista === k ? 'border-sky-700 text-sky-800' : 'border-transparent text-campo-500 hover:text-campo-800'}`}>{l}</button>
        ))}
      </div>

      {loading ? (
        <div className="text-campo-500 text-sm">Cargando…</div>
      ) : vista === 'facturas' ? (
        visibles.length === 0 ? (
          <div className="card text-center text-campo-500 text-sm py-10">
            {facturas.length === 0
              ? <>Todavía no cargaste ninguna factura. <Link href="/facturas/nueva" className="text-sky-700 font-medium">Cargá la primera</Link>.</>
              : 'No hay facturas con esos filtros.'}
          </div>
        ) : (
          <div className="card p-0 overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="text-xs text-campo-500 text-left bg-campo-50">
                <th className="px-4 py-2 font-medium">Vencimiento</th>
                <th className="px-4 py-2 font-medium">Proveedor</th>
                <th className="px-4 py-2 font-medium">N° / concepto</th>
                <th className="px-4 py-2 font-medium">Emisión</th>
                <th className="px-4 py-2 font-medium text-right">Total</th>
                <th className="px-4 py-2 font-medium text-right">Pagado</th>
                <th className="px-4 py-2 font-medium text-right">Saldo</th>
                <th className="px-4 py-2 font-medium">Estado</th>
                <th className="px-4 py-2" />
              </tr></thead>
              <tbody>
                {visibles.map(f => {
                  const ev = estadoVisual(f)
                  return (
                    <tr key={f.id} onClick={() => router.push(`/facturas/${f.id}`)}
                      className="border-t border-campo-100 hover:bg-sky-50/50 cursor-pointer">
                      <td className="px-4 py-2 whitespace-nowrap">{fmtFecha(f.fecha_vencimiento)}{chipVencimiento(f)}</td>
                      <td className="px-4 py-2 font-medium text-campo-900">{f.proveedor}</td>
                      <td className="px-4 py-2">
                        <div className="text-campo-800">{f.numero}</div>
                        <div className="text-xs text-campo-400">{f.concepto || etiquetaCategoria(f.categoria)}</div>
                      </td>
                      <td className="px-4 py-2 whitespace-nowrap text-campo-600">{fmtFecha(f.fecha_emision)}</td>
                      <td className="px-4 py-2 text-right whitespace-nowrap">{fmtMonto(f.monto_total, f.moneda)}</td>
                      <td className="px-4 py-2 text-right whitespace-nowrap text-campo-600">{f.pagado > 0 ? fmtMonto(f.pagado, f.moneda) : '—'}</td>
                      <td className={`px-4 py-2 text-right whitespace-nowrap font-semibold ${f.saldo > 0.005 && !f.anulada ? 'text-campo-900' : 'text-campo-400'}`}>
                        {f.anulada ? '—' : fmtMonto(Math.max(f.saldo, 0), f.moneda)}
                      </td>
                      <td className="px-4 py-2"><span className={`text-xs px-2 py-0.5 rounded-full font-medium ${ev.cls}`}>{ev.label}</span></td>
                      <td className="px-4 py-2 text-right whitespace-nowrap">
                        <div className="flex items-center justify-end gap-1.5">
                          {(f.estado === 'pendiente' || f.estado === 'parcial') && (
                            <Link href={`/facturas/${f.id}?pagar=1`} onClick={(e: MouseEvent) => e.stopPropagation()}
                              className="text-xs font-medium text-sky-700 hover:text-sky-900 border border-sky-200 rounded px-2 py-1">Registrar pago</Link>
                          )}
                          <Link href={`/facturas/${f.id}/editar`} onClick={(e: MouseEvent) => e.stopPropagation()}
                            className="text-xs font-medium text-campo-700 hover:text-campo-900 border border-campo-200 rounded px-2 py-1">Editar</Link>
                          <button onClick={(e: MouseEvent) => { e.stopPropagation(); eliminarFactura(f) }}
                            className="text-xs font-medium text-red-700 hover:text-red-900 border border-red-200 rounded px-2 py-1">Eliminar</button>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )
      ) : (
        cuentas.length === 0 ? (
          <div className="card text-center text-campo-500 text-sm py-10">No hay facturas con esos filtros.</div>
        ) : (
          <div className="card p-0 overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="text-xs text-campo-500 text-left bg-campo-50">
                <th className="px-4 py-2 font-medium">Proveedor</th>
                <th className="px-4 py-2 font-medium text-right">Facturas</th>
                <th className="px-4 py-2 font-medium text-right">Abiertas</th>
                <th className="px-4 py-2 font-medium text-right">Vencidas</th>
                <th className="px-4 py-2 font-medium text-right">Facturado</th>
                <th className="px-4 py-2 font-medium text-right">Pagado</th>
                <th className="px-4 py-2 font-medium text-right">Saldo</th>
              </tr></thead>
              <tbody>
                {cuentas.map(c => {
                  const dos = (v: { USD: number; ARS: number }) => (
                    <>
                      {Math.abs(v.USD) >= 0.005 && <div>{fmtMonto(v.USD, 'USD')}</div>}
                      {Math.abs(v.ARS) >= 0.005 && <div>{fmtMonto(v.ARS, 'ARS')}</div>}
                      {Math.abs(v.USD) < 0.005 && Math.abs(v.ARS) < 0.005 && <div>—</div>}
                    </>
                  )
                  return (
                    <tr key={c.id} onClick={() => { setProveedorFiltro(String(c.id)); setVista('facturas') }}
                      className="border-t border-campo-100 hover:bg-sky-50/50 cursor-pointer">
                      <td className="px-4 py-2 font-medium text-campo-900">{c.nombre}</td>
                      <td className="px-4 py-2 text-right">{c.facturas}</td>
                      <td className="px-4 py-2 text-right">{c.abiertas}</td>
                      <td className={`px-4 py-2 text-right ${c.vencidas > 0 ? 'text-red-700 font-semibold' : ''}`}>{c.vencidas}</td>
                      <td className="px-4 py-2 text-right whitespace-nowrap">{dos(c.facturado)}</td>
                      <td className="px-4 py-2 text-right whitespace-nowrap text-campo-600">{dos(c.pagado)}</td>
                      <td className="px-4 py-2 text-right whitespace-nowrap font-semibold">{dos(c.saldo)}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )
      )}
    </div>
  )
}
