import { copy } from "@campus/shared";
import { TeamChatView } from "./team-chat";

export const metadata = { title: copy.announcements.teamName };

/** The read-only Kupeed Team chat. A fixed segment, so it wins over /matches/[id]. */
export default function TeamChatPage() {
  return <TeamChatView />;
}
