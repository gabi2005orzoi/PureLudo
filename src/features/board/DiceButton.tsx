import type { PlayerColor } from '../../game/index.ts'
import { COLOR_META } from './boardLayout.ts'

type DiceButtonProps = {
  value: number | null
  color: PlayerColor
  disabled: boolean
  label: string
  rollKey?: number
  onRoll: () => void
}

const PIP_POSITIONS: Record<number, readonly (readonly [number, number])[]> = {
  1: [[28, 28]],
  2: [
    [16, 16],
    [40, 40],
  ],
  3: [
    [16, 16],
    [28, 28],
    [40, 40],
  ],
  4: [
    [16, 16],
    [40, 16],
    [16, 40],
    [40, 40],
  ],
  5: [
    [16, 16],
    [40, 16],
    [28, 28],
    [16, 40],
    [40, 40],
  ],
  6: [
    [16, 14],
    [40, 14],
    [16, 28],
    [40, 28],
    [16, 42],
    [40, 42],
  ],
}

export function DiceButton({
  value,
  color,
  disabled,
  label,
  rollKey = 0,
  onRoll,
}: DiceButtonProps) {
  const meta = COLOR_META[color]
  const pips = value !== null ? PIP_POSITIONS[value] : undefined

  return (
    <button
      type="button"
      onClick={onRoll}
      disabled={disabled}
      className={`flex min-h-14 flex-1 items-center justify-center gap-3 rounded-2xl border-2 px-4 py-2 font-semibold transition active:scale-[0.98] ${
        disabled
          ? 'cursor-not-allowed border-slate-700 bg-slate-900/70 text-slate-400 opacity-75'
          : `cursor-pointer border-slate-200/90 bg-slate-900 text-white shadow-lg ring-2 ${meta.ringClass} hover:bg-slate-800`
      }`}
    >
      <svg
        key={rollKey}
        viewBox="0 0 56 56"
        className={`h-10 w-10 shrink-0 ${rollKey > 0 ? 'pureludo-die-pop' : ''}`}
        aria-hidden="true"
      >
        <rect
          x="2"
          y="2"
          width="52"
          height="52"
          rx="12"
          fill="#f8fafc"
          stroke={meta.fill}
          strokeWidth="3.5"
        />
        {pips ? (
          pips.map(([cx, cy], idx) => (
            <circle key={idx} cx={cx} cy={cy} r="5.2" fill="#0f172a" />
          ))
        ) : (
          <text
            x="28"
            y="35"
            textAnchor="middle"
            fill="#64748b"
            fontSize="24"
            fontWeight="700"
          >
            ?
          </text>
        )}
      </svg>
      <span className="truncate text-sm sm:text-base">{label}</span>
    </button>
  )
}
