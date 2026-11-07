import { Suspense, type ReactNode } from "react";
import { TabBar, TabBarFallback } from "@/components/tab-bar";
import { ConsentGate } from "@/components/consent-gate";
import { YearLevelGate } from "@/components/year-level-gate";
import { CheckInBanner } from "@/components/meetup/check-in-banner";
import { CoupleProvider } from "@/components/couples/couple-provider";

export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <div // overflow-clip: a card flying off the edge (or fanned cards poking out) must never make the page scroll or
    // grow a scrollbar, which would shrink the layout mid-animation. The fixed tab bar is unaffected.
    className="mx-auto min-h-dvh max-w-md overflow-clip px-5 pt-[max(1.5rem,env(safe-area-inset-top))] pb-32">
      <ConsentGate>
        <YearLevelGate>
          <CoupleProvider>
            <CheckInBanner />
            {children}
            <Suspense fallback={<TabBarFallback />}>
              <TabBar />
            </Suspense>
          </CoupleProvider>
        </YearLevelGate>
      </ConsentGate>
    </div>
  );
}
