import React, { createContext, useContext, useMemo, useState } from "react";

/**
 * Coordinates the banners that sit ABOVE the navigator in app/_layout.tsx
 * (the announcement banner and the view-only banner).
 *
 * Why this exists: those banners are outside any SafeAreaView, so whichever
 * one is topmost has to apply the status-bar inset itself. But the screens
 * below then apply the SAME inset again — `<SafeAreaView edges={["top"]}>`
 * and `useSafeAreaInsets()` have no idea a banner already consumed that
 * space — which left a tall empty gap under the banner on every screen.
 *
 * So: banners register here, the topmost visible one takes the inset, and
 * app/_layout.tsx zeroes the top inset for everything below while any banner
 * is showing. Patching the nine-plus screens individually would have been
 * the wrong fix — they're each correct on their own.
 */
interface TopBannerState {
  announcementVisible: boolean;
  viewOnlyVisible: boolean;
  /** The offline / catching-up bar. Counts toward the inset like the rest. */
  offlineVisible: boolean;
  setAnnouncementVisible: (v: boolean) => void;
  setViewOnlyVisible: (v: boolean) => void;
  setOfflineVisible: (v: boolean) => void;
  /** True when any banner occupies the top of the screen. */
  anyBannerVisible: boolean;
}

const TopBannerContext = createContext<TopBannerState>({
  announcementVisible: false,
  viewOnlyVisible: false,
  offlineVisible: false,
  setAnnouncementVisible: () => {},
  setViewOnlyVisible: () => {},
  setOfflineVisible: () => {},
  anyBannerVisible: false,
});

export function TopBannerProvider({ children }: { children: React.ReactNode }) {
  const [announcementVisible, setAnnouncementVisible] = useState(false);
  const [viewOnlyVisible, setViewOnlyVisible] = useState(false);
  const [offlineVisible, setOfflineVisible] = useState(false);

  const value = useMemo(
    () => ({
      announcementVisible,
      viewOnlyVisible,
      offlineVisible,
      setAnnouncementVisible,
      setViewOnlyVisible,
      setOfflineVisible,
      anyBannerVisible:
        announcementVisible || viewOnlyVisible || offlineVisible,
    }),
    [announcementVisible, viewOnlyVisible, offlineVisible]
  );

  return (
    <TopBannerContext.Provider value={value}>
      {children}
    </TopBannerContext.Provider>
  );
}

export function useTopBanner() {
  return useContext(TopBannerContext);
}
