module.exports = function (api) {
  api.cache(true);
  return {
    presets: ["babel-preset-expo"],
    plugins: [
      // Our own components that take className.
      ["react-native-headwind/babel", { components: { "@/src/ui/AppText": "*", "@/src/ui/TextInput": "*" } }],
    ],
  };
};
