import React, { useEffect, useState } from "react";
import {
  View,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  Share,
  Clipboard,
  KeyboardAvoidingView,
  Platform,
} from "react-native";
import { TextInput } from "@/src/ui/TextInput";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useDispatch, useSelector } from "react-redux";
import { familyInviteLink, getMyReferralCode } from "@/src/services/referral";
import {
  ChevronLeft,
  MailPlus,
  Info,
  Search,
  Share2,
  Copy,
  Hash,
} from "lucide-react-native";
import { AppText } from "@/src/ui/AppText";
import { AppDispatch, RootState } from "@/src/redux/store";
import {
  replaceFamilyMembers,
  getFamilyById,
} from "@/src/redux/slices/familySlice";

import { makeThemedStyles } from "@/src/theme/themed";
import { useTheme } from "@/src/contexts/ThemeProvider";
import { appAlert } from "@/src/ui/Dialog";
const InviteMembersPage = () => {
  const styles = useStyles();
  const tc = useTheme().colors;

  const router = useRouter();
  const dispatch = useDispatch<AppDispatch>();

  // Extract familyCode from params
  const { familyId, isOwner, familyName, familyCode } = useLocalSearchParams();
  const userIsOwner = isOwner === "true";

  const [searchQuery, setSearchQuery] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  // A tap-to-join link (opens the app on the family's join screen, or the
  // store page), carrying my referral code so the invite also counts as a
  // referral. The typed code stays as a fallback.
  const myId = useSelector((s: RootState) => s.user.user?._id);
  const [myRef, setMyRef] = useState<string | null>(null);
  useEffect(() => {
    getMyReferralCode(myId).then(setMyRef);
  }, [myId]);
  const joinCode = String(familyCode || familyId || "");
  const joinLink = joinCode ? familyInviteLink(joinCode, myRef) : "";

  const inviteMessage = `Hey! I'm inviting you to join our family group "${
    familyName || "Family"
  }" on Kokohor Circle.

Tap to join: ${joinLink}

Or download "Kokohor Circle" from the App Store or Play Store, sign up, choose "Join Family" and enter this code: ${joinCode}

See you there!`;

  const handleShareInvite = async () => {
    try {
      await Share.share({ message: inviteMessage });
    } catch (error: any) {
      appAlert("Error", error.message);
    }
  };

  const copyToClipboard = () => {
    Clipboard.setString(inviteMessage);
    appAlert("Copied!", "Invite instructions and code copied to clipboard.");
  };

  const handleInvite = () => {
    if (!familyId || !userIsOwner) return;
    const email = searchQuery.trim();
    if (!email.includes("@")) {
      appAlert("Invalid Email", "Please enter a valid email address.");
      return;
    }

    setIsSaving(true);
    dispatch(
      replaceFamilyMembers({ familyId: familyId as string, emails: [email] })
    )
      .unwrap()
      .then(() => {
        dispatch(getFamilyById(familyId as string));
        appAlert("Success", `Official email invite sent to ${email}`);
        router.back();
      })
      .catch((err) => appAlert("Invite Failed", err?.message || "Error"))
      .finally(() => setIsSaving(false));
  };

  return (
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        style={{ flex: 1 }}
      >
        <View style={styles.header}>
          <TouchableOpacity
            onPress={() => router.back()}
            style={styles.iconCircle}
          >
            <ChevronLeft size={22} color={tc.text} />
          </TouchableOpacity>
          <View style={styles.headerTitleContainer}>
            <AppText type="bold" style={styles.headerTitle}>
              Invite Member
            </AppText>
            <AppText style={styles.headerSubtitle}>{familyName}</AppText>
          </View>
          <View style={{ width: 40 }} />
        </View>

        <ScrollView contentContainerStyle={styles.scrollBody}>
          <View style={styles.guideContainer}>
            <Info size={18} color={tc.accent} />
            <AppText style={styles.guideText}>
              Share the family code below with your relatives so they can join
              this group.
            </AppText>
          </View>

          {/* Display the Code for the Admin */}
          <View style={styles.codeDisplayBox}>
            <Hash size={16} color={tc.textMuted} />
            <AppText style={styles.codeLabel}>FAMILY CODE: </AppText>
            <AppText type="bold" style={styles.codeValue}>
              {familyCode || familyId}
            </AppText>
          </View>

          <View style={styles.section}>
            <AppText type="bold" style={styles.sectionLabel}>
              Invite via Social Apps
            </AppText>

            <View style={styles.shareActionsRow}>
              <TouchableOpacity
                style={[styles.actionCard, { backgroundColor: tc.text }]}
                onPress={handleShareInvite}
              >
                <Share2 size={24} color={tc.background} />
                <AppText style={[styles.actionCardText, { color: tc.background }]}>
                  Share Code & Link
                </AppText>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.actionCard, { backgroundColor: tc.primary }]}
                onPress={copyToClipboard}
              >
                <Copy size={24} color="#FFF" />
                <AppText style={styles.actionCardText}>
                  Copy Instructions
                </AppText>
              </TouchableOpacity>
            </View>
          </View>

          <View style={styles.divider}>
            <View style={styles.line} />
            <AppText style={styles.dividerText}>OR INVITE BY EMAIL</AppText>
            <View style={styles.line} />
          </View>

          <View style={styles.searchBar}>
            <Search size={18} color={tc.placeholder} />
            <TextInput
              placeholder="Enter email address..."
              style={styles.input}
              value={searchQuery}
              onChangeText={setSearchQuery}
              autoCapitalize="none"
              keyboardType="email-address"
            />
          </View>

          {searchQuery.includes("@") && (
            <TouchableOpacity
              style={styles.inviteCard}
              onPress={handleInvite}
              disabled={isSaving}
            >
              {isSaving ? (
                <ActivityIndicator color={tc.primary} />
              ) : (
                <>
                  <MailPlus size={28} color={tc.primary} />
                  <View style={{ flex: 1, marginLeft: 16 }}>
                    <AppText type="bold" style={styles.inviteTitle}>
                      Invite "{searchQuery.trim()}"
                    </AppText>
                    <AppText style={styles.inviteSubtitle}>
                      Send via email
                    </AppText>
                  </View>
                </>
              )}
            </TouchableOpacity>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};

const useStyles = makeThemedStyles((c) => {
  return {
  container: { flex: 1, backgroundColor: c.background },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingVertical: 15,
    backgroundColor: c.background,
  },
  iconCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: c.surfaceAlt,
    justifyContent: "center",
    alignItems: "center",
  },
  headerTitleContainer: { alignItems: "center" },
  headerTitle: { fontSize: 18, color: c.text },
  headerSubtitle: { fontSize: 12, color: c.textMuted, marginTop: 2 },
  scrollBody: { padding: 16 },
  guideContainer: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: c.accentSoft,
    padding: 14,
    borderRadius: 12,
    marginBottom: 15,
  },
  guideText: { flex: 1, fontSize: 13, color: c.accent, marginLeft: 10 },
  codeDisplayBox: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: c.surfaceAlt,
    padding: 12,
    borderRadius: 10,
    marginBottom: 25,
    alignSelf: "center",
    borderWidth: 1,
    borderColor: c.border,
  },
  codeLabel: { fontSize: 12, color: c.textMuted, marginLeft: 6 },
  codeValue: { fontSize: 16, color: c.text, letterSpacing: 1 },
  section: { marginBottom: 24 },
  sectionLabel: {
    fontSize: 13,
    fontWeight: "700",
    color: c.textMuted,
    marginBottom: 15,
    textTransform: "uppercase",
  },
  shareActionsRow: { flexDirection: "row", gap: 12 },
  actionCard: {
    flex: 1,
    padding: 20,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
  },
  actionCardText: {
    color: "#FFF",
    fontSize: 12,
    fontWeight: "700",
    textAlign: "center",
  },
  divider: { flexDirection: "row", alignItems: "center", marginVertical: 30 },
  line: { flex: 1, height: 1, backgroundColor: c.surfaceAlt },
  dividerText: {
    marginHorizontal: 15,
    fontSize: 11,
    fontWeight: "bold",
    color: c.placeholder,
  },
  searchBar: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: c.card,
    paddingHorizontal: 16,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: c.border,
    height: 54,
  },
  input: { flex: 1, marginLeft: 12, fontSize: 16, color: c.text },
  inviteCard: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: c.card,
    padding: 20,
    borderRadius: 16,
    borderWidth: 2,
    borderColor: c.primary,
    borderStyle: "dashed",
    marginTop: 15,
  },
  inviteTitle: { fontSize: 15, color: c.text },
  inviteSubtitle: { fontSize: 13, color: c.textMuted, marginTop: 2 },
};
});

export default InviteMembersPage;
