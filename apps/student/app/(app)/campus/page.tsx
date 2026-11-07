import { TabTransition } from "@/components/tab-transition";
import { CampusView } from "./campus-view";

export const metadata = { title: "Campus" };

export default function CampusPage() {
  return (
    <TabTransition>
      <CampusView />
    </TabTransition>
  );
}
