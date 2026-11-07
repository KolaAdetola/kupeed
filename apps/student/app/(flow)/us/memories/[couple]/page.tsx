import { Suspense } from "react";
import { Spinner } from "@/components/ui";
import { MemoriesWall } from "../memories-wall";

export const metadata = { title: "Our memories" };

/** The kept copy after Couples mode ended (readable for 30 days). `params` is awaited inside <Suspense>. */
export default function ArchivePage({ params }: PageProps<"/us/memories/[couple]">) {
  return (
    <Suspense fallback={<Spinner />}>
      {params.then(({ couple }) => (
        <MemoriesWall coupleId={couple} />
      ))}
    </Suspense>
  );
}
