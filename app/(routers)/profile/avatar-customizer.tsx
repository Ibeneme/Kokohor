import React, { useState } from "react";
import { View, ScrollView, TouchableOpacity, ActivityIndicator } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { ChevronLeft } from "lucide-react-native";
import { useDispatch, useSelector } from "react-redux";
import { AppDispatch, RootState } from "@/src/redux/store";
import { setUser } from "@/src/redux/slices/userSlice";
import axiosInstance from "@/src/redux/services/axiosInstance";
import { AppText } from "@/src/ui/AppText";
import { useTheme } from "@/src/contexts/ThemeProvider";
import { appAlert } from "@/src/ui/Dialog";
import { CharacterAvatar } from "@/src/components/Avatar";
import {
  AvatarConfig,
  DEFAULT_AVATAR_CONFIG,
  STYLE_OPTIONS,
  SKIN_TONES,
  BACKGROUND_COLORS,
  HAIRSTYLE_OPTIONS,
  HAIR_COLORS,
  GLASSES_OPTIONS,
  HEADWEAR_OPTIONS,
  EXTRA_OPTIONS,
  OUTFIT_OPTIONS,
  OUTFIT_COLORS,
  EXPRESSION_OPTIONS,
} from "@/src/utils/avatarOptions";

export default function AvatarCustomizerScreen() {
  const tc = useTheme().colors;
  const router = useRouter();
  const dispatch = useDispatch<AppDispatch>();
  const { user } = useSelector((s: RootState) => s.user);

  const [config, setConfig] = useState<AvatarConfig>({
    ...DEFAULT_AVATAR_CONFIG,
    ...((user as any)?.avatarConfig || {}),
  });
  const [saving, setSaving] = useState(false);

  const set = <K extends keyof AvatarConfig>(key: K, value: AvatarConfig[K]) =>
    setConfig((prev) => ({ ...prev, [key]: value }));

  const save = async () => {
    setSaving(true);
    try {
      const res = await axiosInstance.patch("/users/avatar-config", config);
      dispatch(setUser({ ...(user as any), avatarConfig: res.data.avatarConfig }));
      router.back();
    } catch (err: any) {
      appAlert("Couldn't save", err?.response?.data?.message || "Please try again.");
    } finally {
      setSaving(false);
    }
  };

  const Swatch = ({
    color,
    active,
    onPress,
  }: {
    color: string;
    active: boolean;
    onPress: () => void;
  }) => (
    <TouchableOpacity
      onPress={onPress}
      className={`w-9 h-9 rounded-[18px] border-border ${active ? "border-3" : "border"}`}
      style={[{ backgroundColor: color }, active && { borderColor: tc.primary }]}
    />
  );

  const Chip = ({
    label,
    active,
    onPress,
  }: {
    label: string;
    active: boolean;
    onPress: () => void;
  }) => (
    <TouchableOpacity
      onPress={onPress}
      className="px-3.5 py-[9px] rounded-[14px] border"
      style={{ backgroundColor: active ? tc.primary : tc.surfaceAlt, borderColor: active ? tc.primary : tc.border }}
    >
      <AppText className="text-[13px]" style={{ color: active ? "#1A1A1A" : tc.text }}>{label}</AppText>
    </TouchableOpacity>
  );

  const Section = ({ title, children }: { title: string; children: React.ReactNode }) => (
    <View className="mb-5.5">
      <AppText type="bold" className="text-[12px] tracking-[1px] text-text-muted mb-2.5">
        {title}
      </AppText>
      <View className="flex-row flex-wrap gap-2">{children}</View>
    </View>
  );

  return (
    <SafeAreaView className="flex-1 bg-background">
      <View className="flex-row items-center justify-between px-3 py-2.5">
        <TouchableOpacity onPress={() => router.back()} className="p-2">
          <ChevronLeft size={24} color={tc.text} />
        </TouchableOpacity>
        <AppText type="bold" className="text-[17px]" style={{ color: tc.text }}>
          Customize Avatar
        </AppText>
        <View className="w-10" />
      </View>

      <View className="items-center py-4">
        <CharacterAvatar config={config} size={120} />
      </View>

      <ScrollView contentContainerClassName="p-5 pt-0">
        <Section title="STYLE">
          {STYLE_OPTIONS.map((o) => (
            <Chip key={o.value} label={o.label} active={config.style === o.value} onPress={() => set("style", o.value)} />
          ))}
        </Section>

        <Section title="SKIN TONE">
          {SKIN_TONES.map((color) => (
            <Swatch key={color} color={color} active={config.skinTone === color} onPress={() => set("skinTone", color)} />
          ))}
        </Section>

        <Section title="BACKGROUND">
          {BACKGROUND_COLORS.map((color) => (
            <Swatch
              key={color}
              color={color}
              active={config.backgroundColor === color}
              onPress={() => set("backgroundColor", color)}
            />
          ))}
        </Section>

        <Section title="HAIRSTYLE">
          {HAIRSTYLE_OPTIONS.map((o) => (
            <Chip key={o.value} label={o.label} active={config.hairstyle === o.value} onPress={() => set("hairstyle", o.value)} />
          ))}
        </Section>

        <Section title="HAIR COLOR">
          {HAIR_COLORS.map((color) => (
            <Swatch key={color} color={color} active={config.hairColor === color} onPress={() => set("hairColor", color)} />
          ))}
        </Section>

        <Section title="GLASSES">
          {GLASSES_OPTIONS.map((o) => (
            <Chip key={o.value} label={o.label} active={config.glasses === o.value} onPress={() => set("glasses", o.value)} />
          ))}
        </Section>

        <Section title="HEADWEAR">
          {HEADWEAR_OPTIONS.map((o) => (
            <Chip key={o.value} label={o.label} active={config.headwear === o.value} onPress={() => set("headwear", o.value)} />
          ))}
        </Section>

        <Section title="FUN EXTRAS">
          {EXTRA_OPTIONS.map((o) => (
            <Chip key={o.value} label={o.label} active={config.extra === o.value} onPress={() => set("extra", o.value)} />
          ))}
        </Section>

        <Section title="OUTFIT">
          {OUTFIT_OPTIONS.map((o) => (
            <Chip key={o.value} label={o.label} active={config.outfit === o.value} onPress={() => set("outfit", o.value)} />
          ))}
        </Section>

        <Section title="OUTFIT COLOR">
          {OUTFIT_COLORS.map((color) => (
            <Swatch
              key={color}
              color={color}
              active={config.outfitColor === color}
              onPress={() => set("outfitColor", color)}
            />
          ))}
        </Section>

        <Section title="EXPRESSION">
          {EXPRESSION_OPTIONS.map((o) => (
            <Chip key={o.value} label={o.label} active={config.expression === o.value} onPress={() => set("expression", o.value)} />
          ))}
        </Section>
      </ScrollView>

      <View className="px-5 pb-5">
        <TouchableOpacity className="bg-primary h-13 rounded-[14px] items-center justify-center" onPress={save} disabled={saving}>
          {saving ? (
            <ActivityIndicator color="#1A1A1A" />
          ) : (
            <AppText type="bold" className="text-[#1A1A1A] text-[15px]">
              Save Avatar
            </AppText>
          )}
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}
