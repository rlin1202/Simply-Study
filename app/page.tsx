export default function Home() {
  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="mx-auto flex w-full max-w-3xl flex-1 flex-col justify-center gap-3 p-4 md:p-6"
    >
      <h1 className="text-2xl font-semibold tracking-tight">Simply Study</h1>
      <p className="text-base text-muted-foreground">
        Track deadlines, manage tasks, focus, take notes and journal in one place.
      </p>
    </main>
  );
}
