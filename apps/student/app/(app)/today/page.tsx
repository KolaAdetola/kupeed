import { TabTransition } from "@/components/tab-transition";
import { TodayFeed } from "./today-feed";

export const metadata = { title: "Today" };

export default function TodayPage() {
  return (
    <TabTransition>
      <TodayFeed />
    </TabTransition>
  );
}
