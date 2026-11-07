import { Suspense } from "react";
import { Spinner } from "@/components/ui";
import { GameScreen } from "./game-screen";

export const metadata = { title: "Game" };

/** `params` is awaited inside <Suspense> (Next 16 with Cache Components), like the chat page. */
export default function GamePage({ params }: PageProps<"/matches/[id]/games/[sessionId]">) {
  return (
    <Suspense fallback={<Spinner label="Loading game" />}>
      {params.then(({ id, sessionId }) => (
        <GameScreen matchId={id} sessionId={sessionId} />
      ))}
    </Suspense>
  );
}
