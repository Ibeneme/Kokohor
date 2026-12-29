import React, { useRef, useState } from "react";
import {
  View,
  Image,
  FlatList,
  TouchableOpacity,
  Text,
  Dimensions,
  StyleSheet,
} from "react-native";
import { Modal } from "@/src/ui/AppModal";
import { X } from "lucide-react-native";

import { makeThemedStyles } from "@/src/theme/themed";
export interface ImageViewerModalProps {
  visible: boolean;
  images: { url: string }[];
  initialIndex?: number;
  onClose: () => void;
}

const { width: SCREEN_WIDTH } = Dimensions.get("window");

export function ImageViewerModal({
  visible,
  images,
  initialIndex = 0,
  onClose,
}: ImageViewerModalProps) {
  const styles = useStyles();

  const listRef = useRef<FlatList>(null);
  const [activeIndex, setActiveIndex] = useState(initialIndex);

  if (!visible || images.length === 0) return null;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View className="flex-1 bg-[rgba(0,0,0,0.95)] justify-center">
        <TouchableOpacity className="absolute top-13.5 right-5 z-10 w-10 h-10 rounded-[20px] bg-[rgba(255,255,255,0.15)] items-center justify-center" onPress={onClose} hitSlop={12}>
          <X size={26} color="#FFFFFF" />
        </TouchableOpacity>

        {images.length > 1 && (
          <View className="absolute top-15 self-center z-10 bg-[rgba(255,255,255,0.15)] px-3 py-1 rounded-[12px]">
            <Text className="text-white text-[13px] font-semibold">
              {activeIndex + 1} / {images.length}
            </Text>
          </View>
        )}

        <FlatList
          ref={listRef}
          data={images}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          initialScrollIndex={initialIndex}
          getItemLayout={(_, index) => ({
            length: SCREEN_WIDTH,
            offset: SCREEN_WIDTH * index,
            index,
          })}
          onMomentumScrollEnd={(e) => {
            const idx = Math.round(e.nativeEvent.contentOffset.x / SCREEN_WIDTH);
            setActiveIndex(idx);
          }}
          keyExtractor={(item, index) => item.url + index}
          renderItem={({ item }) => (
            <View className="items-center justify-center" style={styles.page}>
              <Image
                source={{ uri: item.url }}
                className="h-[80%]"
                style={styles.fullImage}
                resizeMode="contain"
              />
            </View>
          )}
        />
      </View>
    </Modal>
  );
}

const useStyles = makeThemedStyles((c) => {
  return {
  page: { width: SCREEN_WIDTH },
  fullImage: { width: SCREEN_WIDTH },
};
});
