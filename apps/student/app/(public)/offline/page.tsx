import { WifiOff } from "lucide-react";

export const metadata = { title: "Offline" };

export default function OfflinePage() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-4 px-6 text-center">
      <span className="flex size-20 items-center justify-center rounded-3xl bg-sunny text-ink-fixed">
        <WifiOff aria-hidden className="size-10" />
      </span>
      <h1 className="font-display text-3xl font-bold text-indigo dark:text-ink">No connection right now</h1>
      <p className="text-muted">Your data took a lecture break. We&rsquo;ll pick up where you left off once you&rsquo;re back online.</p>
    </main>
  );
}
