import { ArrowLeftIcon } from "lucide-react";
import Link from "next/link";

import { Button } from "@/components/ui/button";

/** Returns to the list on screens that show only the open item. */
export function BackLink({ href }: { href: string }) {
  return (
    <Button variant="ghost" asChild className="-ml-2 px-2 lg:hidden">
      <Link href={href}>
        <ArrowLeftIcon aria-hidden />
        Back
      </Link>
    </Button>
  );
}
