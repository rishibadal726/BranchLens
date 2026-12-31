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
import { CodeXml, Folder, File, GitFork, Database, Maximize, Minus, Plus, Repeat2 } from 'lucide-react'
import type { Item, Link } from '../types/snapshot'
import '@xyflow/react/dist/style.css'

type Card = { item: Item; note: string; depth: number; cycle?: string }
type FlowNode = Node<Card & { active: boolean; pick: (id: string) => void }, 'component'>

function ComponentNode({ data }: NodeProps<FlowNode>) {
  const { item, cycle, active, note, pick } = data
  const database = item.name === 'db' && note === 'PostgreSQL'
  const Icon = database
    ? Database
    : item.kind === 'FOLDER'
      ? Folder
      : item.kind === 'FILE'
        ? File
        : item.kind === 'REPOSITORY'
          ? GitFork
          : CodeXml
  return (
    <>
      <Handle type="target" position={Position.Top} id="in" />
      <Handle type="source" position={Position.Bottom} id="out" />
      <Handle type="source" position={Position.Bottom} id="skip-out" style={{ left: '78%' }} />
      <Handle type="target" position={Position.Top} id="skip-in" style={{ left: '78%' }} />
      <Handle type="source" position={Position.Right} id="loop-out" style={{ top: '65%' }} />
      <Handle type="target" position={Position.Right} id="loop-in" style={{ top: '35%' }} />
      <Handle type="target" position={Position.Left} id="child" />
      <Handle type="source" position={Position.Right} id="parent" />
      <Handle type="target" position={Position.Bottom} id="side-in" style={{ left: '66%' }} />
      <Handle type="source" position={Position.Bottom} id="side-out" style={{ left: '34%' }} />
      <button
        className={'graph-card nodrag nopan' + (cycle ? ' cyclic' : '')}
        title={item.name + ' · ' + item.path}
        aria-pressed={active}
        onClick={() => pick(item.id)}
      >
        <Icon />
        <span>
          <strong>{item.name}</strong>
          <small>{note}</small>
        </span>
        {cycle && <Repeat2 aria-label="In cycle" />}
      </button>
    </>
  )
}

function Relationship({
  data,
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
  const lane = Number(data?.lane ?? 0)
  let path = curve
  const start = 'M' + sourceX + ' ' + sourceY
  if (targetPosition === Position.Right) {
    path = start + ' H' + (sourceX + 30 + lane) + ' V' + targetY + ' H' + targetX
  } else if (sourcePosition === Position.Right) {
    // One trunk between the parent and all siblings. No edge crosses a child.
    path = start + ' H' + (sourceX + targetX) / 2 + ' V' + targetY + ' H' + targetX
  } else if (targetPosition === Position.Bottom) {
    path = start + ' V' + (Math.max(sourceY, targetY) + 22 + lane) + ' H' + targetX + ' V' + targetY
  } else if (data?.bypass) {
    path =
      start +
      ' V' +
      (sourceY + 20 + lane) +
      ' H' +
      (Number(data.bypass) + lane) +
      ' V' +
      (targetY - 20 - lane) +
      ' H' +
      targetX +
      ' V' +
      targetY
  }
  return (
    <BaseEdge
      path={path}
      markerEnd={markerEnd}
      style={style}
      label={label}
      labelX={x + 74}
      labelY={y - 5}
      labelStyle={{ fontSize: 15, fontWeight: 550, fill: style?.stroke }}
      labelBgStyle={{ fill: '#F7F6EF' }}
      labelBgPadding={[4, 3]}
    />
  )
}

const nodeTypes = { component: ComponentNode }
const edgeTypes = { relationship: Relationship }
const fit = { padding: { left: '6%', right: '15%', top: '9%', bottom: '16%' }, maxZoom: 1.65 } as const
type Props = {
  cards: Card[]
  links: Link[]
  selected: string
  pick: (id: string) => void
  architecture?: boolean
  reverse?: boolean
  structure?: boolean
}

export function Graph({ cards, links, selected, pick, architecture, reverse, structure }: Props) {
  const [flow, setFlow] = useState<ReactFlowInstance<FlowNode, Edge>>()
  const canvas = useRef<HTMLDivElement>(null)
  const signature = cards.map((c) => c.item.id).join('|') + reverse + structure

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
    const x = structure
      ? card.depth * 386
      : architecture && row.length === 1
        ? card.depth * 121
        : col * 335
    const y = structure ? col * 103 : card.depth * (reverse ? -1 : 1) * 157
    return {
      id: encodeURIComponent(card.item.id),
      type: 'component',
      position: { x, y },
      data: { ...card, active: card.item.id === selected, pick },
    }
  })
  const distinct = new Map(links.map((l) => [JSON.stringify([l.from, l.to]), l]))
  const xs = new Map(nodes.map((n) => [n.id, n.position.x]))
  const rightmost = Math.max(...xs.values())
  const rail = rightmost + 310
  const edges: Edge[] = [...distinct.values()].map((link, index) => {
    const a = cards.find((c) => c.item.id === link.from)!
    const b = cards.find((c) => c.item.id === link.to)!
    const side = a.depth === b.depth
    const bypass =
      !structure && !side && (a.depth > b.depth !== !!reverse || Math.abs(a.depth - b.depth) > 1)
    const loop =
      bypass &&
      xs.get(encodeURIComponent(a.item.id)) === rightmost &&
      xs.get(encodeURIComponent(b.item.id)) === rightmost
    const cycle = a.cycle && a.cycle === b.cycle
    const color = cycle ? '#994223' : '#194d3d'
    return {
      id: encodeURIComponent(link.from) + '→' + encodeURIComponent(link.to),
      source: encodeURIComponent(link.from),
      target: encodeURIComponent(link.to),
      sourceHandle: structure
        ? 'parent'
        : side
          ? 'side-out'
          : loop
            ? 'loop-out'
            : bypass
              ? 'skip-out'
              : 'out',
      targetHandle: structure
        ? 'child'
        : side
          ? 'side-in'
          : loop
            ? 'loop-in'
            : bypass
              ? 'skip-in'
              : 'in',
      data: { lane: (index % 5) * 5, bypass: bypass ? rail : 0 },
      label:
        architecture && !bypass && !side && !cycle && distinct.size <= 2 ? link.relation : undefined,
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
