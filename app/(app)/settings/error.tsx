"use client";

import { LoadError } from "@/components/editor/load-error";

export default function SettingsError({ retry }: { error: unknown; retry: () => void }) {
  return <LoadError what="your settings" retry={retry} />;
}
