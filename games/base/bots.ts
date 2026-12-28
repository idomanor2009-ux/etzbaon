/** Turns "I want to tap now" into a finger that goes down and straight up again. */
export function tapping() {
  const down = new Set<string>()
  return (id: string, want: boolean): boolean => {
    if (down.delete(id)) return false
    if (want) down.add(id)
    return want
  }
}
