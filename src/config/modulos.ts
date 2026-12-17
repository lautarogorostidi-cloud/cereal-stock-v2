// ============================================================
//  CONFIGURACIÓN CENTRAL DE MÓDULOS
// ============================================================

export interface Modulo {
  href: string
  icon: string
  titulo: string
  descripcion: string
  activo: boolean
  color: string
  badgeColor: string
}

export const MODULOS: Modulo[] = [
  {
    href: '/dashboard',
    icon: '🌾',
    titulo: 'Stock Cereal',
    descripcion: 'Stock, contratos, ventas, entregas y cartas de porte de cereal',
    activo: true,
    color: 'border-lime-400 bg-lime-500/20 hover:bg-lime-500/30',
    badgeColor: 'bg-lime-400 text-lime-950 font-semibold',
  },
  {
    href: '/agroquimicos',
    icon: '🧪',
    titulo: 'Agroquímicos',
    descripcion: 'Stock de productos, compras y aplicaciones por lote y campaña',
    activo: true,
    color: 'border-lime-400 bg-lime-500/20 hover:bg-lime-500/30',
    badgeColor: 'bg-lime-400 text-lime-950 font-semibold',
  },
  {
    href: '/seguimiento',
    icon: '🌱',
    titulo: 'Seguimiento Agronómico',
    descripcion: 'Trazabilidad por lote: siembra, aplicaciones, cosecha y costos',
    activo: true,
    color: 'border-lime-400 bg-lime-500/20 hover:bg-lime-500/30',
    badgeColor: 'bg-lime-400 text-lime-950 font-semibold',
  },
  {
    href: '/ganaderia',
    icon: '🐄',
    titulo: 'Ganadería',
    descripcion: 'Feedlot, pastoreo, costos de sanidad y stock de hacienda por campo',
    activo: true,
    color: 'border-lime-400 bg-lime-500/20 hover:bg-lime-500/30',
    badgeColor: 'bg-lime-400 text-lime-950 font-semibold',
  },
  {
    href: '/semillas',
    icon: '🌱',
    titulo: 'Semillas',
    descripcion: 'Stock de semillas (maíz, girasol y más): compras, proveedores y costo por campaña',
    activo: true,
    color: 'border-lime-400 bg-lime-500/20 hover:bg-lime-500/30',
    badgeColor: 'bg-lime-400 text-lime-950 font-semibold',
  },
  {
    href: '/fertilizantes',
    icon: '🧱',
    titulo: 'Fertilizantes',
    descripcion: 'Stock de fertilizantes: compras, proveedores y costo por campaña',
    activo: true,
    color: 'border-lime-400 bg-lime-500/20 hover:bg-lime-500/30',
    badgeColor: 'bg-lime-400 text-lime-950 font-semibold',
  },
  {
    href: '/combustible',
    icon: '⛽',
    titulo: 'Combustible',
    descripcion: 'Stock de tanques, cargas a maquinaria y consumo por vehículo',
    activo: true,
    color: 'border-lime-400 bg-lime-500/20 hover:bg-lime-500/30',
    badgeColor: 'bg-lime-400 text-lime-950 font-semibold',
  },
  {
    href: '/camion',
    icon: '🚛',
    titulo: 'Camión',
    descripcion: 'Viajes propios y de terceros, costos del camión, rentabilidad y facturación (en USD)',
    activo: true,
    color: 'border-lime-400 bg-lime-500/20 hover:bg-lime-500/30',
    badgeColor: 'bg-lime-400 text-lime-950 font-semibold',
  },
  {
    href: '/flujo-de-costos',
    icon: '💸',
    titulo: 'Flujo de costos',
    descripcion: 'Todos los costos mes a mes: insumos, servicios, arrendamientos, hacienda y más, con a qué se atribuye cada uno',
    activo: true,
    color: 'border-lime-400 bg-lime-500/20 hover:bg-lime-500/30',
    badgeColor: 'bg-lime-400 text-lime-950 font-semibold',
  },
  {
    href: '/facturas',
    icon: '🧾',
    titulo: 'Facturas y pagos',
    descripcion: 'Facturas que nos emiten los proveedores: vencimientos, pagos parciales o totales, comprobantes y saldo pendiente',
    activo: true,
    color: 'border-lime-400 bg-lime-500/20 hover:bg-lime-500/30',
    badgeColor: 'bg-lime-400 text-lime-950 font-semibold',
  },
]
