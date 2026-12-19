import Constants from 'expo-constants';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { post } from './api';

Notifications.setNotificationHandler({ handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }) });

/** Asks permission once and gives the server this phone's push address. Never blocks the app if it fails. */
export async function registerPush() {
  try {
    if (Platform.OS === 'web') return;
    const cur = await Notifications.getPermissionsAsync();
    const ok = cur.granted || (await Notifications.requestPermissionsAsync()).granted;
    if (!ok) return;
    const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
    const t = await Notifications.getExpoPushTokenAsync(projectId ? { projectId } : undefined);
    await post('/me/device-token', { token: t.data, platform: Platform.OS === 'ios' ? 'ios' : 'android' });
  } catch { /* push is optional */ }
}
