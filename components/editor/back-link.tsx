import { ArrowLeftIcon } from "lucide-react";
import Link from "next/link";

import { Button } from "@/components/ui/button";

/** Leaves the open document for the list it is in. */
export function BackLink({ href, name }: { href: string; name: string }) {
  return (
    <Button variant="ghost" asChild className="px-2">
      <Link href={href}>
        <ArrowLeftIcon aria-hidden />
        {/* On a phone the arrow is enough when the bar has to say that something isn't saved. */}
        <span className="max-sm:group-has-[[data-save-details]]/bar:sr-only">
          <span className="sr-only">Back to </span>
          {name}
        </span>
      </Link>
    </Button>
  );
}
