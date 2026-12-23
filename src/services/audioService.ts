import { Audio } from 'expo-av';
import * as Haptics from 'expo-haptics';
import * as Speech from 'expo-speech';

export type ChimeKey =
  | 'inhale'
  | 'exhale'
  | 'switch_side'
  | 'rest_start'
  | 'tick'
  | 'complete';

const CHIME_SOURCES: Record<ChimeKey, number> = {
  inhale: require('../../assets/audio/inhale.wav'),
  exhale: require('../../assets/audio/exhale.wav'),
  switch_side: require('../../assets/audio/switch_side.wav'),
  rest_start: require('../../assets/audio/rest_start.wav'),
  tick: require('../../assets/audio/tick.wav'),
  complete: require('../../assets/audio/complete.wav'),
};

let audioConfigured = false;
const activeSounds: Partial<Record<ChimeKey, Audio.Sound>> = {};

export async function initAudioMode(): Promise<void> {
  if (audioConfigured) return;
  try {
    await Audio.setAudioModeAsync({
      playsInSilentModeIOS: true,
      shouldDuckAndroid: true,
      staysActiveInBackground: false,
      playThroughEarpieceAndroid: false,
    });
    audioConfigured = true;
  } catch {
    // non-fatal on emulators/web
  }
}

export async function playChime(key: ChimeKey, enabled: boolean): Promise<void> {
  if (!enabled) return;
  try {
    await initAudioMode();
    let sound = activeSounds[key];
    if (!sound) {
      const created = await Audio.Sound.createAsync(CHIME_SOURCES[key], {
        shouldPlay: false,
        volume: 0.72,
      });
      sound = created.sound;
      activeSounds[key] = sound;
    }
    await sound.replayAsync();
  } catch {
    // Graceful fallback if audio device unavailable
  }
}

export function speakCue(text: string, enabled: boolean): void {
  if (!enabled || !text) return;
  try {
    Speech.stop();
    Speech.speak(text, {
      language: 'en-US',
      rate: 0.9,
      pitch: 0.98,
    });
  } catch {
    // ignore speech engine issues
  }
}

export function stopSpeech(): void {
  try {
    Speech.stop();
  } catch {
    // ignore
  }
}

export async function triggerHaptic(
  kind: 'light' | 'medium' | 'success' | 'warning',
  enabled: boolean
): Promise<void> {
  if (!enabled) return;
  try {
    if (kind === 'light') {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    } else if (kind === 'medium') {
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    } else if (kind === 'success') {
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } else {
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
    }
  } catch {
    // ignore on unsupported devices
  }
}

export async function unloadChimes(): Promise<void> {
  stopSpeech();
  for (const key of Object.keys(activeSounds) as ChimeKey[]) {
    try {
      await activeSounds[key]?.unloadAsync();
    } catch {
      // ignore
    }
    delete activeSounds[key];
  }
}
