const money = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
});

export function formatCentsToDollars(
  cents: number,
  showPositiveSign = false,
): string {
  const absolute = BigInt(Math.abs(cents));
  const fraction = String(absolute % 100n).padStart(2, "0");
  const value = money
    .formatToParts(absolute / 100n)
    .map((part) => (part.type === "fraction" ? fraction : part.value))
    .join("");

  if (cents < 0) return `−${value}`;
  if (cents > 0 && showPositiveSign) return `+${value}`;
  return value;
}

export function parseMoneyToCents(input: string): number | null {
  const match = /^(\d+)(?:[,.](\d{1,2}))?$/.exec(input.trim());
  if (!match) return null;

  const cents =
    BigInt(match[1]) * 100n + BigInt((match[2] ?? "").padEnd(2, "0"));
  return cents > 0n && cents <= BigInt(Number.MAX_SAFE_INTEGER)
    ? Number(cents)
    : null;
}
