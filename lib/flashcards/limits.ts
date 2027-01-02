/** Apart from the schemas, so that a form can use them without sending zod to the browser. */
export const LIMITS = {
  deckName: 60,
  /** One side of a card. A question and each of its options can be as long, because they are made of it. */
  side: 1_000,
  /** The page of a deck and a quiz made from it work through all of its cards. */
  cardsPerDeck: 500,
  quizTitle: 60,
  questionsPerQuiz: 50,
  /** The fewest and the most options of a question. */
  minOptions: 2,
  maxOptions: 6,
  /** The oldest results make room for new ones, because an attempt holds a copy of its questions. */
  attemptsPerQuiz: 20,
  attempts: 200,
} as const;
