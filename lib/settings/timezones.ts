export type TimezoneGroup = { region: string; zones: { name: string; label: string }[] };

/** "America/Argentina/Buenos_Aires" becomes "Buenos Aires, Argentina", so typing a city finds it. */
export function timezoneLabel(name: string): string {
  const parts = name.replaceAll("_", " ").split("/");
  return (parts.length > 1 ? parts.slice(1) : parts).reverse().join(", ");
}

/**
 * Every timezone, by region. Call it on the server only: browsers know slightly different lists.
 * `saved` is always included, because it may be a name that the list leaves out, such as "UTC".
 */
export function listTimezones(saved: string): TimezoneGroup[] {
  const names = new Set([...Intl.supportedValuesOf("timeZone"), "UTC", saved]);
  const groups = Map.groupBy(names, (name) => (name.includes("/") ? name.split("/")[0] : "Other"));
  return [...groups]
    .map(([region, members]) => ({
      region,
      zones: members
        .map((name) => ({ name, label: timezoneLabel(name) }))
        .sort((a, b) => a.label.localeCompare(b.label, "en")),
    }))
    .sort((a, b) => a.region.localeCompare(b.region, "en"));
}

const QUARTER_MS = 91 * 86_400_000;

/**
 * True if clocks in both zones show the same time now and in the coming seasons. Names can't be
 * compared: Kolkata and Calcutta are one zone, and browsers disagree on what to call it.
 */
export function haveSameClock(a: string, b: string, now: number): boolean {
  if (a === b) return true;
  const clock = (timeZone: string) =>
    new Intl.DateTimeFormat("en-US", { timeZone, dateStyle: "short", timeStyle: "short" });
  const [clockA, clockB] = [clock(a), clock(b)];
  return [0, 1, 2, 3].every((quarter) => {
    const moment = now + quarter * QUARTER_MS;
    return clockA.format(moment) === clockB.format(moment);
  });
}
