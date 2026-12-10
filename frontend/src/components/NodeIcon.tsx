import { createElement, useMemo, type ReactNode } from 'react'
import type { KnowledgeNode } from '@/lib/api'

const ALLOWED_TAGS = new Set([
  'path', 'circle', 'rect', 'line', 'polyline', 'polygon', 'ellipse', 'g',
])

const ATTR_MAP: Record<string, string> = {
  d: 'd',
  cx: 'cx',
  cy: 'cy',
  r: 'r',
  rx: 'rx',
  ry: 'ry',
  x: 'x',
  y: 'y',
  x1: 'x1',
  y1: 'y1',
  x2: 'x2',
  y2: 'y2',
  width: 'width',
  height: 'height',
  points: 'points',
  fill: 'fill',
  stroke: 'stroke',
  'stroke-width': 'strokeWidth',
  'stroke-linecap': 'strokeLinecap',
  'stroke-linejoin': 'strokeLinejoin',
  'stroke-dasharray': 'strokeDasharray',
  opacity: 'opacity',
  transform: 'transform',
}

interface ParsedSvg {
  viewBox: string
  children: ReactNode[]
}

const FALLBACK_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">' +
  '<polygon points="12 3 20 8 12 13 4 8"/>' +
  '<polyline points="4 12.5 12 17.5 20 12.5"/>' +
  '<polyline points="4 16.5 12 21.5 20 16.5"/>' +
  '</svg>'

const parsedCache = new Map<string, ParsedSvg | null>()

function parseElement(element: Element, keyPrefix: string): ReactNode | null {
  const tag = element.tagName.toLowerCase()
  if (!ALLOWED_TAGS.has(tag)) return null

  const props: Record<string, string> = { key: keyPrefix }
  for (const attr of Array.from(element.attributes)) {
    const mapped = ATTR_MAP[attr.name.toLowerCase()]
    if (!mapped) continue
    const value = attr.value.trim()
    if (!value || /javascript:|url\s*\(/i.test(value)) continue
    if (mapped === 'fill') {
      props[mapped] = value.toLowerCase() === 'none' || value.toLowerCase() === 'transparent' ? 'none' : 'currentColor'
    } else if (mapped === 'stroke') {
      props[mapped] = value.toLowerCase() === 'none' || value.toLowerCase() === 'transparent' ? 'none' : 'currentColor'
    } else {
      props[mapped] = value
    }
  }

  if (tag === 'g') {
    const kids = Array.from(element.children)
      .map((child, idx) => parseElement(child, `${keyPrefix}-${idx}`))
      .filter(Boolean)
    if (!kids.length) return null
    return createElement('g', props, kids)
  }

  return createElement(tag, props)
}

function parseSafeSvg(raw: string): ParsedSvg | null {
  if (parsedCache.has(raw)) return parsedCache.get(raw) ?? null
  if (typeof DOMParser === 'undefined') return null
  try {
    const doc = new DOMParser().parseFromString(raw, 'image/svg+xml')
    if (doc.querySelector('parsererror')) {
      parsedCache.set(raw, null)
      return null
    }
    const root = doc.documentElement
    if (!root || root.tagName.toLowerCase() !== 'svg') {
      parsedCache.set(raw, null)
      return null
    }
    const viewBox = root.getAttribute('viewBox') || root.getAttribute('viewbox') || '0 0 24 24'
    const children = Array.from(root.children)
      .map((child, idx) => parseElement(child, `n-${idx}`))
      .filter(Boolean)
    const parsed = children.length ? { viewBox, children } : null
    parsedCache.set(raw, parsed)
    return parsed
  } catch {
    parsedCache.set(raw, null)
    return null
  }
}

interface NodeIconProps {
  node: Pick<KnowledgeNode, 'icon' | 'icon_svg'>
  className?: string
  strokeWidth?: number
}

export function NodeIcon({ node, className, strokeWidth = 1.75 }: NodeIconProps) {
  const parsed = useMemo(() => {
    const svgText = node.icon_svg?.trim()
    if (svgText) {
      const fromBackend = parseSafeSvg(svgText)
      if (fromBackend) return fromBackend
    }
    return parseSafeSvg(FALLBACK_SVG)
  }, [node.icon_svg])

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox={parsed?.viewBox ?? '0 0 24 24'}
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      {parsed?.children}
    </svg>
  )
}
