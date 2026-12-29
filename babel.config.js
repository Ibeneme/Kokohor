module.exports = function (api) {
  api.cache(true);
  return {
    presets: ["babel-preset-expo"],
    plugins: [
      // Components outside React Native that take className.
      ["react-native-headwind/babel", {
        components: {
          "@/src/ui/AppText": "*",
          "@/src/ui/TextInput": "*",
          "@/src/components/feed/LinkifiedText": "*",
          "expo-blur": "*",
        },
      }],
    ],
  };
};
