import { useEffect, useRef, useState } from 'react'
import {
  ReactFlow,
  BaseEdge,
  getBezierPath,
  Handle,
  Position,
  MarkerType,
  type Node,
  type NodeProps,
  type Edge,
  type EdgeProps,
  type ReactFlowInstance,
} from '@xyflow/react'
import { CodeXml, Database, Maximize, Minus, Plus, Repeat2 } from 'lucide-react'
import type { Item, Link } from '../types/snapshot'
import '@xyflow/react/dist/style.css'

type Card = { item: Item; note: string; depth: number; cycle?: string }
type FlowNode = Node<Card & { active: boolean; pick: (id: string) => void }, 'component'>

function ComponentNode({ data }: NodeProps<FlowNode>) {
  const { item, cycle, active, note, pick } = data
  const database = item.name === 'db' && note === 'PostgreSQL'
  const Icon = database ? Database : CodeXml
  return (
    <>
      <Handle type="target" position={Position.Top} id="in" />
      <Handle type="source" position={Position.Bottom} id="out" />
      <Handle type="target" position={Position.Right} id="back-in" style={{ top: '36%' }} />
      <Handle type="source" position={Position.Right} id="back-out" style={{ top: '64%' }} />
      <button
        className={['graph-card nodrag nopan', cycle ? 'cyclic' : '', database ? 'database' : ''].join(
          ' ',
        )}
        aria-pressed={active}
        onClick={() => pick(item.id)}
      >
        <Icon />
        <span>
          {item.name}
          <small>{note}</small>
        </span>
        {cycle && <Repeat2 aria-label="In cycle" />}
      </button>
    </>
  )
}

function Relationship({
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  markerEnd,
  style,
  label,
}: EdgeProps) {
  const [curve, x, y] = getBezierPath({
    sourceX,
    sourceY,
    targetX,
    targetY,
    sourcePosition,
    targetPosition,
  })
  const back = sourcePosition === Position.Right
  const loop =
    'M' +
    sourceX +
    ',' +
    sourceY +
    ' C' +
    (sourceX + 70) +
    ',' +
    sourceY +
    ' ' +
    (targetX + 70) +
    ',' +
    targetY +
    ' ' +
    targetX +
    ',' +
    targetY
  return (
    <BaseEdge
      path={back ? loop : curve}
      markerEnd={markerEnd}
      style={style}
      label={label}
      labelX={x + (back ? 50 : 74)}
      labelY={y - 5}
      labelStyle={{ fontSize: 15, fontWeight: 550, fill: style?.stroke }}
      labelBgStyle={{ fill: '#F7F6EF' }}
      labelBgPadding={[4, 3]}
    />
  )
}

const nodeTypes = { component: ComponentNode }
const edgeTypes = { relationship: Relationship }
const fit = { padding: { x: '8%', top: '6%', bottom: '14%' }, maxZoom: 1.65 } as const
type Props = {
  cards: Card[]
  links: Link[]
  selected: string
  pick: (id: string) => void
  architecture?: boolean
  reverse?: boolean
}

export function Graph({ cards, links, selected, pick, architecture, reverse }: Props) {
  const [flow, setFlow] = useState<ReactFlowInstance<FlowNode, Edge>>()
  const canvas = useRef<HTMLDivElement>(null)
  const signature = cards.map((c) => c.item.id).join('|') + reverse

  useEffect(() => {
    if (!flow || !canvas.current) return
    const observer = new ResizeObserver(() => {
      void flow.fitView(fit)
    })
    observer.observe(canvas.current)
    return () => observer.disconnect()
  }, [flow, signature])

  const nodes: FlowNode[] = cards.map((card) => {
    const row = cards.filter((c) => c.depth === card.depth)
    const col = row.indexOf(card) - (row.length - 1) / 2
    const x = architecture && row.length === 1 ? card.depth * 121 : col * 270
    const y = card.depth * (reverse ? -1 : 1) * (architecture ? 157 : 133)
    return {
      id: encodeURIComponent(card.item.id),
      type: 'component',
      position: { x, y },
      data: { ...card, active: card.item.id === selected, pick },
    }
  })
  const distinct = new Map(links.map((l) => [JSON.stringify([l.from, l.to]), l]))
  const edges: Edge[] = [...distinct.values()].map((link) => {
    const a = cards.find((c) => c.item.id === link.from)!
    const b = cards.find((c) => c.item.id === link.to)!
    const back = a.depth === b.depth || a.depth > b.depth !== !!reverse
    const cycle = a.cycle && a.cycle === b.cycle
    const color = cycle ? '#994223' : '#194d3d'
    return {
      id: encodeURIComponent(link.from) + '→' + encodeURIComponent(link.to),
      source: encodeURIComponent(link.from),
      target: encodeURIComponent(link.to),
      sourceHandle: back ? 'back-out' : 'out',
      targetHandle: back ? 'back-in' : 'in',
      label: architecture ? link.relation : cycle && back && !reverse ? 'cycle' : undefined,
      type: 'relationship',
      markerEnd: { type: MarkerType.ArrowClosed, color, width: 15, height: 15 },
      style: { stroke: color, strokeWidth: 2, ...(cycle ? { strokeDasharray: '6 4' } : {}) },
    }
  })
  return (
    <div
      ref={canvas}
      className="canvas"
      role="group"
      aria-label="Graph. Use arrow keys to pan."
      tabIndex={0}
      onKeyDown={(e) => {
        if (!flow) return
        const view = flow.getViewport()
        switch (e.key) {
          case 'ArrowUp':
            view.y += 36
            break
          case 'ArrowDown':
            view.y -= 36
            break
          case 'ArrowLeft':
            view.x += 36
            break
          case 'ArrowRight':
            view.x -= 36
            break
          default:
            return
        }
        e.preventDefault()
        void flow.setViewport(view)
      }}
    >
      <ReactFlow<FlowNode, Edge>
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        nodesDraggable={false}
        nodesConnectable={false}
        nodesFocusable={false}
        edgesFocusable={false}
        elementsSelectable={false}
        deleteKeyCode={null}
        fitView
        fitViewOptions={fit}
        minZoom={0.15}
        maxZoom={2.6}
        onInit={setFlow}
        zoomOnDoubleClick={false}
      />
      <div className="viewport-tools">
        <button aria-label="Zoom out" onClick={() => flow?.zoomOut()}>
          <Minus />
        </button>
        <button aria-label="Zoom in" onClick={() => flow?.zoomIn()}>
          <Plus />
        </button>
        <button aria-label="Fit view" onClick={() => flow?.fitView(fit)}>
          <Maximize />
        </button>
      </div>
    </div>
  )
}
