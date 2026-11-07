import { Suspense } from "react";
import type { Metadata } from "next";
import { copy } from "@campus/shared";
import { Spinner } from "@/components/ui";
import { SharedPlanView } from "./shared-plan-view";

// A private link between two friends: never indexed, and never leaked through the Referer header.
export const metadata: Metadata = {
  title: "A shared plan",
  robots: { index: false, follow: false, nocache: true },
  referrer: "no-referrer",
};

async function Plan({ params }: { params: PageProps<"/p/[token]">["params"] }) {
  const { token } = await params;
  return <SharedPlanView token={token} />;
}

export default function Page(props: PageProps<"/p/[token]">) {
  return (
    <Suspense
      fallback={
        <main className="mx-auto flex min-h-dvh max-w-md items-center justify-center px-5">
          <Spinner label={copy.meetup.shared.loading} />
        </main>
      }
    >
      <Plan params={props.params} />
    </Suspense>
  );
}
