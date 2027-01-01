/** For a button that changes what it does after each press: holding Enter would press it all the time. */
export function ignoreHeldKey(event: React.KeyboardEvent) {
  if (event.repeat && event.key === "Enter") event.preventDefault();
}
