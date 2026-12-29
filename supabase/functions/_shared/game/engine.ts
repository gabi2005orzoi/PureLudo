import {
  getCapturableTokens,
  getGlobalTrackIndex,
  isValidDice,
  validateAndOrderColors,
} from './board.ts'
import {
  BASE_PROGRESS,
  HOME_PROGRESS,
  MAX_CONSECUTIVE_SIXES,
  START_PROGRESS,
} from './constants.ts'
import type {
  ActionResult,
  GameEvent,
  GameState,
  LegalMove,
  PlayerColor,
  PlayerState,
  TokenIndex,
  TokensTuple,
} from './types.ts'

const TOKEN_INDICES: readonly TokenIndex[] = [0, 1, 2, 3]

function clonePlayers(players: readonly PlayerState[]): PlayerState[] {
  return players.map((player) => ({
    color: player.color,
    tokens: [
      player.tokens[0],
      player.tokens[1],
      player.tokens[2],
      player.tokens[3],
    ] as TokensTuple,
    active: player.active,
  }))
}

function getPlayerByColor(
  players: readonly PlayerState[],
  color: PlayerColor,
): PlayerState | undefined {
  return players.find((player) => player.color === color)
}

function assertPlaying(state: GameState): void {
  if (state.status !== 'playing') {
    throw new Error('Meciul s-a încheiat.')
  }
}

export function createGameState(
  colors: readonly PlayerColor[],
  firstTurnColor: PlayerColor,
): GameState {
  const orderedColors = validateAndOrderColors(colors)

  if (!orderedColors.includes(firstTurnColor)) {
    throw new Error(`Primul jucător (${firstTurnColor}) nu participă în meci.`)
  }

  return {
    status: 'playing',
    players: orderedColors.map((color) => ({
      color,
      tokens: [BASE_PROGRESS, BASE_PROGRESS, BASE_PROGRESS, BASE_PROGRESS],
      active: true,
    })),
    currentTurn: firstTurnColor,
    phase: 'awaiting_roll',
    lastDice: null,
    consecutiveSixes: 0,
    winner: null,
    winReason: null,
  }
}

export function getNextActiveColor(
  state: GameState,
  currentColor: PlayerColor,
): PlayerColor {
  const total = state.players.length
  const startIdx = state.players.findIndex((p) => p.color === currentColor)
  if (startIdx === -1) {
    throw new Error(`Jucătorul ${currentColor} nu există în meci.`)
  }

  for (let offset = 1; offset <= total; offset += 1) {
    const candidate = state.players[(startIdx + offset) % total]
    if (candidate.active) {
      return candidate.color
    }
  }

  throw new Error('Nu există jucători activi în meci.')
}

export function getLegalMoves(state: GameState, dice?: number): LegalMove[] {
  if (state.status !== 'playing') {
    return []
  }

  const effectiveDice = dice ?? state.lastDice
  if (effectiveDice === null || !isValidDice(effectiveDice)) {
    return []
  }

  const currentPlayer = getPlayerByColor(state.players, state.currentTurn)
  if (!currentPlayer || !currentPlayer.active) {
    return []
  }

  const moves: LegalMove[] = []

  for (const tokenIndex of TOKEN_INDICES) {
    const from = currentPlayer.tokens[tokenIndex]
    if (from === HOME_PROGRESS) {
      continue
    }

    let to: number
    let exitsBase = false
    if (from === BASE_PROGRESS) {
      if (effectiveDice !== 6) {
        continue
      }
      to = START_PROGRESS
      exitsBase = true
    } else {
      to = from + effectiveDice
      if (to > HOME_PROGRESS) {
        continue
      }
    }

    const destGlobal = getGlobalTrackIndex(currentPlayer.color, to)
    const captures =
      destGlobal !== null
        ? getCapturableTokens(state, currentPlayer.color, destGlobal)
        : []

    moves.push({
      tokenIndex,
      from,
      to,
      exitsBase,
      reachesHome: to === HOME_PROGRESS,
      captures,
    })
  }

  return moves
}

export function isSingleLogicalMove(legalMoves: readonly LegalMove[]): boolean {
  if (legalMoves.length === 0) {
    return false
  }
  const firstFrom = legalMoves[0].from
  return legalMoves.every((move) => move.from === firstFrom)
}

function getMovePriority(move: LegalMove): number {
  if (move.captures.length > 0) {
    return 4
  }
  if (move.reachesHome) {
    return 3
  }
  if (move.exitsBase) {
    return 2
  }
  return 1
}

