import { FocusTimer } from "@/components/focus-timer";

export default function FocusPage() {
  return (
    <main className="mx-auto w-full max-w-md p-6">
      <h1 className="mb-4 text-2xl font-semibold">Focus</h1>
      <FocusTimer plannedMinutes={25} />
    </main>
  );
}
