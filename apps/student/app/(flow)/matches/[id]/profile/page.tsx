import { Suspense } from "react";
import { Spinner } from "@/components/ui";
import { MatchProfile } from "./match-profile";

export const metadata = { title: "Profile" };

/** `params` is runtime data (Cache Components): awaited inside <Suspense>, like the chat page. */
export default function MatchProfilePage({ params }: PageProps<"/matches/[id]/profile">) {
  return (
    <Suspense fallback={<Spinner label="Loading profile" />}>
      {params.then(({ id }) => (
        <MatchProfile matchId={id} />
      ))}
    </Suspense>
  );
}
