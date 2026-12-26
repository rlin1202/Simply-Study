import { Card } from "@/components/ui/card";

/** The frame of every page outside the signed-in app: login, sign-up, passwords and /welcome. */
export function AuthCard({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <main
      id="main-content"
      tabIndex={-1}
      className="flex min-h-dvh flex-col items-center justify-center px-4 py-6"
    >
      <Card className="w-full max-w-[400px] rounded-lg p-6">
        <div className="flex flex-col gap-1.5">
          <h1 className="text-2xl font-extrabold tracking-tight md:text-3xl">{title}</h1>
          <p className="text-sm text-muted-foreground">{description}</p>
        </div>
        {children}
      </Card>
    </main>
  );
}
