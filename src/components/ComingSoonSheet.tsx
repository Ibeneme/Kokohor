import React from "react";
import { View, TouchableOpacity, ScrollView } from "react-native";
import { Modal } from "@/src/ui/AppModal";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  X,
  ShieldCheck,
  MessageSquare,
  Clock,
  Eye,
  Sparkles,
} from "lucide-react-native";
import { AppText } from "@/src/ui/AppText";
import { useTheme } from "@/src/contexts/ThemeProvider";

export interface ComingSoonPoint {
  icon: React.ReactNode;
  title: string;
  body: string;
}

/**
 * Generic "Coming Soon" bottom sheet used to introduce a feature that is
 * announced but not switched on yet.
 */
export function ComingSoonSheet({
  visible,
  onClose,
  eyebrow,
  title,
  intro,
  points,
  footnote,
}: {
  visible: boolean;
  onClose: () => void;
  eyebrow?: string;
  title: string;
  intro: string;
  points?: ComingSoonPoint[];
  footnote?: string;
}) {
  const tc = useTheme().colors;
  const insets = useSafeAreaInsets();

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View className="flex-1 bg-overlay justify-end">
        <TouchableOpacity className="flex-1" activeOpacity={1} onPress={onClose} />
        <View className="bg-modal-background rounded-tl-[26px] rounded-tr-[26px] px-5.5 pt-2.5" style={{ paddingBottom: insets.bottom + 22 }}>
          <View className="w-10.5 h-1 rounded-[2px] bg-border self-center mb-4" />

          <View className="flex-row items-center justify-between mb-3">
            <View className="flex-row items-center gap-[5px] bg-primary px-[9px] py-1 rounded-[9px]">
              <Sparkles size={13} color="#1A1A1A" />
              <AppText type="bold" className="text-[10px] text-[#1A1A1A] tracking-[1px]">
                {eyebrow || "COMING SOON"}
              </AppText>
            </View>
            <TouchableOpacity onPress={onClose} hitSlop={10} accessibilityLabel="Close">
              <X size={20} color={tc.text} />
            </TouchableOpacity>
          </View>

          <AppText type="bold" className="text-[21px] text-text mb-1.5">
            {title}
          </AppText>
          <AppText className="text-[14px] text-text-secondary leading-[20px]">{intro}</AppText>

          {!!points?.length && (
            <ScrollView
              className="max-h-80"
              contentContainerClassName="pt-1.5"
              showsVerticalScrollIndicator={false}
            >
              {points.map((p) => (
                <View key={p.title} className="flex-row gap-3 mt-4">
                  <View className="w-8.5 h-8.5 rounded-[11px] bg-surface border border-border items-center justify-center">{p.icon}</View>
                  <View className="flex-1">
                    <AppText type="bold" className="text-[14.5px] text-text">
                      {p.title}
                    </AppText>
                    <AppText className="text-[12.8px] text-text-muted mt-0.5 leading-[18px]">{p.body}</AppText>
                  </View>
                </View>
              ))}
            </ScrollView>
          )}

          {!!footnote && <AppText className="text-[12.5px] text-text-muted leading-[18px] mt-4.5 italic">{footnote}</AppText>}

          <TouchableOpacity className="bg-primary h-12.5 rounded-[14px] items-center justify-center mt-5" onPress={onClose}>
            <AppText type="bold" className="text-[#1A1A1A] text-[15px]">
              Got it
            </AppText>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

/** The Parental Controls overview, ready to drop in anywhere. */
export function ParentalControlsComingSoon({
  visible,
  onClose,
}: {
  visible: boolean;
  onClose: () => void;
}) {
  const tc = useTheme().colors;
  return (
    <ComingSoonSheet
      visible={visible}
      onClose={onClose}
      title="Parental Controls"
      intro="A guided way for parents and guardians to keep younger family members safe on Kokohor — protection that fits their age, and loosens as they grow up."
      points={[
        {
          icon: <ShieldCheck size={17} color={tc.primary} />,
          title: "Guided protection by age",
          body: "Add a child with their age, and Kokohor sets sensible safety limits for them from the start.",
        },
        {
          icon: <MessageSquare size={17} color={tc.primary} />,
          title: "Communication boundaries",
          body: "Keep messages and calls to your family circle and trusted contacts, so strangers can't reach them.",
        },
        {
          icon: <Clock size={17} color={tc.primary} />,
          title: "Healthy screen habits",
          body: "Quiet hours and daily time limits to keep Kokohor out of homework and bedtime.",
        },
        {
          icon: <Eye size={17} color={tc.primary} />,
          title: "Oversight, not surveillance",
          body: "Check in on activity and look at their account in read-only mode — you can never post or message as them."
        },
      ]}
      footnote="When they turn 18, their account becomes fully their own and every limit is lifted automatically."
    />
  );
}
