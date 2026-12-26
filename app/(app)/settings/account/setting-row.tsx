/** One line of the Account tab: what it is about, and a button on the right. */
export function SettingRow({
  title,
  action,
  children,
}: {
  title: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="flex flex-wrap items-center justify-between gap-3 border-border not-first:border-t not-first:pt-4">
      <div className="min-w-0 flex-1 basis-48">
        <h2 className="text-sm font-medium">{title}</h2>
        <div className="text-sm break-words text-muted-foreground">{children}</div>
      </div>
      {action}
    </section>
  );
}
