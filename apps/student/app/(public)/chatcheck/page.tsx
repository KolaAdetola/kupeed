"use client";

// TEMPORARY gesture test page. Deleted right after the check. Not part of the product.
import { useState } from "react";
import type { ChatMessage } from "@campus/shared";
import { MessageBubble } from "@/app/(flow)/matches/[id]/message-bubble";

const base: ChatMessage = {
  id: "m1", match_id: "m", sender_id: "them", kind: "text", body: "Hey, saw you at the library",
  sticker: null, starter_id: null, reply_to: null, created_at: "2026-11-06T10:00:00.000Z", read_at: null,
};

export default function ChatCheck() {
  const [log, setLog] = useState<string[]>([]);
  const add = (s: string) => setLog((l) => [...l, s]);
  return (
    <main className="mx-auto flex max-w-md flex-col gap-6 px-5 py-8">
      <ul className="flex flex-col gap-3">
        <MessageBubble
          message={base} quoted={null} mine={false} name="Kofi" reactions={[]} meId="me"
          showTime={false} seen={false}
          onReact={(s) => add(`reacted:${s}`)} onReply={() => add("replied")} onJump={() => {}}
        />
      </ul>
      <button type="button" id="elsewhere" className="rounded-xl bg-card p-4">Elsewhere</button>
      <pre id="log" className="text-sm">{log.join("\n")}</pre>
    </main>
  );
}
