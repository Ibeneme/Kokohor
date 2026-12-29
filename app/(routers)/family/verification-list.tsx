import React, { useEffect, useState, useMemo } from "react";
import {
  View,
  FlatList,
  TouchableOpacity,
  Image,
  StyleSheet,
  ActivityIndicator,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
} from "react-native";
import { Modal } from "@/src/ui/AppModal";
import { TextInput } from "@/src/ui/TextInput";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import { ArrowLeft, Check, X, Eye, User, Mail } from "lucide-react-native";
import { AppText } from "@/src/ui/AppText";
import { useDispatch, useSelector } from "react-redux";
import { AppDispatch, RootState } from "@/src/redux/store";
import {
  getAdminFamilyContributions,
  verifyContribution,
} from "@/src/redux/slices/donationSlice";

import { makeThemedStyles } from "@/src/theme/themed";
import { useTheme } from "@/src/contexts/ThemeProvider";
import { appAlert } from "@/src/ui/Dialog";
const VerificationListPage = () => {
  const styles = useStyles();
  const tc = useTheme().colors;

  const router = useRouter();
  const { familyId, campaignId, title, isOwner } = useLocalSearchParams<{
    familyId: string;
    campaignId: string;
    title: string;
    isOwner: string;
  }>();

  const isOwnerBool = isOwner === "true" || (isOwner as any) === true;

  const dispatch = useDispatch<AppDispatch>();
  const { familyContributions = [] } = useSelector(
    (state: RootState) => state.donations || {}
  );

  // Local state for loading and submitting instead of useSelector
  const [loading, setLoading] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [selectedContribution, setSelectedContribution] = useState<any>(null);
  const [modalVisible, setModalVisible] = useState(false);
  const [rejectionReason, setRejectionReason] = useState("");
  const [statusFilter, setStatusFilter] = useState<
    "ALL" | "PENDING" | "VERIFIED" | "REJECTED"
  >("PENDING");

  // Close modal automatically when submission starts
  useEffect(() => {
    if (isSubmitting) {
      setModalVisible(false);
    }
  }, [isSubmitting]);

  useEffect(() => {
    if (familyId) {
      setLoading(true);
      dispatch(getAdminFamilyContributions(familyId)).finally(() =>
        setLoading(false)
      );
    }
  }, [familyId, dispatch]);

  const filteredContributions = useMemo(() => {
    return familyContributions.filter((item: any) => {
      const matchCampaign =
        item.campaign?._id === campaignId || item.campaign === campaignId;
      const matchStatus =
        statusFilter === "ALL"
          ? true
          : item.verificationStatus === statusFilter;
      return matchCampaign && matchStatus;
    });
  }, [familyContributions, campaignId, statusFilter]);

  const handleAction = async (status: "VERIFIED" | "REJECTED") => {
    if (!selectedContribution?._id) return;

    if (status === "REJECTED" && !rejectionReason.trim()) {
      appAlert(
        "Reason Required",
        "Please provide a reason for rejecting this payment."
      );
      return;
    }

    setIsSubmitting(true);

    try {
      await dispatch(
        verifyContribution({
          contributionId: selectedContribution._id,
          status,
          rejectionReason: rejectionReason.trim(),
        })
      ).unwrap();

      setModalVisible(false);
      setRejectionReason("");
      setSelectedContribution(null);

      if (familyId) {
        await dispatch(getAdminFamilyContributions(familyId)).unwrap();
      }

      appAlert(
        "Success",
        `Payment ${
          status === "VERIFIED" ? "Approved" : "Rejected"
        } successfully.`
      );
    } catch (err: any) {
      appAlert(
        "Error",
        typeof err === "string" ? err : err?.message || "Something went wrong"
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const renderItem = ({ item }: { item: any }) => {
    const isPending = item.verificationStatus === "PENDING";

    return (
      <View className="flex-row bg-card p-4 rounded-[16px] mb-3 items-center border border-border">
        <View className="flex-1">
          <AppText type="bold" className="text-[16px] text-text">
            {item.contributor?.firstName} {item.contributor?.lastName}
          </AppText>
          <AppText className="text-text-muted text-[14px] mt-0.5">
            ₦{item.amountSent?.toLocaleString()}
          </AppText>
          <View className="flex-row mt-2">
            <View
              className="px-2.5 py-1 rounded-[8px]"
              style={{
                  backgroundColor: isPending
                    ? tc.primarySoft
                    : item.verificationStatus === "VERIFIED"
                    ? tc.successSoft
                    : tc.dangerSoft,
                }}
            >
              <AppText
                className="text-[10px] font-bold uppercase"
                style={{
                    color: isPending
                      ? tc.warning
                      : item.verificationStatus === "VERIFIED"
                      ? tc.success
                      : tc.danger,
                  }}
              >
                {item.verificationStatus}
              </AppText>
            </View>
          </View>
        </View>

        <TouchableOpacity
          className={`flex-row items-center px-3.5 py-2.5 rounded-[12px] ${!isPending ? "bg-[#111827]" : "bg-primary"}`}
          onPress={() => {
            setSelectedContribution(item);
            setModalVisible(true);
          }}
        >
          <Eye size={18} color={!isPending ? "#FFF" : tc.text} />
          <AppText
            className="font-bold ml-[5px]"
            style={{ color: !isPending ? "#FFF" : tc.text }}
          >
            {isOwnerBool ? (isPending ? "Review" : "View") : "View"}
          </AppText>
        </TouchableOpacity>
      </View>
    );
  };

  return (
    <View className="flex-1" style={{ backgroundColor: tc.card }}>
      {/* Full-Screen Activity Indicator Overlay */}
      {(loading || isSubmitting) && (
        <View style={styles.loadingOverlay}>
          <View className="bg-card p-7 rounded-[20px] items-center">
            <ActivityIndicator size="large" color={tc.primary} />
            <AppText type="bold" className="mt-3" style={{ color: tc.text }}>
              Loading...
            </AppText>
          </View>
        </View>
      )}

      <SafeAreaView className="flex-1" style={{ backgroundColor: tc.card }}>
        <View className="flex-row items-center p-4 bg-background border-b border-b-border">
          <TouchableOpacity onPress={() => router.back()}>
            <ArrowLeft size={24} color={tc.text} />
          </TouchableOpacity>
          <View className="flex-1 ml-[15px]">
            <AppText type="bold" className="text-[18px]" style={{ color: tc.text }}>
              Verification List
            </AppText>
            <AppText className="text-[12px]" style={{ color: tc.textMuted }}>
              {title}
            </AppText>
          </View>
        </View>

        {/* STATUS FILTER TOGGLE */}
        <View className="bg-card py-2.5">
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerClassName="px-4 gap-2.5"
          >
            {(["ALL", "PENDING", "VERIFIED", "REJECTED"] as const).map((s) => (
              <TouchableOpacity
                key={s}
                onPress={() => setStatusFilter(s)}
                className={`px-4 py-2 rounded-[20px] border ${statusFilter === s ? "bg-primary border-primary" : "bg-surface-alt border-border"}`}
              >
                <AppText
                  className={`text-[12px] font-bold ${statusFilter === s ? "text-text" : "text-text-muted"}`}
                >
                  {s}
                </AppText>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>

        <FlatList
          data={filteredContributions}
          keyExtractor={(item) => item._id}
          renderItem={renderItem}
          contentContainerClassName="p-5"
          ListEmptyComponent={
            <AppText className="text-center mt-12.5 text-placeholder">
              No contributions matching this filter.
            </AppText>
          }
        />

        {/* VERIFICATION MODAL */}
        <Modal visible={modalVisible} animationType="slide">
          <SafeAreaView className="flex-1" style={{ backgroundColor: tc.card }}>
            <KeyboardAvoidingView
              behavior={Platform.OS === "ios" ? "padding" : "height"}
              className="flex-1"
            >
              <TouchableOpacity
                className="absolute top-5 right-5 z-10 bg-surface-alt p-2 rounded-[20px]"
                onPress={() => setModalVisible(false)}
              >
                <X size={24} color={tc.text} />
              </TouchableOpacity>
              <ScrollView contentContainerClassName="pb-12.5">
                {selectedContribution?.paymentProof?.url ? (
                  <Image
                    source={{ uri: selectedContribution.paymentProof.url }}
                    className="w-full h-87.5 mt-10"
                    resizeMode="contain"
                  />
                ) : (
                  <View className="w-full h-87.5 mt-10 justify-center items-center bg-card">
                    <AppText style={{ color: tc.placeholder }}>
                      No Image Proof Provided
                    </AppText>
                  </View>
                )}

                <View className="p-6 bg-card rounded-tl-[24px] rounded-tr-[24px]">
                  <AppText type="bold" className="text-[28px] text-text mb-3">
                    ₦{selectedContribution?.amountSent?.toLocaleString()}
                  </AppText>
                  <View className="flex-row items-center gap-2.5 mb-2">
                    <User size={16} color={tc.textMuted} />
                    <AppText className="text-text-secondary text-[14px]">
                      From: {selectedContribution?.contributor?.firstName}{" "}
                      {selectedContribution?.contributor?.lastName}
                    </AppText>
                  </View>
                  <View className="flex-row items-center gap-2.5 mb-2">
                    <Mail size={16} color={tc.textMuted} />
                    <AppText className="text-text-secondary text-[14px]">
                      {selectedContribution?.contributor?.email}
                    </AppText>
                  </View>

                  {selectedContribution?.verificationStatus === "PENDING" &&
                  isOwnerBool ? (
                    <View className="mb-75">
                      <TextInput
                        className="bg-card text-text p-3.5 rounded-[12px] mt-4 border border-border"
                        placeholder="Rejection reason (Required if rejecting)..."
                        placeholderTextColor={tc.placeholder}
                        value={rejectionReason}
                        onChangeText={setRejectionReason}
                        editable={!isSubmitting}
                      />
                      <View className="flex-row gap-3 mt-5">
                        {/* REJECT */}
                        <TouchableOpacity
                          className={`flex-1 flex-row items-center justify-center p-4 rounded-[12px] gap-2 ${isSubmitting ? "opacity-70" : ""}`}
                          style={{ backgroundColor: tc.danger }}
                          onPress={() => handleAction("REJECTED")}
                          disabled={isSubmitting}
                        >
                          <X size={20} color="#FFF" />
                          <AppText
                            className="text-white font-bold"
                          >
                            Reject
                          </AppText>
                        </TouchableOpacity>

                        {/* APPROVE */}
                        <TouchableOpacity
                          className={`flex-1 flex-row items-center justify-center p-4 rounded-[12px] gap-2 ${isSubmitting ? "opacity-70" : ""}`}
                          style={{ backgroundColor: tc.success }}
                          onPress={() => handleAction("VERIFIED")}
                          disabled={isSubmitting}
                        >
                          <Check size={20} color="#FFF" />
                          <AppText
                            className="text-white font-bold"
                          >
                            Approve
                          </AppText>
                        </TouchableOpacity>
                      </View>
                    </View>
                  ) : (
                    <View className="mt-5 p-3.5 bg-card rounded-[12px] flex-row items-center justify-center gap-2 border border-border">
                      <Check
                        size={20}
                        color={
                          selectedContribution?.verificationStatus ===
                          "VERIFIED"
                            ? tc.success
                            : tc.danger
                        }
                      />
                      <AppText
                        className="text-[16px] font-bold"
                        style={{
                            color:
                              selectedContribution?.verificationStatus ===
                              "VERIFIED"
                                ? tc.success
                                : tc.danger,
                          }}
                      >
                        Status: {selectedContribution?.verificationStatus}
                      </AppText>
                    </View>
                  )}
                </View>
              </ScrollView>
            </KeyboardAvoidingView>
          </SafeAreaView>
        </Modal>
      </SafeAreaView>
    </View>
  );
};

const useStyles = makeThemedStyles((c) => {
  return {
  loadingOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(0,0,0,0.6)",
    zIndex: 99999,
    justifyContent: "center",
    alignItems: "center",
  },
};
});

export default VerificationListPage;
