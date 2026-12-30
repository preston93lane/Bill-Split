// Who has paid the payer back. The amount paid is remembered (not just a
// yes/no) so that if the bill changes afterwards, the difference still shows.

import type { PersonTotal, SplitResult } from "./split";

/** personId -> cents they've paid back. */
export type Paid = Record<string, number>;

/** What this person still has to pay. */
export function dueCents(share: PersonTotal, paid: Paid): number {
  return Math.max(0, share.totalCents - (paid[share.person.id] ?? 0));
}

/** Everyone who owes money for this bill, whether or not they've paid it. */
export function debtors(result: SplitResult, payerId: string | null): PersonTotal[] {
  return result.people.filter((p) => p.person.id !== payerId && p.totalCents > 0);
}
