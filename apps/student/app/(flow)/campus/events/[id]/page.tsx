import { Suspense } from "react";
import { Spinner } from "@/components/ui";
import { EventDetail } from "./event-detail";

export const metadata = { title: "Event" };

async function Detail({ params }: { params: PageProps<"/campus/events/[id]">["params"] }) {
  const { id } = await params;
  return <EventDetail id={id} />;
}

export default function Page(props: PageProps<"/campus/events/[id]">) {
  return (
    <Suspense fallback={<Spinner />}>
      <Detail params={props.params} />
    </Suspense>
  );
}
