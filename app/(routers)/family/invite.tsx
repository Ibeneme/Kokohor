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

import { useTheme } from "@/src/contexts/ThemeProvider";
import { appAlert } from "@/src/ui/Dialog";
const InviteMembersPage = () => {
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
    <SafeAreaView className="flex-1 bg-background">
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        className="flex-1"
      >
        <View className="flex-row items-center justify-between px-5 py-[15px] bg-background">
          <TouchableOpacity
            onPress={() => router.back()}
            className="w-10 h-10 rounded-[20px] bg-surface-alt justify-center items-center"
          >
            <ChevronLeft size={22} color={tc.text} />
          </TouchableOpacity>
          <View className="items-center">
            <AppText type="bold" className="text-[18px] text-text">
              Invite Member
            </AppText>
            <AppText className="text-[12px] text-text-muted mt-0.5">{familyName}</AppText>
          </View>
          <View className="w-10" />
        </View>

        <ScrollView contentContainerClassName="p-4">
          <View className="flex-row items-center bg-accent-soft p-3.5 rounded-[12px] mb-[15px]">
            <Info size={18} color={tc.accent} />
            <AppText className="flex-1 text-[13px] text-accent ml-2.5">
              Share the family code below with your relatives so they can join
              this group.
            </AppText>
          </View>

          {/* Display the Code for the Admin */}
          <View className="flex-row items-center bg-surface-alt p-3 rounded-[10px] mb-[25px] self-center border border-border">
            <Hash size={16} color={tc.textMuted} />
            <AppText className="text-[12px] text-text-muted ml-1.5">FAMILY CODE: </AppText>
            <AppText type="bold" className="text-[16px] text-text tracking-[1px]">
              {familyCode || familyId}
            </AppText>
          </View>

          <View className="mb-6">
            <AppText type="bold" className="text-[13px] font-bold text-text-muted mb-[15px] uppercase">
              Invite via Social Apps
            </AppText>

            <View className="flex-row gap-3">
              <TouchableOpacity
                className="flex-1 p-5 rounded-[16px] items-center justify-center gap-2.5"
                style={{ backgroundColor: tc.text }}
                onPress={handleShareInvite}
              >
                <Share2 size={24} color={tc.background} />
                <AppText className="text-white text-[12px] font-bold text-center" style={{ color: tc.background }}>
                  Share Code & Link
                </AppText>
              </TouchableOpacity>

              <TouchableOpacity
                className="flex-1 p-5 rounded-[16px] items-center justify-center gap-2.5"
                style={{ backgroundColor: tc.primary }}
                onPress={copyToClipboard}
              >
                <Copy size={24} color="#FFF" />
                <AppText className="text-white text-[12px] font-bold text-center">
                  Copy Instructions
                </AppText>
              </TouchableOpacity>
            </View>
          </View>

          <View className="flex-row items-center my-7.5">
            <View className="flex-1 h-px bg-surface-alt" />
            <AppText className="mx-[15px] text-[11px] font-bold text-placeholder">OR INVITE BY EMAIL</AppText>
            <View className="flex-1 h-px bg-surface-alt" />
          </View>

          <View className="flex-row items-center bg-card px-4 rounded-[12px] border border-border h-13.5">
            <Search size={18} color={tc.placeholder} />
            <TextInput
              placeholder="Enter email address..."
              className="flex-1 ml-3 text-[16px] text-text"
              value={searchQuery}
              onChangeText={setSearchQuery}
              autoCapitalize="none"
              keyboardType="email-address"
            />
          </View>

          {searchQuery.includes("@") && (
            <TouchableOpacity
              className="flex-row items-center bg-card p-5 rounded-[16px] border-2 border-primary border-dashed mt-[15px]"
              onPress={handleInvite}
              disabled={isSaving}
            >
              {isSaving ? (
                <ActivityIndicator color={tc.primary} />
              ) : (
                <>
                  <MailPlus size={28} color={tc.primary} />
                  <View className="flex-1 ml-4">
                    <AppText type="bold" className="text-[15px] text-text">
                      Invite "{searchQuery.trim()}"
                    </AppText>
                    <AppText className="text-[13px] text-text-muted mt-0.5">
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

export default InviteMembersPage;