function executeMove(
  state: GameState,
  tokenIndex: TokenIndex,
  auto: boolean,
): ActionResult {
  assertPlaying(state)

  if (state.phase !== 'awaiting_move' || state.lastDice === null) {
    throw new Error('Nu se poate muta un pion în faza curentă.')
  }

  const dice = state.lastDice
  const legalMoves = getLegalMoves(state, dice)
  const move = legalMoves.find((candidate) => candidate.tokenIndex === tokenIndex)
  if (!move) {
    throw new Error(
      `Mutare invalidă pentru pionul ${tokenIndex} al jucătorului ${state.currentTurn} cu zarul ${dice}.`,
    )
  }

  const nextPlayers = clonePlayers(state.players)
  const mover = getPlayerByColor(nextPlayers, state.currentTurn)
  if (!mover) {
    throw new Error(`Jucătorul curent (${state.currentTurn}) lipsește.`)
  }

  mover.tokens[move.tokenIndex] = move.to

  const events: GameEvent[] = [
    {
      type: 'token_moved',
      color: state.currentTurn,
      tokenIndex: move.tokenIndex,
      from: move.from,
      to: move.to,
      dice,
      auto,
    },
  ]

  for (const captured of move.captures) {
    const victim = getPlayerByColor(nextPlayers, captured.color)
    if (victim) {
      victim.tokens[captured.tokenIndex] = BASE_PROGRESS
      events.push({
        type: 'token_captured',
        byColor: state.currentTurn,
        capturedColor: captured.color,
        capturedTokenIndex: captured.tokenIndex,
        globalIndex: captured.globalIndex,
      })
    }
  }

  const hasWon = mover.tokens.every((progress) => progress === HOME_PROGRESS)
  if (hasWon) {
    events.push({
      type: 'match_finished',
      winner: mover.color,
      reason: 'all_tokens_home',
    })

    return {
      state: {
        status: 'finished',
        players: nextPlayers,
        currentTurn: state.currentTurn,
        phase: 'awaiting_roll',
        lastDice: dice,
        consecutiveSixes: 0,
        winner: mover.color,
        winReason: 'all_tokens_home',
      },
      events,
    }
  }

  const grantsBonusRoll =
    dice === 6 || move.captures.length > 0 || move.reachesHome

  if (grantsBonusRoll) {
    return {
      state: {
        status: 'playing',
        players: nextPlayers,
        currentTurn: state.currentTurn,
        phase: 'awaiting_roll',
        lastDice: dice,
        consecutiveSixes: state.consecutiveSixes,
        winner: null,
        winReason: null,
      },
      events,
    }
  }

  const nextTurn = getNextActiveColor(
    { ...state, players: nextPlayers },
    state.currentTurn,
  )

  events.push({
    type: 'turn_changed',
    from: state.currentTurn,
    to: nextTurn,
  })

  return {
    state: {
      status: 'playing',
      players: nextPlayers,
      currentTurn: nextTurn,
      phase: 'awaiting_roll',
      lastDice: dice,
      consecutiveSixes: 0,
      winner: null,
      winReason: null,
    },
    events,
  }
}

export function rollDice(state: GameState, diceValue: number): ActionResult {
  assertPlaying(state)

  if (state.phase !== 'awaiting_roll') {
    throw new Error('Nu se poate arunca zarul în faza curentă.')
  }

  if (!isValidDice(diceValue)) {
    throw new Error(`Valoare de zar invalidă: ${String(diceValue)}.`)
  }

  const consecutiveSixes = diceValue === 6 ? state.consecutiveSixes + 1 : 0
  const events: GameEvent[] = [
    {
      type: 'dice_rolled',
      color: state.currentTurn,
      dice: diceValue,
      consecutiveSixes,
    },
  ]

  if (consecutiveSixes >= MAX_CONSECUTIVE_SIXES) {
    const nextTurn = getNextActiveColor(state, state.currentTurn)
    events.push({
      type: 'third_six_forfeited',
      color: state.currentTurn,
    })
    events.push({
      type: 'turn_changed',
      from: state.currentTurn,
      to: nextTurn,
    })

    return {
      state: {
        status: 'playing',
        players: clonePlayers(state.players),
        currentTurn: nextTurn,
        phase: 'awaiting_roll',
        lastDice: diceValue,
        consecutiveSixes: 0,
        winner: null,
        winReason: null,
      },
      events,
    }
  }

  const rolledState: GameState = {
    status: 'playing',
    players: clonePlayers(state.players),
    currentTurn: state.currentTurn,
    phase: 'awaiting_move',
    lastDice: diceValue,
    consecutiveSixes,
    winner: null,
    winReason: null,
  }

  const legalMoves = getLegalMoves(rolledState, diceValue)
  if (legalMoves.length === 0) {
    const keepsTurn = diceValue === 6
    events.push({
      type: 'no_moves',
      color: state.currentTurn,
      dice: diceValue,
      keepsTurn,
    })

    if (keepsTurn) {
      return {
        state: {
          ...rolledState,
          phase: 'awaiting_roll',
        },
        events,
      }
    }

    const nextTurn = getNextActiveColor(rolledState, state.currentTurn)
    events.push({
      type: 'turn_changed',
      from: state.currentTurn,
      to: nextTurn,
    })

    return {
      state: {
        ...rolledState,
        currentTurn: nextTurn,
        phase: 'awaiting_roll',
        consecutiveSixes: 0,
      },
      events,
    }
  }

  if (isSingleLogicalMove(legalMoves)) {
    const moveResult = executeMove(rolledState, legalMoves[0].tokenIndex, true)
    return {
      state: moveResult.state,
      events: [...events, ...moveResult.events],
    }
  }

  return {
    state: rolledState,
    events,
  }
}

