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
let speechSequenceId = 0;
let speechTimeout: ReturnType<typeof setTimeout> | null = null;
let chimeFallbackTimeout: ReturnType<typeof setTimeout> | null = null;
const activeSounds: Partial<Record<ChimeKey, Audio.Sound>> = {};

function clearPendingTimers(): void {
  if (speechTimeout !== null) {
    clearTimeout(speechTimeout);
    speechTimeout = null;
  }
  if (chimeFallbackTimeout !== null) {
    clearTimeout(chimeFallbackTimeout);
    chimeFallbackTimeout = null;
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

    await sound.setPositionAsync(0).catch(() => {});
    await sound.playAsync();
  } catch {
    // Graceful fallback if audio device unavailable
  }
}

export function speakCue(text: string, enabled: boolean): void {
  speechSequenceId += 1;
  clearPendingTimers();
  if (!enabled || !text) return;
  try {
    Speech.stop();
    Speech.speak(text, {
      language: 'en-US',
      rate: 0.92,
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
  speechSequenceId += 1;
  clearPendingTimers();
  try {
    Speech.stop();
  } catch {
    // ignore
  }

  if (chimeEnabled) {
    playChime(key, true).catch(() => {});
  }

  if (voiceEnabled && text) {
    const gen = lifecycleGeneration;
    const seq = speechSequenceId;
    const delayMs = chimeEnabled ? Math.min(900, CHIME_DURATION_MS[key]) : 0;
    if (delayMs === 0) {
      speakCue(text, true);
    } else {
      speechTimeout = setTimeout(() => {
        speechTimeout = null;
        if (gen !== lifecycleGeneration || seq !== speechSequenceId) return;
        speakCue(text, true);
      }, delayMs);
    }
  }
}

/**
 * Speaks a short breath cue (e.g. "Inhale" / "Exhale") FIRST, then plays the matching
 * sound indicator right as TTS finishes so users can follow exercises eyes-free without
 * voice and chime ever talking over each other.
 */
export function speakCueThenChime(
  text: string,
  key: ChimeKey,
  voiceEnabled: boolean,
  chimeEnabled: boolean,
  options?: { rate?: number; fallbackDelayMs?: number }
): void {
  speechSequenceId += 1;
  clearPendingTimers();
  try {
    Speech.stop();
  } catch {
    // ignore
  }

  if (!voiceEnabled || !text) {
    if (chimeEnabled) {
      playChime(key, true).catch(() => {});
    }
    return;
  }

  const gen = lifecycleGeneration;
  const seq = speechSequenceId;
  let chimePlayed = false;

  const triggerChimeOnce = () => {
    if (chimePlayed) return;
    chimePlayed = true;
    if (chimeFallbackTimeout !== null) {
      clearTimeout(chimeFallbackTimeout);
      chimeFallbackTimeout = null;
    }
    if (gen !== lifecycleGeneration || seq !== speechSequenceId) return;
    if (chimeEnabled) {
      playChime(key, true).catch(() => {});
    }
  };

  if (chimeEnabled) {
    // Safety fallback if an Android TTS engine omits onDone
    chimeFallbackTimeout = setTimeout(triggerChimeOnce, options?.fallbackDelayMs ?? 950);
  }

  try {
    Speech.speak(text, {
      language: 'en-US',
      rate: options?.rate ?? 0.96,
      pitch: 0.98,
      onDone: triggerChimeOnce,
      onError: triggerChimeOnce,
      onStopped: () => {
        if (chimeFallbackTimeout !== null) {
          clearTimeout(chimeFallbackTimeout);
          chimeFallbackTimeout = null;
        }
      },
    });
  } catch {
    triggerChimeOnce();
  }
}

/**
 * Reads an ordered list of Library / Form-Tip guide segments sequentially so the user
 * can listen comfortably instead of reading text on screen.
 */
export function speakGuideSequence(
  segments: string[],
  callbacks?: { onDone?: () => void; onStopped?: () => void }
): void {
  const cleaned = segments.map((s) => s.trim()).filter(Boolean);
  speechSequenceId += 1;
  clearPendingTimers();
  try {
    Speech.stop();
  } catch {
    // ignore
  }

  if (cleaned.length === 0) {
    callbacks?.onDone?.();
    return;
  }

  const seq = speechSequenceId;
  const gen = lifecycleGeneration;

  const speakAt = (idx: number) => {
    if (seq !== speechSequenceId || gen !== lifecycleGeneration) {
      return;
    }
    if (idx >= cleaned.length) {
      callbacks?.onDone?.();
      return;
    }
    try {
      Speech.speak(cleaned[idx], {
        language: 'en-US',
        rate: 0.92,
        pitch: 0.98,
        onDone: () => {
          if (seq !== speechSequenceId || gen !== lifecycleGeneration) return;
          if (idx + 1 >= cleaned.length) {
            callbacks?.onDone?.();
            return;
          }
          // Brief natural breath pause between steps
          speechTimeout = setTimeout(() => {
            speechTimeout = null;
            speakAt(idx + 1);
          }, 260);
        },
        onError: () => {
          if (seq !== speechSequenceId || gen !== lifecycleGeneration) return;
          callbacks?.onDone?.();
        },
        onStopped: () => {
          if (seq !== speechSequenceId || gen !== lifecycleGeneration) return;
          callbacks?.onStopped?.();
        },
      });
    } catch {
      callbacks?.onDone?.();
    }
  };

  speakAt(0);
}

/**
 * Formats an Exercise's full spoken guide (name, cue, how-to steps, what to avoid, breath & props).
 */
export function buildExerciseSpeechSegments(
  exercise: {
    name: string;
    cueShort: string;
    howTo: string[];
    avoid: string[];
    breathPattern: { inhaleSec: number; exhaleSec: number };
    props: string[];
  },
  section: 'all' | 'howto' | 'avoid' = 'all'
): string[] {
  const segments: string[] = [];
  if (section === 'all') {
    segments.push(`${exercise.name}.`);
    segments.push(`Key cue: ${exercise.cueShort}`);
  }
  if (section === 'all' || section === 'howto') {
    segments.push('How to do it.');
    exercise.howTo.forEach((step, idx) => {
      segments.push(`Step ${idx + 1}. ${step}`);
    });
  }
  if (section === 'all' || section === 'avoid') {
    segments.push('What to avoid.');
    exercise.avoid.forEach((item) => {
      segments.push(item);
    });
  }
  if (section === 'all') {
    const propsText = exercise.props.length > 0 ? exercise.props.join(', ') : 'none';
    segments.push(
      `Breath cadence: inhale ${exercise.breathPattern.inhaleSec} seconds, exhale ${exercise.breathPattern.exhaleSec} seconds. Suggested props: ${propsText}.`
    );
  }
  return segments;
}

export function stopSpeech(): void {
  speechSequenceId += 1;
  clearPendingTimers();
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
