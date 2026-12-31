/**
 * Whether a key belongs to a Japanese, Chinese or Korean word that is still being composed. Enter
 * only accepts the word then. Safari says that the word is finished before it sends that Enter, and
 * only the old key code 229 still tells.
 */
export const isComposing = ({ nativeEvent }: React.KeyboardEvent) =>
  nativeEvent.isComposing || nativeEvent.keyCode === 229;
