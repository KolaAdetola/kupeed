import { Suspense, type ReactNode } from "react";
import { TabBar, TabBarFallback } from "@/components/tab-bar";
import { ConsentGate } from "@/components/consent-gate";
import { YearLevelGate } from "@/components/year-level-gate";
import { AccountGate } from "@/components/account-gate";
import { NoticesBanner } from "@/components/notices-banner";
import { AnnouncementBanner } from "@/components/announcements/announcement-banner";
import { CheckInBanner } from "@/components/meetup/check-in-banner";
import { CoupleProvider } from "@/components/couples/couple-provider";
import { PushPromptHost } from "@/components/push/push-prompt";
import { InstallPromptHost } from "@/components/install/install-prompt-host";

export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <div // overflow-clip: a card flying off the edge (or fanned cards poking out) must never make the page scroll or
    // grow a scrollbar, which would shrink the layout mid-animation. The fixed tab bar is unaffected.
    className="mx-auto min-h-dvh max-w-md overflow-clip px-5 pt-[max(1.5rem,env(safe-area-inset-top))] pb-32">
      <ConsentGate>
        <AccountGate>
        <YearLevelGate>
          <CoupleProvider>
            <CheckInBanner />
            <Suspense fallback={null}>
              <NoticesBanner />
            </Suspense>
            <Suspense fallback={null}>
              <AnnouncementBanner />
            </Suspense>
            {children}
            <InstallPromptHost />
            <PushPromptHost />
            <Suspense fallback={<TabBarFallback />}>
              <TabBar />
            </Suspense>
          </CoupleProvider>
        </YearLevelGate>
        </AccountGate>
      </ConsentGate>
    </div>
  );
}
