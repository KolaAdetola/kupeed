import { MatchesList } from "./matches-list";

export const metadata = { title: "Matches" };

export default function MatchesPage() {
  return (
    <>
      <h1 className="font-display mb-5 text-3xl font-bold text-indigo dark:text-ink">Matches</h1>
      <MatchesList />
    </>
  );
}
