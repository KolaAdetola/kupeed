import { PageHeader } from "@/components/page-header";
import { ComingSoon } from "@/components/coming-soon";

export const metadata = { title: "Safety insights" };

export default function InsightsPage() {
  return (
    <>
      <PageHeader title="Safety insights" />
      <ComingSoon
        what="Report-reason trends, response times against the 24-hour target, and repeat offenders."
        rpcs={["admin_safety_insights()", "repeat_offenders (view)"]}
      />
    </>
  );
}
