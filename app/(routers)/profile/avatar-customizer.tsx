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
import { makeThemedStyles } from "@/src/theme/themed";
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
  const styles = useStyles();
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
      style={[
        styles.swatch,
        { backgroundColor: color },
        active && { borderColor: tc.primary, borderWidth: 3 },
      ]}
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
      style={[
        styles.chip,
        { backgroundColor: active ? tc.primary : tc.surfaceAlt, borderColor: active ? tc.primary : tc.border },
      ]}
    >
      <AppText style={{ color: active ? "#1A1A1A" : tc.text, fontSize: 13 }}>{label}</AppText>
    </TouchableOpacity>
  );

  const Section = ({ title, children }: { title: string; children: React.ReactNode }) => (
    <View style={{ marginBottom: 22 }}>
      <AppText type="bold" style={styles.sectionTitle}>
        {title}
      </AppText>
      <View style={styles.rowWrap}>{children}</View>
    </View>
  );

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.headerRow}>
        <TouchableOpacity onPress={() => router.back()} style={{ padding: 8 }}>
          <ChevronLeft size={24} color={tc.text} />
        </TouchableOpacity>
        <AppText type="bold" style={{ fontSize: 17, color: tc.text }}>
          Customize Avatar
        </AppText>
        <View style={{ width: 40 }} />
      </View>

      <View style={styles.previewWrap}>
        <CharacterAvatar config={config} size={120} />
      </View>

      <ScrollView contentContainerStyle={{ padding: 20, paddingTop: 0 }}>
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

      <View style={{ paddingHorizontal: 20, paddingBottom: 20 }}>
        <TouchableOpacity style={styles.saveBtn} onPress={save} disabled={saving}>
          {saving ? (
            <ActivityIndicator color="#1A1A1A" />
          ) : (
            <AppText type="bold" style={styles.saveBtnText}>
              Save Avatar
            </AppText>
          )}
        </TouchableOpacity>
      </View>
    </SafeAreaView>
  );
}

const useStyles = makeThemedStyles((c) => ({
  container: { flex: 1, backgroundColor: c.background },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  previewWrap: { alignItems: "center", paddingVertical: 16 },
  sectionTitle: { fontSize: 12, letterSpacing: 1, color: c.textMuted, marginBottom: 10 },
  rowWrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 14,
    borderWidth: 1,
  },
  swatch: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: c.border,
  },
  saveBtn: {
    backgroundColor: c.primary,
    height: 52,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  saveBtnText: { color: "#1A1A1A", fontSize: 15 },
}));
