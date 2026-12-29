import React, { useState, useEffect } from "react";
import {
  View,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  Switch,
  TextInput,
  ActivityIndicator,
  Image,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useDispatch, useSelector } from "react-redux";
import {
  ArrowLeft,
  ShieldCheck,
  UserCog,
  Info,
  CheckCircle2,
} from "lucide-react-native";
import { AppText } from "@/src/ui/AppText";
import { AppDispatch, RootState } from "@/src/redux/store";
import { updateMemberRights } from "@/src/redux/slices/familySlice";

import { KeyboardAvoider } from "@/src/ui/KeyboardAvoider";
import { appAlert } from "@/src/ui/Dialog";
const PERMISSION_CONFIG = [
  { key: "canPostNews", label: "Can post family news" },
  { key: "canPostSuggestions", label: "Can post suggestions" },
  { key: "canParticipatePolls", label: "Can participate in polls" },
  { key: "canMakeDonations", label: "Can make donations" },
  { key: "canComment", label: "Can comment and interact" },
  { key: "canManageMembers", label: "Can manage members" },
  { key: "canCreatePolls", label: "Can create polls" },
  { key: "canDeleteAnyContent", label: "Can delete any content" },
];

const ROLES = [
  { label: "Member", value: "member" },
  { label: "Moderator", value: "moderator" },
  { label: "Admin", value: "admin" },
];

const MemberRestrictionsPage = () => {
  const router = useRouter();
  const dispatch = useDispatch<AppDispatch>();
  const { familyId, memberData } = useLocalSearchParams<{
    familyId: string;
    memberData: string;
  }>();

  // Parse the member object passed from the previous screen
  const member = JSON.parse(memberData || "{}");

  const [rights, setRights] = useState<Record<string, boolean>>(
    member.rights || {}
  );
  const [role, setRole] = useState(member.role || "member");
  const [reason, setReason] = useState(member.restrictionReason || "");
  const [isSaving, setIsSaving] = useState(false);

  const toggleRight = (key: string) => {
    setRights((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleApplyRestrictions = async () => {
    setIsSaving(true);
    try {
      await dispatch(
        updateMemberRights({
          familyId: familyId!,
          userId: member.user._id,
          rightsUpdates: {
            rightsUpdates: rights,
            restrictionReason: reason,
            role: role, // Added role update capability
          },
        })
      ).unwrap();

      appAlert("Success", "Member permissions updated successfully");
      router.back();
    } catch (err: any) {
      appAlert("Error", err || "Failed to update permissions");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <SafeAreaView className="flex-1 bg-[#F9FAFB]">
      {/* HEADER */}
      <View className="flex-row items-center justify-between p-4 bg-white border-b border-b-[#F3F4F6]">
        <TouchableOpacity
          onPress={() => router.back()}
          className="p-1"
        >
          <ArrowLeft size={24} color="#111827" />
        </TouchableOpacity>
        <AppText type="bold" className="text-[18px] text-[#111827]">
          Manage Permissions
        </AppText>
        <TouchableOpacity onPress={handleApplyRestrictions} disabled={isSaving}>
          {isSaving ? (
            <ActivityIndicator size="small" color="#F59E0B" />
          ) : (
            <CheckCircle2 size={24} color="#10B981" />
          )}
        </TouchableOpacity>
      </View>

      <KeyboardAvoider>
      <ScrollView keyboardShouldPersistTaps="handled"
        contentContainerClassName="p-5"
        showsVerticalScrollIndicator={false}
      >
        {/* MEMBER PROFILE CARD */}
        <View className="flex-row bg-white p-5 rounded-[20px] items-center mb-[25px] border border-[#F3F4F6]">
          <Image
            source={{
              uri:
                member.user.profilePicture || "https://via.placeholder.com/100",
            }}
            className="w-17.5 h-17.5 rounded-[35px] bg-[#F3F4F6]"
          />
          <View className="ml-4 flex-1">
            <AppText type="bold" className="text-[18px] text-[#111827]">
              {member.user.firstName} {member.user.lastName}
            </AppText>
            <AppText className="text-[14px] text-[#6B7280] mt-0.5">{member.user.email}</AppText>
            <View className="bg-[#FEF3C7] self-start px-2.5 py-1 rounded-[8px] mt-2">
              <AppText className="text-[10px] font-black text-[#B45309]">{role.toUpperCase()}</AppText>
            </View>
          </View>
        </View>

        {/* ROLE SELECTION */}
        <AppText type="bold" className="text-[16px] text-[#374151] mb-[15px]">
          Assign Role
        </AppText>
        <View className="flex-row gap-2.5 mb-[25px]">
          {ROLES.map((r) => (
            <TouchableOpacity
              key={r.value}
              className={`flex-1 flex-row items-center justify-center gap-2 py-3 rounded-[12px] border ${role === r.value ? "bg-[#111827] border-[#111827]" : "bg-white border-[#E5E7EB]"}`}
              onPress={() => setRole(r.value)}
            >
              <UserCog
                size={18}
                color={role === r.value ? "#FFF" : "#6B7280"}
              />
              <AppText
                className={`text-[13px] font-semibold ${role === r.value ? "text-white" : "text-[#4B5563]"}`}
              >
                {r.label}
              </AppText>
            </TouchableOpacity>
          ))}
        </View>

        {/* PERMISSIONS LIST */}
        <View className="flex-row items-center gap-2 mt-2.5">
          <AppText type="bold" className="text-[16px] text-[#374151] mb-[15px]">
            Granular Rights
          </AppText>
          <ShieldCheck size={18} color="#6B7280" />
        </View>

        <View className="bg-white rounded-[20px] px-4 mb-[25px] border border-[#F3F4F6]">
          {PERMISSION_CONFIG.map((item) => (
            <View key={item.key} className="flex-row justify-between items-center py-4 border-b border-b-[#F9FAFB]">
              <AppText className="text-[15px] text-[#4B5563]">{item.label}</AppText>
              <Switch
                value={!!rights[item.key]}
                onValueChange={() => toggleRight(item.key)}
                trackColor={{ false: "#E5E7EB", true: "#10B981" }}
                thumbColor="#FFFFFF"
              />
            </View>
          ))}
        </View>

        {/* RESTRICTION REASON */}
        <View className="mb-7.5">
          <View className="flex-row items-center gap-2">
            <AppText type="bold" className="text-[16px] text-[#374151] mb-[15px]">
              Restriction Note
            </AppText>
            <AppText className="text-[12px] text-[#9CA3AF] mb-[15px]">(optional)</AppText>
          </View>
          <TextInput
            className="bg-white rounded-[15px] p-[15px] border border-[#E5E7EB] text-[15px]"
            style={styles.reasonInput}
            placeholder="Why are you restricting/promoting this member?"
            value={reason}
            onChangeText={setReason}
            multiline
            numberOfLines={3}
          />
        </View>

        <TouchableOpacity
          className={`bg-[#111827] p-4.5 rounded-[16px] items-center mb-12.5 ${isSaving ? "opacity-70" : ""}`}
          onPress={handleApplyRestrictions}
          disabled={isSaving}
        >
          <AppText type="bold" className="text-white text-[16px]">
            {isSaving ? "Updating..." : "Apply Changes"}
          </AppText>
        </TouchableOpacity>
      </ScrollView>
      </KeyboardAvoider>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  reasonInput: { textAlignVertical: "top" },
});

export default MemberRestrictionsPage;
