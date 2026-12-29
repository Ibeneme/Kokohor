// Browser stand-in for @notifee/react-native. Calls ring in the open page.
const none = async () => {};

export const EventType = { PRESS: 1, ACTION_PRESS: 2 };
export const AndroidImportance = {};
export const AndroidCategory = {};
export const AndroidVisibility = {};
export const AndroidForegroundServiceType = {};

export default {
  createChannel: none,
  deleteChannel: none,
  displayNotification: none,
  cancelNotification: none,
  stopForegroundService: none,
  getInitialNotification: async () => null,
  registerForegroundService() {},
  onBackgroundEvent() {},
  onForegroundEvent: () => () => {},
};
