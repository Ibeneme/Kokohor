// The browser uses src/ui/ThemedDateTimePicker.web.tsx instead of the native
// picker; screens still import DateTimePickerAndroid, which only runs on Android.
export const DateTimePickerAndroid = {};
export default () => null;
