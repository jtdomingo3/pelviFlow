import React, { useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useApp } from '../context/AppContext';
import { useTheme } from '../theme/ThemeContext';
import { BONUS_ROUTINES, PHASE_DEFINITIONS, ROUTINES } from '../data/program';
import { EXERCISES } from '../data/exercises';
import { AppButton, Badge, Card } from '../components/ui';
import { RootStackParamList } from '../navigation/RootNavigator';

export const ProgramScreen: React.FC = () => {
  const { theme } = useTheme();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { progress, gateStatus, flareStatus } = useApp();
  const [expanded, setExpanded] = useState<number>(progress.currentPhase);

  const toggleExpand = (phase: number) => {
    setExpanded((prev) => (prev === phase ? 0 : phase));
  };

  const launch = (routineId: string) => {
    navigation.navigate('WorkoutPlayer', { routineId });
  };

  return (
    <SafeAreaView edges={['top']} style={[styles.safe, { backgroundColor: theme.colors.background }]}>
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <Text style={[styles.kicker, { color: theme.colors.textMuted }]}>
          24-WEEK PROGRESSIVE CURRICULUM
        </Text>
        <Text style={[styles.title, { color: theme.colors.text }]}>6-Month Roadmap</Text>
        <Text style={[styles.subtitle, { color: theme.colors.textSecondary }]}>
          Relaxation first, mobility second, symptom-gated coordination last.
        </Text>

        {/* Week Progress Bar */}
        <Card tone="sage" style={styles.progressCard}>
          <View style={styles.progTop}>
            <Text style={[styles.progLabel, { color: theme.colors.text }]}>
              Week {progress.currentWeek} of 24
            </Text>
            <Text style={[styles.progPct, { color: theme.colors.primary }]}>
              {Math.round((progress.currentWeek / 24) * 100)}%
            </Text>
          </View>
          <View style={[styles.track, { backgroundColor: theme.colors.surface }]}>
            <View
              style={[
                styles.fill,
                {
                  width: `${Math.round((progress.currentWeek / 24) * 100)}%`,
                  backgroundColor: theme.colors.primary,
                },
              ]}
            />
          </View>
          <View style={styles.trackLabels}>
            <Text style={[styles.trackTick, { color: theme.colors.textMuted }]}>M1 Release</Text>
            <Text style={[styles.trackTick, { color: theme.colors.textMuted }]}>M2–3 Mobility</Text>
            <Text style={[styles.trackTick, { color: theme.colors.textMuted }]}>M4–6 Coord</Text>
          </View>
        </Card>

        {/* Phase Cards */}
        {PHASE_DEFINITIONS.map((p) => {
          const isLocked = p.phase === 3 && !progress.phase3Unlocked;
          const isCurrent = p.phase === progress.currentPhase;
          const isOpen = expanded === p.phase;
          const routine = ROUTINES[p.routineId];

          return (
            <Card key={p.phase} tone="surface" style={styles.phaseCard}>
              <Pressable onPress={() => toggleExpand(p.phase)} style={styles.phaseHeader}>
                <View style={{ flex: 1 }}>
                  <View style={styles.phaseBadges}>
                    <Badge
                      label={p.monthsLabel}
                      tone={isLocked ? 'muted' : isCurrent ? 'primary' : 'sage'}
                    />
                    {isLocked && <Badge label="Locked" tone="accent" />}
                    {isCurrent && !isLocked && <Badge label="Active" tone="accent" />}
                  </View>
                  <Text style={[styles.phaseTitle, { color: theme.colors.text }]}>{p.title}</Text>
                  <Text style={[styles.phaseMeta, { color: theme.colors.textMuted }]}>
                    {p.durationLabel} • {routine.steps.length} exercises
                  </Text>
                </View>
                <Ionicons
                  name={isOpen ? 'chevron-up' : 'chevron-down'}
                  size={22}
                  color={theme.colors.textMuted}
                />
              </Pressable>

              {isOpen && (
                <View style={[styles.phaseBody, { borderTopColor: theme.colors.border }]}>
                  <Text style={[styles.goalText, { color: theme.colors.textSecondary }]}>
                    {p.goal}
                  </Text>

                  <View
                    style={[
                      styles.safetyBox,
                      {
                        backgroundColor: isLocked ? theme.colors.accentSoft : theme.colors.surfaceSoft,
                        borderRadius: theme.radius.md,
                      },
                    ]}
                  >
                    <Ionicons
                      name={isLocked ? 'lock-closed' : 'shield-checkmark'}
                      size={16}
                      color={isLocked ? theme.colors.arrow : theme.colors.primary}
                    />
                    <Text style={[styles.safetyText, { color: theme.colors.text }]}>
                      {isLocked ? gateStatus.summaryText : p.safetyRule}
                    </Text>
                  </View>

                  <Text style={[styles.subHeading, { color: theme.colors.text }]}>
                    Weekly Progression
                  </Text>
                  {p.weekProgressions.map((wp, idx) => (
                    <View key={idx} style={styles.wpRow}>
                      <Text style={[styles.wpWeek, { color: theme.colors.primary }]}>
                        {wp.weeks}
                      </Text>
                      <Text style={[styles.wpFocus, { color: theme.colors.text }]}>{wp.focus}</Text>
                      <Text style={[styles.wpAdj, { color: theme.colors.textMuted }]}>
                        {wp.adjustment}
                      </Text>
                    </View>
                  ))}

                  <Text style={[styles.subHeading, { color: theme.colors.text, marginTop: 10 }]}>
                    Session Sequence
                  </Text>
                  {routine.steps.map((step, i) => {
                    const ex = EXERCISES[step.exerciseId];
                    const gated = step.requiresCoordinationGate && isLocked;
                    const flarePaused = flareStatus.active && ex.isStrengthening;
                    const dimmed = gated || flarePaused;
                    return (
                      <View
                        key={`${step.exerciseId}-${i}`}
                        style={[styles.stepRow, { borderBottomColor: theme.colors.border }]}
                      >
                        <Text style={[styles.stepNum, { color: theme.colors.textMuted }]}>
                          {i + 1}
                        </Text>
                        <View style={{ flex: 1 }}>
                          <Text
                            style={[
                              styles.stepName,
                              { color: dimmed ? theme.colors.textMuted : theme.colors.text },
                            ]}
                          >
                            {ex.shortName}
                            {flarePaused
                              ? ' (Paused — Flare-Up Mode)'
                              : gated
                              ? ' (Gate required)'
                              : ''}
                          </Text>
                          <Text style={[styles.stepMeta, { color: theme.colors.textMuted }]}>
                            {step.sets} set{step.sets > 1 ? 's' : ''} ×{' '}
                            {step.durationSec ? `${step.durationSec}s` : `${step.reps} reps`}
                            {ex.unilateral ? '/side' : ''}
                            {step.minWeek ? ` • W${step.minWeek}+` : ''}
                          </Text>
                        </View>
                        {(ex.isCoordination || flarePaused) && (
                          <Ionicons
                            name={
                              flarePaused
                                ? 'pause-circle-outline'
                                : gated
                                ? 'lock-closed-outline'
                                : 'checkmark-circle-outline'
                            }
                            size={18}
                            color={
                              flarePaused
                                ? theme.colors.flare
                                : gated
                                ? theme.colors.arrow
                                : theme.colors.success
                            }
                          />
                        )}
                      </View>
                    );
                  })}

                  <AppButton
                    label={
                      isLocked
                        ? 'Preview Safety-Safe Phase 3 Core'
                        : `Start ${p.shortTitle} Session`
                    }
                    variant={isLocked ? 'secondary' : 'primary'}
                    onPress={() => launch(routine.id)}
                    style={{ marginTop: 14 }}
                  />
                </View>
              )}
            </Card>
          );
        })}

        {/* Quick-Access Bonus Routines */}
        <Text style={[styles.sectionTitle, { color: theme.colors.text }]}>
          Available Anytime
        </Text>
        {BONUS_ROUTINES.map((r) => (
          <Card key={r.id} tone="soft" style={styles.bonusCard}>
            <View style={styles.bonusRow}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.bonusTitle, { color: theme.colors.text }]}>{r.title}</Text>
                <Text style={[styles.bonusSub, { color: theme.colors.textSecondary }]}>
                  {r.estimatedMinutes} min • {r.subtitle}
                </Text>
              </View>
              <AppButton label="Start" size="sm" onPress={() => launch(r.id)} />
            </View>
          </Card>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 18, paddingBottom: 34 },
  kicker: { fontSize: 11, fontWeight: '700', letterSpacing: 1.1 },
  title: { fontSize: 28, fontWeight: '800', letterSpacing: -0.5, marginTop: 2 },
  subtitle: { fontSize: 13, marginTop: 4, marginBottom: 16, lineHeight: 19 },
  progressCard: { marginBottom: 16 },
  progTop: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 },
  progLabel: { fontSize: 14, fontWeight: '700' },
  progPct: { fontSize: 14, fontWeight: '800' },
  track: { height: 10, borderRadius: 5, overflow: 'hidden' },
  fill: { height: 10, borderRadius: 5 },
  trackLabels: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 8 },
  trackTick: { fontSize: 11, fontWeight: '600' },
  phaseCard: { marginBottom: 12 },
  phaseHeader: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  phaseBadges: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 8 },
  phaseTitle: { fontSize: 17, fontWeight: '700' },
  phaseMeta: { fontSize: 12, marginTop: 3 },
  phaseBody: { borderTopWidth: 1, marginTop: 14, paddingTop: 14 },
  goalText: { fontSize: 13, lineHeight: 19, marginBottom: 12 },
  safetyBox: { flexDirection: 'row', gap: 8, padding: 12, marginBottom: 14, alignItems: 'flex-start' },
  safetyText: { flex: 1, fontSize: 12, lineHeight: 18, fontWeight: '600' },
  subHeading: { fontSize: 13, fontWeight: '700', marginBottom: 8, textTransform: 'uppercase', letterSpacing: 0.4 },
  wpRow: { marginBottom: 8 },
  wpWeek: { fontSize: 12, fontWeight: '700' },
  wpFocus: { fontSize: 13, fontWeight: '600' },
  wpAdj: { fontSize: 12, lineHeight: 17 },
  stepRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, borderBottomWidth: 1 },
  stepNum: { width: 20, fontSize: 12, fontWeight: '700' },
  stepName: { fontSize: 14, fontWeight: '600' },
  stepMeta: { fontSize: 12, marginTop: 1 },
  sectionTitle: { fontSize: 17, fontWeight: '700', marginTop: 10, marginBottom: 10 },
  bonusCard: { marginBottom: 10 },
  bonusRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  bonusTitle: { fontSize: 15, fontWeight: '700' },
  bonusSub: { fontSize: 12, marginTop: 2 },
});
