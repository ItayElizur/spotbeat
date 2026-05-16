const timers = new Map<string, ReturnType<typeof setTimeout>>()
const ticks = new Map<string, ReturnType<typeof setInterval>>()
const transitionTimers = new Map<string, ReturnType<typeof setTimeout>>()
const stealWindowTimers = new Map<string, ReturnType<typeof setTimeout>>()

export function startTimer(roomId: string, seconds: number, onExpire: () => void): number {
  clearTimer(roomId)
  const endsAt = Date.now() + seconds * 1000
  timers.set(roomId, setTimeout(onExpire, seconds * 1000))
  return endsAt
}

export function startTick(
  roomId: string,
  timerEndsAt: number,
  onTick: (secondsLeft: number) => void
): void {
  clearTick(roomId)
  const iv = setInterval(() => {
    const secondsLeft = Math.max(0, Math.ceil((timerEndsAt - Date.now()) / 1000))
    onTick(secondsLeft)
    if (secondsLeft <= 0) {
      clearTick(roomId)
    }
  }, 1000)
  ticks.set(roomId, iv)
}

export function clearTimer(roomId: string): void {
  const t = timers.get(roomId)
  if (t) {
    clearTimeout(t)
    timers.delete(roomId)
  }
}

export function clearTick(roomId: string): void {
  const iv = ticks.get(roomId)
  if (iv) {
    clearInterval(iv)
    ticks.delete(roomId)
  }
}

export function startTransitionTimer(roomId: string, seconds: number, onEnd: () => void): void {
  clearTransitionTimer(roomId)
  transitionTimers.set(roomId, setTimeout(onEnd, seconds * 1000))
}

export function clearTransitionTimer(roomId: string): void {
  const t = transitionTimers.get(roomId)
  if (t) {
    clearTimeout(t)
    transitionTimers.delete(roomId)
  }
}

export function startStealWindowTimer(roomId: string, seconds: number, onEnd: () => void): void {
  clearStealWindowTimer(roomId)
  stealWindowTimers.set(roomId, setTimeout(onEnd, seconds * 1000))
}

export function clearStealWindowTimer(roomId: string): void {
  const t = stealWindowTimers.get(roomId)
  if (t) {
    clearTimeout(t)
    stealWindowTimers.delete(roomId)
  }
}
