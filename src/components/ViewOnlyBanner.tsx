import React, { useEffect, useState } from "react";
import { View, TouchableOpacity, ActivityIndicator } from "react-native";
import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Eye } from "lucide-react-native";
import { AppText } from "@/src/ui/AppText";
import { appAlert } from "@/src/ui/Dialog";
import { useViewOnly, exitViewOnlySession } from "@/src/services/viewOnlySession";
import { useTopBanner } from "@/src/contexts/TopBannerProvider";

/**
 * Persistent bar shown while a parent is inspecting a child's account.
 *
 * It is intentionally always visible and not dismissible: a parent must
 * never be unsure whose account they're looking at. The lock itself is
 * enforced by the server on every write — this bar just makes the state
 * obvious and gives a one-tap way back.
 */
export default function ViewOnlyBanner() {
  const info = useViewOnly();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const [exiting, setExiting] = useState(false);
  const { setViewOnlyVisible, announcementVisible } = useTopBanner();

  const showing = Boolean(info);
  useEffect(() => {
    setViewOnlyVisible(showing);
    return () => setViewOnlyVisible(false);
  }, [showing, setViewOnlyVisible]);

  if (!info) return null;

  const leave = () => {
    appAlert(
      "Exit view-only mode?",
      "You'll go back to your own account.",
      [
        { text: "Stay", style: "cancel" },
        {
          text: "Exit",
          onPress: async () => {
            setExiting(true);
            const ok = await exitViewOnlySession();
            setExiting(false);
            if (!ok) {
              appAlert(
                "Couldn't switch back",
                "Sign in again to get back into your own account."
              );
              return;
            }
            router.replace("/(tabs)/home");
          },
        },
      ]
    );
  };

  return (
    <View
      className="flex-row items-center gap-2 px-3.5 pb-2.5 bg-[#FDE68A]"
      style={{ paddingTop: announcementVisible ? 6 : insets.top + 6 }}
    >
      <Eye size={15} color="#1A1A1A" />
      <AppText className="flex-1 text-[12.5px] text-[#1A1A1A]" numberOfLines={1}>
        Viewing <AppText type="bold" className="text-[12.5px] text-[#1A1A1A]">{info.childName}</AppText> — read only
      </AppText>
      <TouchableOpacity onPress={leave} className="bg-[#1A1A1A] px-3 py-[5px] rounded-[10px] min-w-13 items-center" disabled={exiting}>
        {exiting ? (
          <ActivityIndicator size="small" color="#1A1A1A" />
        ) : (
          <AppText type="bold" className="text-[#FDE68A] text-[12px]">
            Exit
          </AppText>
        )}
      </TouchableOpacity>
    </View>
  );
}