export function moveToken(
  state: GameState,
  tokenIndex: TokenIndex,
): ActionResult {
  return executeMove(state, tokenIndex, false)
}

export function chooseTimeoutToken(state: GameState): TokenIndex {
  assertPlaying(state)

  if (state.phase !== 'awaiting_move' || state.lastDice === null) {
    throw new Error('Nu există o alegere de pion în faza curentă.')
  }

  const legalMoves = getLegalMoves(state, state.lastDice)
  if (legalMoves.length === 0) {
    throw new Error('Nu există mutări valide pentru timeout.')
  }

  const sorted = [...legalMoves].sort((a, b) => {
    const priorityDiff = getMovePriority(b) - getMovePriority(a)
    if (priorityDiff !== 0) {
      return priorityDiff
    }
    const progressDiff = b.from - a.from
    if (progressDiff !== 0) {
      return progressDiff
    }
    return a.tokenIndex - b.tokenIndex
  })

  return sorted[0].tokenIndex
}

export function applyTimeout(
  state: GameState,
  diceValue?: number,
): ActionResult {
  assertPlaying(state)

  if (state.phase === 'awaiting_roll') {
    if (diceValue === undefined) {
      throw new Error(
        'Valoarea zarului este obligatorie pentru timeout în faza awaiting_roll.',
      )
    }

    const rolled = rollDice(state, diceValue)
    if (
      rolled.state.status === 'playing' &&
      rolled.state.phase === 'awaiting_move'
    ) {
      const chosenToken = chooseTimeoutToken(rolled.state)
      const moved = executeMove(rolled.state, chosenToken, true)
      return {
        state: moved.state,
        events: [...rolled.events, ...moved.events],
      }
    }

    return rolled
  }

  const chosenToken = chooseTimeoutToken(state)
  return executeMove(state, chosenToken, true)
}

export function leaveMatch(state: GameState, color: PlayerColor): ActionResult {
  assertPlaying(state)

  const nextPlayers = clonePlayers(state.players)
  const leavingPlayer = getPlayerByColor(nextPlayers, color)
  if (!leavingPlayer) {
    throw new Error(`Jucătorul ${color} nu există în meci.`)
  }
  if (!leavingPlayer.active) {
    throw new Error(`Jucătorul ${color} a părăsit deja meciul.`)
  }

  leavingPlayer.active = false
  leavingPlayer.tokens = [
    BASE_PROGRESS,
    BASE_PROGRESS,
    BASE_PROGRESS,
    BASE_PROGRESS,
  ]

  const events: GameEvent[] = [
    {
      type: 'player_left',
      color,
    },
  ]

  const remainingActive = nextPlayers.filter((player) => player.active)
  if (remainingActive.length === 1) {
    const winner = remainingActive[0].color
    events.push({
      type: 'match_finished',
      winner,
      reason: 'last_player_standing',
    })

    return {
      state: {
        status: 'finished',
        players: nextPlayers,
        currentTurn: winner,
        phase: 'awaiting_roll',
        lastDice: null,
        consecutiveSixes: 0,
        winner,
        winReason: 'last_player_standing',
      },
      events,
    }
  }

  if (state.currentTurn === color) {
    const nextTurn = getNextActiveColor(
      { ...state, players: nextPlayers },
      color,
    )
    events.push({
      type: 'turn_changed',
      from: color,
      to: nextTurn,
    })

    return {
      state: {
        status: 'playing',
        players: nextPlayers,
        currentTurn: nextTurn,
        phase: 'awaiting_roll',
        lastDice: null,
        consecutiveSixes: 0,
        winner: null,
        winReason: null,
      },
      events,
    }
  }

  return {
    state: {
      ...state,
      players: nextPlayers,
    },
    events,
  }
}
