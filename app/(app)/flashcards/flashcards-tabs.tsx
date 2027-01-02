import { LinkTabs } from "@/components/link-tabs";

const TABS = [
  { href: "/flashcards", label: "Decks" },
  { href: "/flashcards/quizzes", label: "Quizzes" },
] as const;

/** Above the two lists. An open deck or quiz has a way back instead. */
export const FlashcardsTabs = () => <LinkTabs label="Flashcards" tabs={TABS} className="mb-6" />;
