import { useState } from 'react'
import { PLAYER_ORDER, SAFE_SQUARES, START_INDEX } from '../../game/index.ts'
import type {
  GameState,
  LegalMove,
  PlayerColor,
  TokenIndex,
} from '../../game/index.ts'
import {
  BASE_ORIGINS,
  BASE_SLOT_POSITIONS,
  BOARD_VIEWBOX_SIZE,
  CELL_SIZE,
  COLOR_META,
  HOME_STRETCH_COORDS,
  START_ARROW_ROTATION,
  TRACK_COORDS,
  cellCenter,
  getStackOffset,
  getTokenBasePoint,
} from './boardLayout.ts'

type LudoBoardProps = {
  state: GameState
  legalMoves: readonly LegalMove[]
  interactive: boolean
  onSelectToken: (tokenIndex: TokenIndex) => void
  transitionMs?: number
  highlightGlobalIndex?: number | null
}

const TOKEN_INDICES: readonly TokenIndex[] = [0, 1, 2, 3]
const START_COLOR_BY_INDEX = new Map<number, PlayerColor>(
  PLAYER_ORDER.map((color) => [START_INDEX[color], color]),
)
const SAFE_SET = new Set<number>(SAFE_SQUARES)

function SafeStar({ cx, cy, color = '#64748b' }: { cx: number; cy: number; color?: string }) {
  return (
    <g transform={`translate(${cx}, ${cy})`} pointerEvents="none">
      <path
        d="M0 -9 L2.5 -2.5 L9 0 L2.5 2.5 L0 9 L-2.5 2.5 L-9 0 L-2.5 -2.5 Z"
        fill={color}
        fillOpacity="0.32"
        stroke={color}
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
      <circle r="2.2" fill={color} fillOpacity="0.5" />
    </g>
  )
}

function StartChevron({
  cx,
  cy,
  rotation,
}: {
  cx: number
  cy: number
  rotation: number
}) {
  return (
    <g
      transform={`translate(${cx}, ${cy}) rotate(${rotation})`}
      pointerEvents="none"
    >
      <path
        d="M-6 -6 L4 0 L-6 6"
        fill="none"
        stroke="#ffffff"
        strokeWidth="3.2"
        strokeLinecap="round"
        strokeLinejoin="round"
        opacity="0.92"
      />
    </g>
  )
}

type RenderToken = {
  key: string
  color: PlayerColor
  tokenIndex: TokenIndex
  progress: number
  x: number
  y: number
  scale: number
  selectable: boolean
}

