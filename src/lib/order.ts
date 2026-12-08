/** Navržené množství k objednání: doplnit stav na dvojnásobek minima, alespoň 1. */
export function suggestedOrder(current: number, min: number): number {
  return Math.max(Math.ceil(min * 2 - current), 1);
}
