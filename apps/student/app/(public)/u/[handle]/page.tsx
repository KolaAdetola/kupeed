import { Suspense } from "react";
import type { Metadata } from "next";
import { Spinner } from "@/components/ui";
import { HandleLanding } from "./handle-landing";

// A handle link (/@name is rewritten to here). Never indexed, never leaks through the Referer header, and it says
// the same thing whether or not the handle exists: nothing about a person is in the page until you are signed in.
export const metadata: Metadata = {
  title: "Kupeed",
  robots: { index: false, follow: false, nocache: true },
  referrer: "no-referrer",
};

async function Landing({ params }: { params: PageProps<"/u/[handle]">["params"] }) {
  const { handle } = await params;
  return <HandleLanding handle={decodeURIComponent(handle)} />;
}

export default function Page(props: PageProps<"/u/[handle]">) {
  return (
    <Suspense
      fallback={
        <main className="mx-auto flex min-h-dvh max-w-md items-center justify-center px-5">
          <Spinner />
        </main>
      }
    >
      <Landing params={props.params} />
    </Suspense>
  );
}
