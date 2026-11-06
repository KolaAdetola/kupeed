import { TabTransition } from "@/components/tab-transition";
import { MePanel } from "./me-panel";

export const metadata = { title: "Me" };

export default function MePage() {
  return (
    <TabTransition>
      <MePanel />
    </TabTransition>
  );
}
