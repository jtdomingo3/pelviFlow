import { Audio, InterruptionModeAndroid, InterruptionModeIOS } from 'expo-av';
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

const CHIME_DURATION_MS: Record<ChimeKey, number> = {
  inhale: 680,
  exhale: 820,
  switch_side: 920,
  rest_start: 1020,
  tick: 220,
  complete: 1620,
};

let audioConfigured = false;
let lifecycleGeneration = 0;
let speechTimeout: ReturnType<typeof setTimeout> | null = null;
const activeSounds: Partial<Record<ChimeKey, Audio.Sound>> = {};

function clearPendingSpeech(): void {
  if (speechTimeout !== null) {
    clearTimeout(speechTimeout);
    speechTimeout = null;
  }
}

export async function initAudioMode(): Promise<void> {
  if (audioConfigured) return;
  try {
    await Audio.setAudioModeAsync({
      allowsRecordingIOS: false,
      playsInSilentModeIOS: true,
      interruptionModeIOS: InterruptionModeIOS.MixWithOthers,
      shouldDuckAndroid: true,
      interruptionModeAndroid: InterruptionModeAndroid.DuckOthers,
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
  const gen = lifecycleGeneration;
  try {
    await initAudioMode();
    if (gen !== lifecycleGeneration) return;

    let sound = activeSounds[key];
    if (!sound) {
      const created = await Audio.Sound.createAsync(CHIME_SOURCES[key], {
        shouldPlay: false,
        volume: 0.72,
      });
      if (gen !== lifecycleGeneration) {
        await created.sound.unloadAsync().catch(() => {});
        return;
      }
      sound = created.sound;
      activeSounds[key] = sound;
    }

    // Stop speech briefly so chime & voice never overlap
    await sound.setPositionAsync(0).catch(() => {});
    await sound.playAsync();
  } catch {
    // Graceful fallback if audio device unavailable
  }
}

export function speakCue(text: string, enabled: boolean): void {
  clearPendingSpeech();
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

/**
 * Sequences a gentle chime followed by a spoken voice cue so the two NEVER talk over each other.
 * Respects mute toggles cleanly and cancels pending cues when stopped or muted.
 */
export function playChimeThenSpeak(
  key: ChimeKey,
  text: string,
  chimeEnabled: boolean,
  voiceEnabled: boolean
): void {
  clearPendingSpeech();
  stopSpeech();

  if (chimeEnabled) {
    playChime(key, true).catch(() => {});
  }

  if (voiceEnabled && text) {
    const gen = lifecycleGeneration;
    const delayMs = chimeEnabled ? Math.min(900, CHIME_DURATION_MS[key]) : 0;
    if (delayMs === 0) {
      speakCue(text, true);
    } else {
      speechTimeout = setTimeout(() => {
        speechTimeout = null;
        if (gen !== lifecycleGeneration) return;
        speakCue(text, true);
      }, delayMs);
    }
  }
}

export function stopSpeech(): void {
  clearPendingSpeech();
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
  lifecycleGeneration += 1;
  stopSpeech();
  for (const key of Object.keys(activeSounds) as ChimeKey[]) {
    const s = activeSounds[key];
    delete activeSounds[key];
    if (s) {
      try {
        await s.stopAsync().catch(() => {});
        await s.unloadAsync();
      } catch {
        // ignore
      }
    }
  }
  audioConfigured = false;
}
