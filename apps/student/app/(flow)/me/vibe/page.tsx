import { Suspense } from "react";
import { Spinner } from "@/components/ui";
import { VibeFlow } from "./vibe-flow";

export const metadata = { title: "Your vibe" };

export default function VibePage() {
  // VibeFlow reads ?from= from the URL, which needs a Suspense boundary under Cache Components.
  return (
    <Suspense fallback={<Spinner />}>
      <VibeFlow />
    </Suspense>
  );
}
