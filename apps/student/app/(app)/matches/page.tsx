import { TabTransition } from "@/components/tab-transition";
import { MatchesTabs } from "./matches-tabs";

export const metadata = { title: "Matches" };

export default function MatchesPage() {
  return (
    <TabTransition>
      <h1 className="font-display mb-5 text-3xl font-bold text-indigo dark:text-ink">Matches</h1>
      <MatchesTabs />
    </TabTransition>
  );
}
