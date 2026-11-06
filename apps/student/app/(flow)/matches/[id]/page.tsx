import { Suspense } from "react";
import { Spinner } from "@/components/ui";
import { ChatRoom } from "./chat-room";

export const metadata = { title: "Chat" };

/**
 * `params` is runtime data in Next 16 with Cache Components, so the page itself
 * doesn't await it: the await happens inside <Suspense>, and the static shell
 * (the spinner) can be served instantly.
 */
export default function ChatPage({ params }: PageProps<"/matches/[id]">) {
  return (
    <Suspense fallback={<Spinner label="Loading chat" />}>
      {params.then(({ id }) => (
        <ChatRoom matchId={id} />
      ))}
    </Suspense>
  );
}
