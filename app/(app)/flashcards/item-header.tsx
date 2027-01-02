import { PencilIcon } from "lucide-react";

import { FormError } from "@/components/auth/form-parts";
import { DeleteButton } from "@/components/delete-button";
import { BackLink } from "@/components/editor/back-link";
import { Button } from "@/components/ui/button";

/** The top of an open deck or quiz: the way back, its name, and the buttons to rename and delete it. */
export function ItemHeader({
  back,
  name,
  question,
  explanation,
  isDeleting,
  error,
  onRename,
  onDelete,
}: {
  back: { href: string; name: string };
  name: string;
  /** What is asked before it is deleted. */
  question: string;
  explanation: string;
  isDeleting: boolean;
  error: string | null;
  onRename: () => void;
  onDelete: () => void;
}) {
  return (
    <>
      <div className="-ml-2 flex">
        <BackLink {...back} />
      </div>
      <div className="flex items-start gap-2">
        <h2 dir="auto" className="min-w-0 py-1 text-lg font-extrabold wrap-anywhere">
          {name}
        </h2>
        <Button
          variant="ghost"
          size="icon"
          aria-haspopup="dialog"
          aria-label={`Rename ${name}`}
          className="ml-auto"
          onClick={onRename}
        >
          <PencilIcon aria-hidden />
        </Button>
        <DeleteButton
          name={name}
          question={question}
          explanation={explanation}
          disabled={isDeleting}
          className=""
          onConfirm={onDelete}
        />
      </div>
      <FormError>{error}</FormError>
    </>
  );
}
