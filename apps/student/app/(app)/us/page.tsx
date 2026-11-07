import { TabTransition } from "@/components/tab-transition";
import { UsHome } from "./us-home";

export const metadata = { title: "Us" };

export default function UsPage() {
  return (
    <TabTransition>
      <UsHome />
    </TabTransition>
  );
}
