/**
 * Only the fields that differ from those that a form began with. Sending all of them from a tab that
 * was open for a while would undo what another tab changed in the others. O(number of fields).
 */
export const changedFields = <Fields extends object>(from: Fields, to: Fields): Partial<Fields> =>
  Object.fromEntries(
    Object.entries(to).filter(([name, value]) => from[name as keyof Fields] !== value),
  ) as Partial<Fields>;
