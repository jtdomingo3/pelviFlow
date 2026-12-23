import React, { useEffect, useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../theme/ThemeContext';
import { DailyCheckIn } from '../types';
import { AppButton, SteppedSlider } from './ui';
import { todayDateString } from '../db/schema';

interface DailyCheckInModalProps {
  visible: boolean;
  initialCheckIn?: DailyCheckIn | null;
  completedRoutineLabel?: string | null;
  onClose: () => void;
  onSave: (entry: Omit<DailyCheckIn, 'id'>) => Promise<void>;
}

export const DailyCheckInModal: React.FC<DailyCheckInModalProps> = ({
  visible,
  initialCheckIn,
  completedRoutineLabel,
  onClose,
  onSave,
}) => {
  const { theme } = useTheme();
  const [pelvicPain, setPelvicPain] = useState(1);
  const [buttockPain, setButtockPain] = useState(1);
  const [ejaculatedToday, setEjaculatedToday] = useState(false);
  const [libidoLevel, setLibidoLevel] = useState(3);
  const [ejaculatoryComfort, setEjaculatoryComfort] = useState<number | null>(null);
  const [sittingHours, setSittingHours] = useState(6);
  const [walkMinutes, setWalkMinutes] = useState(20);
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setPelvicPain(initialCheckIn?.pelvicPain ?? 1);
    setButtockPain(initialCheckIn?.buttockPain ?? 1);
    setEjaculatedToday(initialCheckIn?.ejaculatedToday ?? false);
    setLibidoLevel(initialCheckIn?.libidoLevel ?? 3);
    setEjaculatoryComfort(initialCheckIn?.ejaculatoryComfort ?? null);
    setSittingHours(initialCheckIn?.sittingHours ?? 6);
    setWalkMinutes(initialCheckIn?.walkMinutes ?? 20);
    const baseNotes = initialCheckIn?.notes ?? '';
    if (completedRoutineLabel && !baseNotes.includes(completedRoutineLabel)) {
      const prefix = `Completed: ${completedRoutineLabel}`;
      setNotes(baseNotes ? `${baseNotes}\n${prefix}` : prefix);
    } else {
      setNotes(baseNotes);
    }
  }, [visible, initialCheckIn, completedRoutineLabel]);

  const showFlareWarning = Math.max(pelvicPain, buttockPain) >= 5;

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSave({
        date: initialCheckIn?.date ?? todayDateString(),
        pelvicPain,
        buttockPain,
        ejaculatedToday,
        libidoLevel,
        ejaculatoryComfort,
        sittingHours,
        walkMinutes,
        notes: notes.trim(),
        updatedAt: new Date().toISOString(),
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={[styles.backdrop, { backgroundColor: theme.colors.overlay }]}
      >
        <View
          style={[
            styles.sheet,
            {
              backgroundColor: theme.colors.background,
              borderTopLeftRadius: theme.radius.xl,
              borderTopRightRadius: theme.radius.xl,
            },
          ]}
        >
          <View style={styles.handleRow}>
            <View style={[styles.handle, { backgroundColor: theme.colors.borderStrong }]} />
          </View>
          <View style={styles.header}>
            <View>
              <Text style={[styles.title, { color: theme.colors.text }]}>
                {completedRoutineLabel ? 'Quick Post-Workout Check-In' : 'Daily Check-In'}
              </Text>
              <Text style={[styles.sub, { color: theme.colors.textMuted }]}>
                {completedRoutineLabel
                  ? `Pre-filled for ${completedRoutineLabel} • Takes under 15s`
                  : '30-second private log • Stored offline on device'}
              </Text>
            </View>
            <Pressable onPress={onClose} hitSlop={10}>
              <Ionicons name="close-circle" size={28} color={theme.colors.textMuted} />
            </Pressable>
          </View>

          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 24 }}>
            <SteppedSlider
              label="Pelvic / Perineal Pain"
              value={pelvicPain}
              min={0}
              max={10}
              unit="/10"
              tone="flare"
              helper="0 = completely calm • ≥ 5 activates Flare-Up Relief Mode"
              onChange={setPelvicPain}
            />

            <SteppedSlider
              label="Buttock / Post-Ejaculation Pain"
              value={buttockPain}
              min={0}
              max={10}
              unit="/10"
              tone="flare"
              onChange={setButtockPain}
            />

            <View
              style={[
                styles.toggleRow,
                {
                  backgroundColor: theme.colors.surface,
                  borderColor: theme.colors.border,
                  borderRadius: theme.radius.md,
                },
              ]}
            >
              <View style={{ flex: 1 }}>
                <Text style={[styles.toggleTitle, { color: theme.colors.text }]}>
                  Ejaculated today?
                </Text>
                <Text style={[styles.toggleSub, { color: theme.colors.textMuted }]}>
                  Tracks post-ejaculation tension patterns cleanly
                </Text>
              </View>
              <Switch
                value={ejaculatedToday}
                onValueChange={setEjaculatedToday}
                trackColor={{ false: theme.colors.borderStrong, true: theme.colors.primary }}
                thumbColor="#FFFFFF"
              />
            </View>

            {showFlareWarning && (
              <View
                style={[
                  styles.alertBox,
                  {
                    backgroundColor: theme.colors.flareSoft,
                    borderColor: theme.colors.flare,
                    borderRadius: theme.radius.md,
                  },
                ]}
              >
                <Ionicons name="heart-outline" size={20} color={theme.colors.flare} />
                <Text style={[styles.alertText, { color: theme.colors.text }]}>
                  Pain ≥ 5/10 detected. Home will automatically surface the{' '}
                  <Text style={{ fontWeight: '700' }}>Flare-Up Relief Session</Text> and pause
                  strengthening drills.
                </Text>
              </View>
            )}

            <SteppedSlider
              label="Libido / Energy Level"
              value={libidoLevel}
              min={1}
              max={5}
              unit="/5"
              tone="primary"
              onChange={setLibidoLevel}
            />

            <View style={{ marginBottom: 16 }}>
              <View style={styles.comfortHeader}>
                <Text style={[styles.toggleTitle, { color: theme.colors.text }]}>
                  Ejaculatory Force & Comfort (Optional)
                </Text>
                {ejaculatoryComfort !== null && (
                  <Pressable onPress={() => setEjaculatoryComfort(null)}>
                    <Text style={{ color: theme.colors.textMuted, fontSize: 12, fontWeight: '600' }}>
                      Clear
                    </Text>
                  </Pressable>
                )}
              </View>
              <View style={styles.ratingRow}>
                {[1, 2, 3, 4, 5].map((n) => {
                  const selected = ejaculatoryComfort === n;
                  return (
                    <Pressable
                      key={n}
                      onPress={() => setEjaculatoryComfort(n)}
                      style={[
                        styles.ratingBtn,
                        {
                          backgroundColor: selected ? theme.colors.accent : theme.colors.surfaceSoft,
                          borderColor: selected ? theme.colors.accent : theme.colors.border,
                        },
                      ]}
                    >
                      <Text
                        style={{
                          fontWeight: '700',
                          color: selected ? '#1E2923' : theme.colors.textSecondary,
                        }}
                      >
                        {n}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <View style={styles.twoCol}>
              <View
                style={[
                  styles.counterCard,
                  {
                    backgroundColor: theme.colors.surface,
                    borderColor: theme.colors.border,
                    borderRadius: theme.radius.md,
                  },
                ]}
              >
                <Text style={[styles.counterLabel, { color: theme.colors.textMuted }]}>
                  Sitting Hours
                </Text>
                <View style={styles.counterRow}>
                  <Pressable
                    onPress={() => setSittingHours((h) => Math.max(0, h - 1))}
                    style={[styles.counterBtn, { backgroundColor: theme.colors.surfaceSoft }]}
                  >
                    <Ionicons name="remove" size={18} color={theme.colors.text} />
                  </Pressable>
                  <Text style={[styles.counterVal, { color: theme.colors.text }]}>
                    {sittingHours}h
                  </Text>
                  <Pressable
                    onPress={() => setSittingHours((h) => Math.min(16, h + 1))}
                    style={[styles.counterBtn, { backgroundColor: theme.colors.surfaceSoft }]}
                  >
                    <Ionicons name="add" size={18} color={theme.colors.text} />
                  </Pressable>
                </View>
              </View>

              <View
                style={[
                  styles.counterCard,
                  {
                    backgroundColor: theme.colors.surface,
                    borderColor: theme.colors.border,
                    borderRadius: theme.radius.md,
                  },
                ]}
              >
                <Text style={[styles.counterLabel, { color: theme.colors.textMuted }]}>
                  Brisk Walk
                </Text>
                <View style={styles.counterRow}>
                  <Pressable
                    onPress={() => setWalkMinutes((m) => Math.max(0, m - 5))}
                    style={[styles.counterBtn, { backgroundColor: theme.colors.surfaceSoft }]}
                  >
                    <Ionicons name="remove" size={18} color={theme.colors.text} />
                  </Pressable>
                  <Text style={[styles.counterVal, { color: theme.colors.text }]}>
                    {walkMinutes}m
                  </Text>
                  <Pressable
                    onPress={() => setWalkMinutes((m) => Math.min(180, m + 5))}
                    style={[styles.counterBtn, { backgroundColor: theme.colors.surfaceSoft }]}
                  >
                    <Ionicons name="add" size={18} color={theme.colors.text} />
                  </Pressable>
                </View>
              </View>
            </View>

            <Text style={[styles.toggleTitle, { color: theme.colors.text, marginBottom: 6 }]}>
              Short Notes
            </Text>
            <TextInput
              value={notes}
              onChangeText={setNotes}
              multiline
              placeholder="Triggers, stress, sleep, stretches that helped..."
              placeholderTextColor={theme.colors.textMuted}
              style={[
                styles.input,
                {
                  backgroundColor: theme.colors.surface,
                  borderColor: theme.colors.border,
                  color: theme.colors.text,
                  borderRadius: theme.radius.md,
                },
              ]}
            />

            <AppButton
              label={saving ? 'Saving...' : 'Save Check-In'}
              onPress={handleSave}
              disabled={saving}
              size="lg"
              style={{ marginTop: 14 }}
            />
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  sheet: {
    maxHeight: '90%',
    paddingHorizontal: 20,
    paddingTop: 10,
  },
  handleRow: {
    alignItems: 'center',
    marginBottom: 8,
  },
  handle: {
    width: 44,
    height: 4,
    borderRadius: 2,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  title: {
    fontSize: 22,
    fontWeight: '700',
  },
  sub: {
    fontSize: 12,
    marginTop: 2,
  },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    padding: 14,
    marginBottom: 14,
    gap: 12,
  },
  toggleTitle: {
    fontSize: 14,
    fontWeight: '600',
  },
  toggleSub: {
    fontSize: 12,
    marginTop: 2,
  },
  alertBox: {
    flexDirection: 'row',
    gap: 10,
    borderWidth: 1,
    padding: 12,
    marginBottom: 16,
    alignItems: 'flex-start',
  },
  alertText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 18,
  },
  comfortHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  ratingRow: {
    flexDirection: 'row',
    gap: 8,
  },
  ratingBtn: {
    flex: 1,
    height: 40,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  twoCol: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 16,
  },
  counterCard: {
    flex: 1,
    borderWidth: 1,
    padding: 12,
    alignItems: 'center',
  },
  counterLabel: {
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 8,
  },
  counterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  counterBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  counterVal: {
    fontSize: 16,
    fontWeight: '700',
    minWidth: 36,
    textAlign: 'center',
  },
  input: {
    borderWidth: 1,
    padding: 12,
    minHeight: 74,
    textAlignVertical: 'top',
    fontSize: 14,
  },
});
