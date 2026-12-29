import { Link } from "expo-router";
import { View } from "react-native";
import { Text } from "react-native";

export default function ModalScreen() {
  return (
    <View className="flex-1 items-center justify-center p-5">
      <Text>This is a modal</Text>
      <Link href="/" dismissTo style={{ marginTop: 15, paddingVertical: 15 }}>
        <Text>Go to home screen</Text>
      </Link>
    </View>
  );
}