export function LudoBoard({
  state,
  legalMoves,
  interactive,
  onSelectToken,
  transitionMs = 0,
  highlightGlobalIndex = null,
}: LudoBoardProps) {
  const [hoveredTokenIndex, setHoveredTokenIndex] = useState<TokenIndex | null>(
    null,
  )

  const playerMap = new Map(state.players.map((player) => [player.color, player]))
  const canPick = interactive && state.status === 'playing' && state.phase === 'awaiting_move'
  const legalByIndex = new Map<TokenIndex, LegalMove>(
    canPick ? legalMoves.map((move) => [move.tokenIndex, move]) : [],
  )

  // Group all visible tokens by board square so stacked tokens get clean offsets.
  const rawTokens: Array<{
    color: PlayerColor
    tokenIndex: TokenIndex
    progress: number
    x: number
    y: number
    groupKey: string
    selectable: boolean
  }> = []

  const groups = new Map<string, number[]>()

  for (const player of state.players) {
    if (!player.active) {
      continue
    }
    for (const tokenIndex of TOKEN_INDICES) {
      const progress = player.tokens[tokenIndex]
      const basePoint = getTokenBasePoint(player.color, tokenIndex, progress)
      const selectable =
        player.color === state.currentTurn && legalByIndex.has(tokenIndex)

      const list = groups.get(basePoint.groupKey) ?? []
      list.push(rawTokens.length)
      groups.set(basePoint.groupKey, list)

      rawTokens.push({
        color: player.color,
        tokenIndex,
        progress,
        x: basePoint.x,
        y: basePoint.y,
        groupKey: basePoint.groupKey,
        selectable,
      })
    }
  }

  const renderTokens: RenderToken[] = rawTokens.map((token, idx) => {
    const groupIndices = groups.get(token.groupKey) ?? [idx]
    const indexInGroup = groupIndices.indexOf(idx)
    const offset = getStackOffset(indexInGroup, groupIndices.length)

    return {
      key: `${token.color}-${token.tokenIndex}`,
      color: token.color,
      tokenIndex: token.tokenIndex,
      progress: token.progress,
      x: token.x + offset.dx,
      y: token.y + offset.dy,
      scale: offset.scale,
      selectable: token.selectable,
    }
  })

  // Draw selectable tokens last so they sit above non-selectable tokens.
  renderTokens.sort((a, b) => Number(a.selectable) - Number(b.selectable))

  const previewMove =
    hoveredTokenIndex !== null ? legalByIndex.get(hoveredTokenIndex) : undefined
  const previewPoint = previewMove
    ? getTokenBasePoint(state.currentTurn, previewMove.tokenIndex, previewMove.to)
    : null

  const highlightCenter =
    highlightGlobalIndex !== null && TRACK_COORDS[highlightGlobalIndex]
      ? cellCenter(
          TRACK_COORDS[highlightGlobalIndex][0],
          TRACK_COORDS[highlightGlobalIndex][1],
        )
      : null

  return (
    <svg
      viewBox={`0 0 ${BOARD_VIEWBOX_SIZE} ${BOARD_VIEWBOX_SIZE}`}
      className="h-full w-full select-none rounded-2xl bg-slate-100 shadow-2xl ring-2 ring-slate-700/80"
      role="img"
      aria-label="Tablă de joc PureLudo"
    >
      {/* Background surface */}
      <rect
        x="0"
        y="0"
        width={BOARD_VIEWBOX_SIZE}
        height={BOARD_VIEWBOX_SIZE}
        rx="18"
        fill="#f8fafc"
      />

      {/* 4 corner bases */}
      {PLAYER_ORDER.map((color) => {
        const origin = BASE_ORIGINS[color]
        const x = origin.col * CELL_SIZE
        const y = origin.row * CELL_SIZE
        const meta = COLOR_META[color]
        const participant = playerMap.get(color)
        const dimmed = !participant || !participant.active
        const isCurrent = state.status === 'playing' && state.currentTurn === color

        return (
          <g key={`base-${color}`} opacity={dimmed ? 0.35 : 1}>
            <rect
              x={x}
              y={y}
              width={CELL_SIZE * 6}
              height={CELL_SIZE * 6}
              fill={meta.fill}
            />
            {isCurrent && (
              <rect
                x={x + 4}
                y={y + 4}
                width={CELL_SIZE * 6 - 8}
                height={CELL_SIZE * 6 - 8}
                rx="22"
                fill="none"
                stroke="#ffffff"
                strokeWidth="4"
                strokeOpacity="0.85"
              />
            )}
            <rect
              x={x + 36}
              y={y + 36}
              width={CELL_SIZE * 6 - 72}
              height={CELL_SIZE * 6 - 72}
              rx="22"
              fill="#f8fafc"
              stroke={meta.stroke}
              strokeWidth="2"
              strokeOpacity="0.22"
            />
            {BASE_SLOT_POSITIONS[color].map((slot, slotIndex) => (
              <circle
                key={`pad-${color}-${slotIndex}`}
                cx={slot.x}
                cy={slot.y}
                r="17"
                fill={meta.fillSoft}
                stroke={meta.fill}
                strokeWidth="2.5"
                strokeOpacity="0.55"
              />
            ))}
          </g>
        )
      })}

      {/* 52 common track cells */}
      {TRACK_COORDS.map(([row, col], globalIndex) => {
        const x = col * CELL_SIZE
        const y = row * CELL_SIZE
        const startColor = START_COLOR_BY_INDEX.get(globalIndex)
        const isSafe = SAFE_SET.has(globalIndex)
        const fill = startColor ? COLOR_META[startColor].fill : '#ffffff'
        const center = cellCenter(row, col)

        return (
          <g key={`track-${globalIndex}`}>
            <rect
              x={x}
              y={y}
              width={CELL_SIZE}
              height={CELL_SIZE}
              fill={fill}
              stroke="#cbd5e1"
              strokeWidth="1.2"
            />
            {startColor && (
              <StartChevron
                cx={center.x}
                cy={center.y}
                rotation={START_ARROW_ROTATION[startColor]}
              />
            )}
            {!startColor && isSafe && (
              <SafeStar cx={center.x} cy={center.y} />
            )}
          </g>
        )
      })}

      {/* Colored home stretch lanes (progress 51..55) */}
      {PLAYER_ORDER.map((color) => {
        const meta = COLOR_META[color]
        const participant = playerMap.get(color)
        const dimmed = !participant || !participant.active

        return (
          <g key={`stretch-${color}`} opacity={dimmed ? 0.55 : 1}>
            {HOME_STRETCH_COORDS[color].map(([row, col], idx) => (
              <rect
                key={`stretch-${color}-${idx}`}
                x={col * CELL_SIZE}
                y={row * CELL_SIZE}
                width={CELL_SIZE}
                height={CELL_SIZE}
                fill={meta.fillLight}
                fillOpacity="0.72"
                stroke="#cbd5e1"
                strokeWidth="1.2"
              />
            ))}
          </g>
        )
      })}

      {/* Central home triangles */}
      <g>
        <polygon
          points="240,240 300,300 240,360"
          fill={COLOR_META.red.fill}
          stroke="#f8fafc"
          strokeWidth="2"
        />
        <polygon
          points="240,240 360,240 300,300"
          fill={COLOR_META.green.fill}
          stroke="#f8fafc"
          strokeWidth="2"
        />
        <polygon
          points="360,240 360,360 300,300"
          fill={COLOR_META.yellow.fill}
          stroke="#f8fafc"
          strokeWidth="2"
        />
        <polygon
          points="240,360 360,360 300,300"
          fill={COLOR_META.blue.fill}
          stroke="#f8fafc"
          strokeWidth="2"
        />
        <circle
          cx="300"
          cy="300"
          r="14"
          fill="#f8fafc"
          stroke="#0f172a"
          strokeWidth="2.5"
        />
        <circle cx="300" cy="300" r="6" fill="#0f172a" />
      </g>

      {/* Outer crisp grid borders around arms */}
      <rect
        x="240"
        y="0"
        width="120"
        height="600"
        fill="none"
        stroke="#475569"
        strokeWidth="2"
        pointerEvents="none"
      />
      <rect
        x="0"
        y="240"
        width="600"
        height="120"
        fill="none"
        stroke="#475569"
        strokeWidth="2"
        pointerEvents="none"
      />
      <rect
        x="240"
        y="240"
        width="120"
        height="120"
        fill="none"
        stroke="#334155"
        strokeWidth="2.5"
        pointerEvents="none"
      />

      {/* Capture burst highlight */}
      {highlightCenter && (
        <g pointerEvents="none">
          <circle
            cx={highlightCenter.x}
            cy={highlightCenter.y}
            r="22"
            fill="none"
            stroke="#f43f5e"
            strokeWidth="4"
            className="pureludo-burst"
          />
        </g>
      )}

      {/* Destination preview ring when hovering/focusing a selectable token */}
      {previewPoint && (
        <g pointerEvents="none">
          <circle
            cx={previewPoint.x}
            cy={previewPoint.y}
            r="14"
            fill={COLOR_META[state.currentTurn].fill}
            fillOpacity="0.22"
            stroke={COLOR_META[state.currentTurn].stroke}
            strokeWidth="2.5"
            strokeDasharray="4 3"
          />
        </g>
      )}

      {/* Tokens */}
      {renderTokens.map((token) => {
        const meta = COLOR_META[token.color]
        const handleActivate = () => {
          if (!token.selectable) {
            return
          }
          setHoveredTokenIndex(null)
          onSelectToken(token.tokenIndex)
        }

        return (
          <g
            key={token.key}
            style={{
              transform: `translate(${token.x}px, ${token.y}px)`,
              transition:
                transitionMs > 0
                  ? `transform ${transitionMs}ms ease-out`
                  : 'none',
            }}
            className={token.selectable ? 'cursor-pointer outline-none' : ''}
            role={token.selectable ? 'button' : undefined}
            tabIndex={token.selectable ? 0 : undefined}
            aria-label={
              token.selectable
                ? `Mută pionul ${token.tokenIndex + 1} (${meta.label})`
                : undefined
            }
            onClick={token.selectable ? handleActivate : undefined}
            onMouseEnter={
              token.selectable
                ? () => setHoveredTokenIndex(token.tokenIndex)
                : undefined
            }
            onMouseLeave={
              token.selectable ? () => setHoveredTokenIndex(null) : undefined
            }
            onFocus={
              token.selectable
                ? () => setHoveredTokenIndex(token.tokenIndex)
                : undefined
            }
            onBlur={
              token.selectable ? () => setHoveredTokenIndex(null) : undefined
            }
            onKeyDown={
              token.selectable
                ? (event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault()
                      handleActivate()
                    }
                  }
                : undefined
            }
          >
            <g transform={`scale(${token.scale})`}>
              {/* Selectable pulsing halo */}
              {token.selectable && (
                <circle
                  r="19"
                  fill="none"
                  stroke="#0f172a"
                  strokeWidth="3.5"
                  className="pureludo-pulse"
                  pointerEvents="none"
                />
              )}

              {/* Subtle contact shadow */}
              <ellipse
                cx="0"
                cy="9"
                rx="11"
                ry="5"
                fill="#0f172a"
                fillOpacity="0.28"
                pointerEvents="none"
              />

              {/* Outer ring */}
              <circle
                cx="0"
                cy="0"
                r="13.5"
                fill={meta.fill}
                stroke="#ffffff"
                strokeWidth="2.8"
              />

              {/* Crisp inner bevel */}
              <circle
                cx="0"
                cy="0"
                r="9.2"
                fill="none"
                stroke={meta.stroke}
                strokeWidth="2"
                strokeOpacity="0.65"
              />

              {/* Highlight dot */}
              <circle
                cx="-3.5"
                cy="-3.5"
                r="3.2"
                fill="#ffffff"
                fillOpacity="0.55"
                pointerEvents="none"
              />

              {/* Generous invisible tap target for phones */}
              {token.selectable && (
                <circle r="22" fill="transparent" />
              )}
            </g>
          </g>
        )
      })}
    </svg>
  )
}
