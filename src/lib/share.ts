import { formatMoney } from "./money";
import { debtors, dueCents, type Paid } from "./payments";
import { billTotal } from "./receipt";
import { shareLabel, type PersonTotal, type SplitResult } from "./split";
import type { Bill, Person } from "./types";
import { venmoNote, venmoPayLink } from "./venmo";

export interface ShareOptions {
  /** Who covered the bill; their line is marked and they get paid back. */
  payer?: Person | null;
  /** The payer's Venmo username, to add a pay link for everyone else. */
  venmo?: string;
  /** Item-by-item breakdown. Left out when an image of it is attached. */
  details?: boolean;
  /** Who has already paid back: they're marked and get no pay link. */
  paid?: Paid;
}

/** Plain-text summary that reads well in a text message or DM. */
export function buildShareText(bill: Bill, result: SplitResult, options: ShareOptions = {}): string {
  const { payer = null, venmo = "", details = true, paid = {} } = options;
  const title = bill.merchant ? `${bill.merchant} bill split` : "Bill split";
  const out: string[] = [`🧾 ${title}`, ""];

  for (const p of result.people) {
    const status =
      payer?.id === p.person.id
        ? " (paid the bill)"
        : p.totalCents > 0 && dueCents(p, paid) === 0
          ? " (paid)"
          : "";
    out.push(`${p.person.name}: ${formatMoney(p.totalCents)}${status}`);
  }

  const extras = [
    bill.taxCents ? `${formatMoney(bill.taxCents)} tax` : null,
    bill.tipCents ? `${formatMoney(bill.tipCents)} tip` : null,
    bill.feesCents ? `${formatMoney(bill.feesCents)} fees` : null,
  ].filter(Boolean);
  out.push(
    "",
    `Total ${formatMoney(billTotal(bill))}${extras.length ? ` (incl. ${extras.join(" + ")})` : ""}`,
  );

  const owing = debtors(result, payer?.id ?? null).filter((p) => dueCents(p, paid) > 0);
  if (venmo && owing.length > 0) {
    out.push("", payer ? `Pay ${payer.name} on Venmo (@${venmo}):` : `Pay on Venmo (@${venmo}):`);
    const note = venmoNote(bill.merchant);
    // Name, then link, then a blank line, so each person's link stands apart.
    for (const p of owing) {
      out.push("", p.person.name, venmoPayLink(venmo, dueCents(p, paid), note));
    }
  } else if (payer && owing.length > 0) {
    out.push("", `Everyone pays back ${payer.name}.`);
  }

  if (!details) return out.join("\n");

  out.push("", "Details");
  for (const p of result.people) {
    out.push("", `${p.person.name} — ${formatMoney(p.totalCents)}`);
    for (const line of p.lines) {
      const share = line.item.shared
        ? ` (table, ${shareLabel(line.splitWays)})`
        : line.splitWays > 1
          ? ` (${shareLabel(line.splitWays)})`
          : "";
      out.push(`• ${line.item.name}${share} ${formatMoney(line.cents)}`);
    }
    const parts = [
      p.taxCents ? `tax ${formatMoney(p.taxCents)}` : null,
      p.tipCents ? `tip ${formatMoney(p.tipCents)}` : null,
      p.feesCents ? `fees ${formatMoney(p.feesCents)}` : null,
    ].filter(Boolean);
    if (parts.length) out.push(`+ ${parts.join(", ")}`);
  }

  return out.join("\n");
}

/**
 * A payment reminder for the people who haven't paid yet: one person gets a
 * personal message, several get one message for the group chat.
 */
export function paymentReminderText(
  bill: Bill,
  unpaid: PersonTotal[],
  options: Pick<ShareOptions, "payer" | "venmo" | "paid"> = {},
): string {
  const { payer = null, venmo = "", paid = {} } = options;
  const place = bill.merchant ? ` for ${bill.merchant}` : "";
  const note = venmoNote(bill.merchant);
  const link = (p: PersonTotal) => (venmo ? venmoPayLink(venmo, dueCents(p, paid), note) : null);

  const [only] = unpaid;
  if (unpaid.length === 1 && only) {
    const whom = payer ? ` ${payer.name}` : "";
    const first = `⏰ Hey ${only.person.name}! Reminder to pay${whom} ${formatMoney(dueCents(only, paid))}${place}.`;
    return [first, link(only)].filter(Boolean).join("\n");
  }

  const out = [`⏰ Reminder: still waiting on payment${place}`];
  if (payer) out.push("", venmo ? `Pay ${payer.name} on Venmo (@${venmo}):` : `Pay ${payer.name} back:`);
  for (const p of unpaid) {
    out.push("", `${p.person.name} — ${formatMoney(dueCents(p, paid))}`);
    const url = link(p);
    if (url) out.push(url);
  }
  return out.join("\n");
}
