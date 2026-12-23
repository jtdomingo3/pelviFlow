import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

const CHANNEL_ID = 'pelviflow-reminders';
const REMINDER_TAG = 'pelviflow-daily-reminder';

// Foreground display handler
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

export async function ensureNotificationPermissions(): Promise<boolean> {
  try {
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
        name: 'Daily Mobility Reminders',
        importance: Notifications.AndroidImportance.DEFAULT,
        vibrationPattern: [0, 180, 120, 180],
        lightColor: '#1B4332',
      });
    }

    const existing = await Notifications.getPermissionsAsync();
    if (existing.granted) return true;
    const requested = await Notifications.requestPermissionsAsync();
    return requested.granted;
  } catch {
    return false;
  }
}

/**
 * Schedules a discreet daily local reminder with zero sensitive words on the lock screen.
 */
export async function scheduleDailyReminder(
  enabled: boolean,
  hour: number,
  minute: number
): Promise<{ ok: boolean; message: string }> {
  try {
    // Cancel existing PelviFlow reminders first
    const scheduled = await Notifications.getAllScheduledNotificationsAsync();
    for (const item of scheduled) {
      if (item.identifier === REMINDER_TAG || item.content.data?.tag === REMINDER_TAG) {
        await Notifications.cancelScheduledNotificationAsync(item.identifier);
      }
    }

    if (!enabled) {
      return { ok: true, message: 'Daily reminder turned off.' };
    }

    const granted = await ensureNotificationPermissions();
    if (!granted) {
      return { ok: false, message: 'Notification permission was not granted.' };
    }

    await Notifications.scheduleNotificationAsync({
      identifier: REMINDER_TAG,
      content: {
        title: 'Daily Mobility Reset',
        body: 'Time for your calm 15-minute breathing & mobility session.',
        sound: true,
        data: { tag: REMINDER_TAG },
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DAILY,
        hour: Math.max(0, Math.min(23, hour)),
        minute: Math.max(0, Math.min(59, minute)),
        channelId: Platform.OS === 'android' ? CHANNEL_ID : undefined,
      },
    });

    const hh = String(hour).padStart(2, '0');
    const mm = String(minute).padStart(2, '0');
    return { ok: true, message: `Discreet reminder set daily at ${hh}:${mm}.` };
  } catch {
    return {
      ok: false,
      message: 'Local reminders could not be scheduled on this device.',
    };
  }
}
