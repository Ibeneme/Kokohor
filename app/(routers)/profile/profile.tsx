import React, { useEffect, useState } from "react";
import {
  View,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  Image,
  Dimensions,
} from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { useDispatch, useSelector } from "react-redux";
import {
  ChevronLeft,
  Mail,
  Shield,
  Calendar,
  Phone,
  Info,
  CheckCircle2,
  Cake,
  MessageSquare,
  Share2,
  Video,
} from "lucide-react-native";
import { requestAwareCall } from "@/src/utils/directCall";

import { AppText } from "@/src/ui/AppText";
import { AppDispatch, RootState } from "@/src/redux/store";
import { fetchUserById } from "@/src/redux/slices/userSlice";

import { makeThemedPalette } from "@/src/theme/themed";
import { ThemeColors } from "@/src/theme/tokens";
import { useTheme } from "@/src/contexts/ThemeProvider";
const { width } = Dimensions.get("window");

const buildPalette = (c: ThemeColors) => ({
  PRIMARY_GOLD: c.primary,
  PRIMARY_GOLD_DARK: c.primary,
  SLATE_BG: c.background,
});
const usePalette = makeThemedPalette(buildPalette);

const UserProfilePage = () => {
  const { PRIMARY_GOLD } = usePalette();
  const tc = useTheme().colors;

  const { id } = useLocalSearchParams();
  const router = useRouter();
  const dispatch = useDispatch<AppDispatch>();

  const [profileData, setProfileData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  const { user: currentUser } = useSelector(
    (state: RootState) => state.auth || state.user
  );

  useEffect(() => {
    if (id) {
      loadUserProfile();
    }
  }, [id]);

  const loadUserProfile = async () => {
    try {
      setLoading(true);
      const result = await dispatch(fetchUserById(id as string)).unwrap();
      setProfileData(result);
    } catch (error) {
      console.error("Failed to fetch user:", error);
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return (
      <View className="flex-1 justify-center items-center bg-card">
        <ActivityIndicator size="large" color={PRIMARY_GOLD} />
      </View>
    );
  }

  if (!profileData) {
    return (
      <View className="flex-1 justify-center items-center bg-card">
        <AppText>User not found</AppText>
      </View>
    );
  }

  const initials = `${profileData.firstName?.charAt(0) || ""}${
    profileData.lastName?.charAt(0) || ""
  }`.toUpperCase();

  const handleSendMessage = () => {
    if (!currentUser) return;
    const chatUuid = [currentUser._id, profileData._id].sort().join("_");
    router.push({
      pathname: "/(routers)/messages/chat",
      params: {
        uuid: chatUuid,
        senderId: currentUser._id,
        senderName: `${currentUser.firstName} ${currentUser.lastName}`,
        receiverId: profileData._id,
        receiverName: `${profileData.firstName} ${profileData.lastName}`,
        receiverProfilePicture: profileData.profilePicture || "",
      },
    });
  };

  const handleCall = (type: "audio" | "video") => {
    if (!currentUser) return;
    requestAwareCall(
      router,
      {
        // Same room id as the 1-1 chat with this person.
        roomId: [currentUser._id, profileData._id].sort().join("_"),
        callerId: currentUser._id,
        receiverId: profileData._id,
        receiverName: `${profileData.firstName || ""} ${profileData.lastName || ""}`.trim(),
        receiverProfilePicture: profileData.profilePicture || "",
      },
      type
    );
  };

  return (
    <View className="flex-1 bg-background">
      <SafeAreaView className="flex-1">
        {/* Transparent Minimal Header */}
        <View className="flex-row items-center justify-between px-4 h-15">
          <TouchableOpacity
            onPress={() => router.back()}
            className="w-10.5 h-10.5 rounded-[14px] bg-card justify-center items-center border border-border"
          >
            <ChevronLeft size={24} color={tc.text} />
          </TouchableOpacity>
          <AppText type="bold" className="text-[14px] text-text-muted uppercase tracking-[1.5px]">
            Profile Details
          </AppText>
          {/* <TouchableOpacity style={styles.headerBtn}>
            <Share2 size={20} color={tc.text} />
          </TouchableOpacity> */}
        </View>

        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerClassName="pb-10"
        >
          {/* Hero Section - Clean Style */}
          <View className="items-center pt-5 px-5">
            <View className="mb-5">
              <View className="w-27.5 h-27.5 rounded-[40px] bg-card p-[3px]">
                {profileData.profilePicture ? (
                  <Image
                    source={{ uri: profileData.profilePicture }}
                    className="w-full h-full rounded-[37px]"
                  />
                ) : (
                  <View className="w-full h-full rounded-[37px] bg-background justify-center items-center">
                    <AppText className="text-[40px] text-primary font-bold">{initials}</AppText>
                  </View>
                )}
              </View>
              {profileData.isVerified && (
                <View className="absolute -bottom-[5px] -right-[5px] bg-card rounded-[20px] p-0.5">
                  <CheckCircle2 size={18} color="#FFF" fill={tc.success} />
                </View>
              )}
            </View>

            <View className="items-center mb-[5px]">
              <AppText type="bold" className="text-[26px] text-text tracking-[-0.8px]">
                {profileData.firstName} {profileData.lastName}
              </AppText>
              <View className="flex-row items-center bg-success-soft px-2.5 py-1 rounded-[12px] mt-1">
                <View className="w-1.5 h-1.5 rounded-[3px] bg-success mr-1.5" />
                <AppText className="text-[11px] text-success font-bold">Available</AppText>
              </View>
            </View>

            <View className="mt-2.5 px-3.5 py-1.5 bg-card rounded-[10px] border border-border">
              <AppText className="text-[13px] text-text-muted font-semibold">
                {profileData.role || "Family Member"}
              </AppText>
            </View>

            {profileData.bio && (
              <AppText className="text-[15px] text-text-secondary text-center mt-[15px] px-[25px] leading-[22px]">{profileData.bio}</AppText>
            )}

            {/* Actions Bar */}
            {currentUser?._id !== profileData._id && (
              <View className="flex-row mt-7.5 gap-3 w-full px-2.5">
                <TouchableOpacity
                  className="flex-1 flex-row items-center justify-center bg-text py-4 rounded-[18px] gap-2.5"
                  onPress={handleSendMessage}
                >
                  <MessageSquare size={18} color={tc.background} />
                  <AppText type="bold" className="text-background text-[15px]">
                    Message
                  </AppText>
                </TouchableOpacity>
                <TouchableOpacity
                  className="w-13.5 items-center justify-center bg-card rounded-[18px] border border-border"
                  onPress={() => handleCall("audio")}
                  accessibilityLabel="Voice call"
                >
                  <Phone size={20} color={tc.text} />
                </TouchableOpacity>
                <TouchableOpacity
                  className="w-13.5 items-center justify-center bg-card rounded-[18px] border border-border"
                  onPress={() => handleCall("video")}
                  accessibilityLabel="Video call"
                >
                  <Video size={20} color={tc.text} />
                </TouchableOpacity>
              </View>
            )}
          </View>

          {/* Info Section - Modern Glass Card */}
          <View className="bg-card mx-5 rounded-[28px] p-5 mt-[35px] border border-border">
            <DetailItem
              icon={<Mail size={20} color={PRIMARY_GOLD} />}
              label="Email Address"
              value={profileData.email}
            />
            {profileData.phone ? (
              <DetailItem
                icon={<Phone size={20} color={PRIMARY_GOLD} />}
                label="Phone Number"
                value={profileData.phone}
              />
            ) : null}
            {profileData.dateOfBirth ? (
              <DetailItem
                icon={<Cake size={20} color={PRIMARY_GOLD} />}
                label="Birthday"
                value={profileData.dateOfBirth}
              />
            ) : null}
            <DetailItem
              icon={<Shield size={20} color={PRIMARY_GOLD} />}
              label="Verification Status"
              value={
                profileData.isVerified
                  ? "Verified Member"
                  : "Awaiting Verification"
              }
              isVerified={profileData.isVerified}
            />
            {profileData.createdAt ? (
              <DetailItem
                icon={<Calendar size={20} color={PRIMARY_GOLD} />}
                label="Joined On"
                value={new Date(profileData.createdAt).toLocaleDateString(
                  "en-US",
                  { month: "long", year: "numeric", day: "numeric" }
                )}
                isLast
              />
            ) : null}
          </View>

          {/* System Footer */}
          <View className="items-center mt-7.5 mb-5">
            <View className="flex-row items-center bg-card py-1.5 px-3 rounded-[8px] gap-1.5">
              <Info size={12} color={tc.placeholder} />
              <AppText className="text-[11px] text-placeholder font-semibold">ID: {profileData._id}</AppText>
            </View>
          </View>
        </ScrollView>
      </SafeAreaView>
    </View>
  );
};

const DetailItem = ({ icon, label, value, isVerified, isLast }: any) => {
  const tc = useTheme().colors;
  return (
  <View className={`flex-row items-center py-4.5 border-b-card ${isLast ? "border-b-0" : "border-b"}`}>
    <View className="w-11 h-11 rounded-[12px] bg-primary-soft justify-center items-center mr-4">{icon}</View>
    <View className="flex-1">
      <AppText className="text-[11px] text-placeholder uppercase font-bold tracking-[0.5px]">{label}</AppText>
      <AppText
        type="medium"
        className="text-[15px] text-text mt-0.5 font-medium"
        style={[isVerified && { color: tc.success }]}
      >
        {value}
      </AppText>
    </View>
  </View>
);
};

export default UserProfilePage;
