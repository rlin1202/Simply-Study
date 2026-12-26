import { Skeleton } from "@/components/ui/skeleton";

/**
 * Every tab has its own loading.tsx that shows this. One loading.tsx for all of Settings would sit
 * above the tabs, so it stays on screen when you switch and can't show that the next tab is loading.
 */
export function SettingsSkeleton() {
  return <Skeleton className="h-64 w-full" />;
}
