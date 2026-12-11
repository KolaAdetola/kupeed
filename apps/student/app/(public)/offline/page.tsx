import { WifiOff } from "lucide-react";
import { copy } from "@campus/shared";

const c = copy.offlinePage;

export const metadata = { title: c.title };

export default function OfflinePage() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-4 px-6 text-center">
      <span className="flex size-20 items-center justify-center rounded-3xl bg-sunny text-ink-fixed">
        <WifiOff aria-hidden className="size-10" />
      </span>
      <h1 className="font-display text-3xl font-bold text-indigo dark:text-ink">{c.heading}</h1>
      <p className="text-muted">{c.body}</p>
    </main>
  );
}
