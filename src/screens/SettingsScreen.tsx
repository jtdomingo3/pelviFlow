import React, { useEffect, useState } from 'react';
import {
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useApp } from '../context/AppContext';
import { useTheme } from '../theme/ThemeContext';
import { AppButton, Card } from '../components/ui';
import { scheduleDailyReminder } from '../services/notificationService';
import { canUseBiometrics } from '../services/authService';
import { exportJsonBackup, importJsonBackup } from '../db/database';
import { shareJsonBackupFile } from '../services/exportService';

export const SettingsScreen: React.FC = () => {
  const { theme } = useTheme();
  const { settings, updateSettings, gateStatus, progress, refreshAll, wipeAllData, today } =
    useApp();

  const [pinDraft, setPinDraft] = useState(settings.pinCode);
  const [restoreOpen, setRestoreOpen] = useState(false);
  const [restoreText, setRestoreText] = useState('');
  const [bioStatus, setBioStatus] = useState<'checking' | 'ready' | 'unavailable'>('checking');

  useEffect(() => {
    setPinDraft(settings.pinCode);
  }, [settings.pinCode]);

  useEffect(() => {
    canUseBiometrics().then((ok) => setBioStatus(ok ? 'ready' : 'unavailable'));
  }, []);

  const handleToggleReminder = async (val: boolean) => {
    const res = await scheduleDailyReminder(val, settings.reminderHour, settings.reminderMinute);
    await updateSettings({ reminderEnabled: val && res.ok });
    Alert.alert(val && res.ok ? 'Reminder Scheduled' : 'Reminders', res.message);
  };

  const adjustReminderTime = async (hourDelta: number, minuteDelta: number) => {
    const totalMinutes =
      ((settings.reminderHour * 60 + settings.reminderMinute + hourDelta * 60 + minuteDelta) %
        1440 +
        1440) %
      1440;
    const nextHour = Math.floor(totalMinutes / 60);
    const nextMinute = totalMinutes % 60;
    await updateSettings({ reminderHour: nextHour, reminderMinute: nextMinute });
    if (settings.reminderEnabled) {
      await scheduleDailyReminder(true, nextHour, nextMinute);
    }
  };

  const handleClinicianToggle = (val: boolean) => {
    if (val) {
      Alert.alert(
        'Confirm Clinician Clearance',
        'Only unlock Phase 3 early if a urologist or pelvic floor physical therapist has cleared you for gentle contraction-relaxation drills. Heavy Kegels are never recommended while painful.',
        [
          { text: 'Keep Locked', style: 'cancel' },
          {
            text: 'Yes, Clinician Cleared',
            onPress: () => updateSettings({ clinicianClearedPhase3: true }),
          },
        ]
      );
    } else {
      updateSettings({ clinicianClearedPhase3: false });
    }
  };

  const handleSavePin = async () => {
    const cleaned = pinDraft.replace(/\D/g, '').slice(0, 4);
    if (cleaned.length !== 4 && cleaned.length !== 0) {
      Alert.alert('PIN Format', 'Enter exactly 4 digits, or leave empty to use biometrics only.');
      return;
    }
    await updateSettings({ pinCode: cleaned });
    Alert.alert('Saved', cleaned ? '4-digit app lock PIN updated.' : 'PIN cleared.');
  };

  const handleBackup = async () => {
    try {
      const json = await exportJsonBackup();
      await shareJsonBackupFile(json, today);
    } catch (e) {
      Alert.alert('Backup Error', e instanceof Error ? e.message : 'Unable to export backup.');
    }
  };

  const handleRestore = async () => {
    try {
      const res = await importJsonBackup(restoreText);
      await refreshAll();
      setRestoreOpen(false);
      setRestoreText('');
      Alert.alert(
        'Backup Restored',
        `Imported ${res.workoutsImported} workouts and ${res.checkInsImported} daily check-ins.`
      );
    } catch (e) {
      Alert.alert('Restore Failed', e instanceof Error ? e.message : 'Invalid JSON backup.');
    }
  };

  const handleReset = () => {
    Alert.alert(
      'Reset All Local Data?',
      'This permanently clears all workouts, daily check-ins, and preferences from this device.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Reset Everything', style: 'destructive', onPress: () => wipeAllData() },
      ]
    );
  };

  return (
    <SafeAreaView edges={['top']} style={[styles.safe, { backgroundColor: theme.colors.background }]}>
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <Text style={[styles.kicker, { color: theme.colors.textMuted }]}>PREFERENCES & PRIVACY</Text>
        <Text style={[styles.title, { color: theme.colors.text }]}>Settings</Text>

        {/* Appearance */}
        <Card tone="surface" style={styles.section}>
          <Text style={[styles.sectionTitle, { color: theme.colors.text }]}>Appearance</Text>
          <SettingSwitch
            label="Dark Mode"
            sub="Calm deep-forest dark palette (#111815)"
            value={settings.darkMode}
            onValueChange={(v) => updateSettings({ darkMode: v })}
          />
          <SettingSwitch
            label="Discreet App Title"
            sub='Displays "Mobility Journal" instead of "PelviFlow" on Home & Lock Screen'
            value={settings.discreetTitleEnabled}
            onValueChange={(v) => updateSettings({ discreetTitleEnabled: v })}
          />
        </Card>

        {/* Workout Timer & Audio */}
        <Card tone="surface" style={styles.section}>
          <Text style={[styles.sectionTitle, { color: theme.colors.text }]}>
            Workout Timer & Breath Pace
          </Text>

          <View style={styles.chipRowBlock}>
            <Text style={[styles.rowLabel, { color: theme.colors.text }]}>Default Rest Timer</Text>
            <View style={styles.chips}>
              {[15, 20, 30, 45].map((sec) => {
                const active = settings.defaultRestSec === sec;
                return (
                  <Pressable
                    key={sec}
                    onPress={() => updateSettings({ defaultRestSec: sec })}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: active ? theme.colors.primary : theme.colors.surfaceSoft,
                        borderColor: active ? theme.colors.primary : theme.colors.border,
                      },
                    ]}
                  >
                    <Text
                      style={{
                        fontWeight: '700',
                        fontSize: 13,
                        color: active ? theme.colors.textOnPrimary : theme.colors.textSecondary,
                      }}
                    >
                      {sec}s
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <View style={styles.chipRowBlock}>
            <Text style={[styles.rowLabel, { color: theme.colors.text }]}>Breath Cadence</Text>
            <View style={styles.chips}>
              {[
                { label: '4s / 6s (Calm)', inh: 4, exh: 6 },
                { label: '4s / 4s (Even)', inh: 4, exh: 4 },
                { label: '5s / 7s (Deep)', inh: 5, exh: 7 },
              ].map((opt) => {
                const active =
                  settings.breathInhaleSec === opt.inh && settings.breathExhaleSec === opt.exh;
                return (
                  <Pressable
                    key={opt.label}
                    onPress={() =>
                      updateSettings({ breathInhaleSec: opt.inh, breathExhaleSec: opt.exh })
                    }
                    style={[
                      styles.chip,
                      {
                        backgroundColor: active ? theme.colors.primary : theme.colors.surfaceSoft,
                        borderColor: active ? theme.colors.primary : theme.colors.border,
                      },
                    ]}
                  >
                    <Text
                      style={{
                        fontWeight: '700',
                        fontSize: 12,
                        color: active ? theme.colors.textOnPrimary : theme.colors.textSecondary,
                      }}
                    >
                      {opt.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>

          <SettingSwitch
            label="Voice Cues"
            sub='Spoken cues ("Switch sides", "Rest 20 seconds")'
            value={settings.voiceCuesEnabled}
            onValueChange={(v) => updateSettings({ voiceCuesEnabled: v })}
          />
          <SettingSwitch
            label="Breath Voice Prompts (Inhale / Exhale)"
            sub='Says "Inhale" before the inhale chime and "Exhale" before the exhale chime during every exercise'
            value={settings.breathVoiceCuesEnabled}
            onValueChange={(v) => updateSettings({ breathVoiceCuesEnabled: v })}
          />
          <SettingSwitch
            label="Soft Audio Chimes"
            sub="Bundled offline gentle bell tones"
            value={settings.chimesEnabled}
            onValueChange={(v) => updateSettings({ chimesEnabled: v })}
          />
          <SettingSwitch
            label="Haptic Vibrations"
            sub="Subtle tactile transition pulses"
            value={settings.hapticsEnabled}
            onValueChange={(v) => updateSettings({ hapticsEnabled: v })}
          />
        </Card>

        {/* Discreet Daily Reminder */}
        <Card tone="surface" style={styles.section}>
          <Text style={[styles.sectionTitle, { color: theme.colors.text }]}>
            Discreet Reminders
          </Text>
          <SettingSwitch
            label="Daily Mobility Reminder"
            sub='Lock screen shows: "Daily Mobility Reset" (no sensitive terms)'
            value={settings.reminderEnabled}
            onValueChange={handleToggleReminder}
          />
          <View style={styles.timeRow}>
            <Text style={[styles.rowLabel, { color: theme.colors.textSecondary }]}>
              Reminder Time
            </Text>
            <View style={styles.timeControls}>
              <Pressable
                onPress={() => adjustReminderTime(-1, 0)}
                style={[styles.stepPillBtn, { backgroundColor: theme.colors.surfaceSoft }]}
              >
                <Text style={[styles.stepPillText, { color: theme.colors.text }]}>-1h</Text>
              </Pressable>
              <Pressable
                onPress={() => adjustReminderTime(0, -15)}
                style={[styles.stepPillBtn, { backgroundColor: theme.colors.surfaceSoft }]}
              >
                <Text style={[styles.stepPillText, { color: theme.colors.text }]}>-15m</Text>
              </Pressable>
              <Text style={[styles.timeVal, { color: theme.colors.text }]}>
                {String(settings.reminderHour).padStart(2, '0')}:
                {String(settings.reminderMinute).padStart(2, '0')}
              </Text>
              <Pressable
                onPress={() => adjustReminderTime(0, 15)}
                style={[styles.stepPillBtn, { backgroundColor: theme.colors.surfaceSoft }]}
              >
                <Text style={[styles.stepPillText, { color: theme.colors.text }]}>+15m</Text>
              </Pressable>
              <Pressable
                onPress={() => adjustReminderTime(1, 0)}
                style={[styles.stepPillBtn, { backgroundColor: theme.colors.surfaceSoft }]}
              >
                <Text style={[styles.stepPillText, { color: theme.colors.text }]}>+1h</Text>
              </Pressable>
            </View>
          </View>
        </Card>

        {/* Privacy & Lock */}
        <Card tone="surface" style={styles.section}>
          <Text style={[styles.sectionTitle, { color: theme.colors.text }]}>
            Privacy & App Lock
          </Text>
          <SettingSwitch
            label="Fingerprint / PIN Lock on Launch"
            sub={
              bioStatus === 'ready'
                ? 'Biometrics ready • Protects your recovery journal locally'
                : bioStatus === 'unavailable'
                ? 'No biometrics enrolled — set a 4-digit PIN below (or falls back cleanly)'
                : 'Protects your recovery journal locally'
            }
            value={settings.appLockEnabled}
            onValueChange={(v) => updateSettings({ appLockEnabled: v })}
          />
          <View style={styles.pinRow}>
            <TextInput
              value={pinDraft}
              onChangeText={setPinDraft}
              keyboardType="number-pad"
              maxLength={4}
              secureTextEntry
              placeholder="Optional 4-digit PIN"
              placeholderTextColor={theme.colors.textMuted}
              style={[
                styles.pinInput,
                {
                  backgroundColor: theme.colors.surfaceSoft,
                  borderColor: theme.colors.border,
                  color: theme.colors.text,
                },
              ]}
            />
            <AppButton label="Save PIN" size="sm" variant="secondary" onPress={handleSavePin} />
          </View>
        </Card>

        {/* Clinical Progression & Override */}
        <Card tone="surface" style={styles.section}>
          <Text style={[styles.sectionTitle, { color: theme.colors.text }]}>
            Clinical Progression Safety
          </Text>
          <SettingSwitch
            label="Clinician Clearance for Phase 3"
            sub={gateStatus.summaryText}
            value={settings.clinicianClearedPhase3}
            onValueChange={handleClinicianToggle}
          />
          <View style={styles.timeRow}>
            <Text style={[styles.rowLabel, { color: theme.colors.textSecondary }]}>
              Active Week ({progress.currentWeek} of 24)
            </Text>
            <View style={styles.timeControls}>
              <Pressable
                onPress={() =>
                  updateSettings({ manualWeekOverride: Math.max(1, progress.currentWeek - 1) })
                }
                style={[styles.stepBtn, { backgroundColor: theme.colors.surfaceSoft }]}
              >
                <Ionicons name="remove" size={18} color={theme.colors.text} />
              </Pressable>
              <Text style={[styles.timeVal, { color: theme.colors.text }]}>
                W{progress.currentWeek}
              </Text>
              <Pressable
                onPress={() =>
                  updateSettings({ manualWeekOverride: Math.min(24, progress.currentWeek + 1) })
                }
                style={[styles.stepBtn, { backgroundColor: theme.colors.surfaceSoft }]}
              >
                <Ionicons name="add" size={18} color={theme.colors.text} />
              </Pressable>
              {settings.manualWeekOverride !== null && (
                <Pressable
                  onPress={() => updateSettings({ manualWeekOverride: null })}
                  style={[styles.stepPillBtn, { backgroundColor: theme.colors.surfaceSage }]}
                >
                  <Text style={[styles.stepPillText, { color: theme.colors.primary }]}>Auto</Text>
                </Pressable>
              )}
            </View>
          </View>
        </Card>

        {/* Local Backup & Restore */}
        <Card tone="surface" style={styles.section}>
          <Text style={[styles.sectionTitle, { color: theme.colors.text }]}>
            Offline Backup & Restore
          </Text>
          <View style={styles.backupBtns}>
            <AppButton label="Export JSON" variant="secondary" onPress={handleBackup} style={{ flex: 1 }} />
            <AppButton
              label="Restore JSON"
              variant="ghost"
              onPress={() => setRestoreOpen(true)}
              style={{ flex: 1 }}
            />
          </View>
          <Pressable onPress={handleReset} style={{ marginTop: 14, alignSelf: 'center' }}>
            <Text style={{ color: theme.colors.flare, fontWeight: '700', fontSize: 13 }}>
              Reset All Local Data
            </Text>
          </Pressable>
        </Card>
      </ScrollView>

      {/* Restore JSON Modal */}
      <Modal visible={restoreOpen} animationType="slide" transparent onRequestClose={() => setRestoreOpen(false)}>
        <View style={[styles.modalBackdrop, { backgroundColor: theme.colors.overlay }]}>
          <View
            style={[
              styles.modalCard,
              { backgroundColor: theme.colors.background, borderRadius: theme.radius.xl },
            ]}
          >
            <Text style={[styles.sectionTitle, { color: theme.colors.text }]}>
              Paste PelviFlow Backup JSON
            </Text>
            <TextInput
              value={restoreText}
              onChangeText={setRestoreText}
              multiline
              placeholder='{"app":"PelviFlow", ...}'
              placeholderTextColor={theme.colors.textMuted}
              style={[
                styles.jsonInput,
                {
                  backgroundColor: theme.colors.surface,
                  borderColor: theme.colors.border,
                  color: theme.colors.text,
                },
              ]}
            />
            <View style={styles.backupBtns}>
              <AppButton label="Cancel" variant="ghost" onPress={() => setRestoreOpen(false)} style={{ flex: 1 }} />
              <AppButton label="Restore" onPress={handleRestore} style={{ flex: 1 }} />
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
};

const SettingSwitch: React.FC<{
  label: string;
  sub: string;
  value: boolean;
  onValueChange: (val: boolean) => void;
}> = ({ label, sub, value, onValueChange }) => {
  const { theme } = useTheme();
  return (
    <View style={[styles.switchRow, { borderBottomColor: theme.colors.border }]}>
      <View style={{ flex: 1, paddingRight: 10 }}>
        <Text style={[styles.rowLabel, { color: theme.colors.text }]}>{label}</Text>
        <Text style={[styles.rowSub, { color: theme.colors.textMuted }]}>{sub}</Text>
      </View>
      <Switch
        value={value}
        onValueChange={onValueChange}
        trackColor={{ false: theme.colors.borderStrong, true: theme.colors.primary }}
        thumbColor="#FFFFFF"
      />
    </View>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 18, paddingBottom: 34 },
  kicker: { fontSize: 11, fontWeight: '700', letterSpacing: 1.1 },
  title: { fontSize: 28, fontWeight: '800', letterSpacing: -0.5, marginTop: 2, marginBottom: 14 },
  section: { marginBottom: 14 },
  sectionTitle: { fontSize: 16, fontWeight: '700', marginBottom: 10 },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  rowLabel: { fontSize: 14, fontWeight: '600' },
  rowSub: { fontSize: 12, marginTop: 2, lineHeight: 16 },
  chipRowBlock: { marginBottom: 12 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 8 },
  chip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, borderWidth: 1 },
  timeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
    paddingTop: 12,
  },
  timeControls: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  stepBtn: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  stepPillBtn: { paddingHorizontal: 8, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  stepPillText: { fontSize: 11, fontWeight: '700' },
  timeVal: { fontSize: 15, fontWeight: '700', minWidth: 46, textAlign: 'center' },
  pinRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 12 },
  pinInput: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    height: 40,
    fontSize: 14,
  },
  backupBtns: { flexDirection: 'row', gap: 10 },
  modalBackdrop: { flex: 1, justifyContent: 'center', padding: 20 },
  modalCard: { padding: 20 },
  jsonInput: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    height: 160,
    textAlignVertical: 'top',
    fontSize: 12,
    marginBottom: 14,
  },
});
