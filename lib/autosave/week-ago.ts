/** What is blank for longer than this counts as left behind. A tab with it can be open for a while. */
export const weekAgo = () => new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
