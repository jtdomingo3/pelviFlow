import React from 'react';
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
import { PHASE_DEFINITIONS, ROUTINES } from '../data/program';
import { AppButton, Badge, Card } from '../components/ui';
import { ExerciseAnimator } from '../components/ExerciseAnimator';
import { RootStackParamList } from '../navigation/RootNavigator';

export const HomeScreen: React.FC = () => {
  const { theme } = useTheme();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const {
    settings,
    progress,
    gateStatus,
    flareStatus,
    activeSession,
    discardActiveSession,
    streak,
    todayCheckIn,
    openCheckInModal,
    workoutLogs,
    today,
  } = useApp();

  const phase3Unlocked = gateStatus.unlocked;
  const effectivePhase =
    progress.currentPhase === 3 && !phase3Unlocked ? 2 : progress.currentPhase;
  const activePhaseDef = PHASE_DEFINITIONS.find((p) => p.phase === effectivePhase)!;
  const todaysRoutine = ROUTINES[activePhaseDef.routineId];
  const completedToday = workoutLogs.some((l) => l.date === today);

  const launchRoutine = (routineId: string, resume = false) => {
    navigation.navigate('WorkoutPlayer', { routineId, resume });
  };

  return (
    <SafeAreaView edges={['top']} style={[styles.safe, { backgroundColor: theme.colors.background }]}>
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        {/* Header */}
        <View style={styles.header}>
          <View>
            <Text style={[styles.greeting, { color: theme.colors.textMuted }]}>
              {settings.discreetTitleEnabled ? 'DAILY MOBILITY' : 'PELVIFLOW RECOVERY'}
            </Text>
            <Text style={[styles.title, { color: theme.colors.text }]}>
              Today’s Reset
            </Text>
          </View>
          <View style={[styles.streakPill, { backgroundColor: theme.colors.accentSoft, borderColor: theme.colors.accent }]}>
            <Ionicons name="flame" size={16} color={theme.colors.arrow} />
            <Text style={[styles.streakText, { color: theme.colors.text }]}>
              {streak}d streak
            </Text>
          </View>
        </View>

        {/* Active Phase / Week Strip */}
        <View style={styles.badgeRow}>
          <Badge label={`Phase ${effectivePhase} • Week ${progress.currentWeek} of 24`} tone="primary" />
          {completedToday && <Badge label="Done today" tone="sage" />}
          {progress.currentPhase === 3 && !phase3Unlocked && (
            <Badge label="Phase 3 Gated" tone="accent" />
          )}
        </View>

        {/* CRASH RECOVERY / SESSION RESUME BANNER */}
        {activeSession && (
          <Card tone="accent" style={styles.flareCard}>
            <View style={styles.flareTop}>
              <View style={[styles.flareIcon, { backgroundColor: theme.colors.primary }]}>
                <Ionicons name="refresh" size={18} color={theme.colors.textOnPrimary} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.flareTitle, { color: theme.colors.text }]}>
                  Resume Unfinished Session
                </Text>
                <Text style={[styles.flareBody, { color: theme.colors.textSecondary }]}>
                  {activeSession.routineTitle} •{' '}
                  {Math.floor(activeSession.totalElapsedMs / 60000)}m elapsed
                </Text>
              </View>
            </View>
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
              <AppButton
                label="Resume"
                size="sm"
                onPress={() => launchRoutine(activeSession.routineId, true)}
                style={{ flex: 1 }}
              />
              <AppButton
                label="Discard"
                variant="ghost"
                size="sm"
                onPress={() => discardActiveSession()}
                style={{ flex: 1 }}
              />
            </View>
          </Card>
        )}

        {/* AUTO-ADJUST FLARE-UP CARD */}
        {flareStatus.active && (
          <Card tone="flare" style={styles.flareCard}>
            <View style={styles.flareTop}>
              <View style={[styles.flareIcon, { backgroundColor: theme.colors.flare }]}>
                <Ionicons name="heart" size={18} color="#FFFFFF" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.flareTitle, { color: theme.colors.text }]}>
                  Flare-Up Relief Mode Active
                </Text>
                <Text style={[styles.flareBody, { color: theme.colors.textSecondary }]}>
                  {flareStatus.reason}
                </Text>
              </View>
            </View>
            <AppButton
              label="Start 8-Min Flare-Up Relief Session"
              variant="flare"
              size="lg"
              onPress={() => launchRoutine('flare-up-soothing')}
              icon={<Ionicons name="play" size={18} color="#FFFFFF" />}
              style={{ marginTop: 12 }}
            />
          </Card>
        )}

        {/* TODAY'S SCHEDULED WORKOUT */}
        <Card tone="surface" style={styles.heroCard}>
          <View style={styles.heroHeader}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.heroLabel, { color: theme.colors.primary }]}>
                {activePhaseDef.monthsLabel}
              </Text>
              <Text style={[styles.heroTitle, { color: theme.colors.text }]}>
                {todaysRoutine.title}
              </Text>
              <Text style={[styles.heroSub, { color: theme.colors.textSecondary }]}>
                {todaysRoutine.subtitle}
              </Text>
            </View>
            <View style={[styles.durationTag, { backgroundColor: theme.colors.surfaceSage }]}>
              <Text style={[styles.durationNum, { color: theme.colors.primary }]}>
                {todaysRoutine.estimatedMinutes}
              </Text>
              <Text style={[styles.durationUnit, { color: theme.colors.textSecondary }]}>min</Text>
            </View>
          </View>

          <View style={{ marginVertical: 12 }}>
            <ExerciseAnimator
              poseId={
                effectivePhase === 1
                  ? 'diaphragmatic-breathing'
                  : effectivePhase === 2
                  ? 'cat-cow'
                  : 'contract-relax-elevators'
              }
              animationMode={effectivePhase === 1 ? 'hold' : 'rep'}
              inhaleSec={settings.breathInhaleSec}
              exhaleSec={settings.breathExhaleSec}
              height={165}
              compact
              showCaption={false}
            />
          </View>

          {flareStatus.active && (
            <Text style={[styles.pausedNote, { color: theme.colors.flare }]}>
              Strengthening drills are temporarily hidden from this session until pain drops below 5/10.
            </Text>
          )}

          <AppButton
            label={completedToday ? 'Repeat Today’s Session' : 'Start Guided Session'}
            onPress={() => launchRoutine(todaysRoutine.id)}
            size="lg"
            icon={<Ionicons name="play" size={18} color={theme.colors.textOnPrimary} />}
          />
        </Card>

        {/* QUICK LAUNCH CHIPS */}
        <Text style={[styles.sectionTitle, { color: theme.colors.text }]}>Quick Relief Routines</Text>
        <View style={styles.chipGrid}>
          <Pressable
            onPress={() => launchRoutine('post-ejaculation-reset')}
            style={({ pressed }) => [
              styles.quickTile,
              {
                backgroundColor: theme.colors.surfaceSage,
                borderColor: theme.colors.border,
                borderRadius: theme.radius.lg,
                opacity: pressed ? 0.84 : 1,
              },
            ]}
          >
            <View style={[styles.tileIcon, { backgroundColor: theme.colors.surface }]}>
              <Ionicons name="leaf" size={20} color={theme.colors.primary} />
            </View>
            <Text style={[styles.tileTitle, { color: theme.colors.text }]}>
              Post-Ejaculation Reset
            </Text>
            <Text style={[styles.tileMeta, { color: theme.colors.textSecondary }]}>
              5 min • Calm breathing & release
            </Text>
          </Pressable>

          <Pressable
            onPress={() => launchRoutine('flare-up-soothing')}
            style={({ pressed }) => [
              styles.quickTile,
              {
                backgroundColor: theme.colors.accentSoft,
                borderColor: theme.colors.border,
                borderRadius: theme.radius.lg,
                opacity: pressed ? 0.84 : 1,
              },
            ]}
          >
            <View style={[styles.tileIcon, { backgroundColor: theme.colors.surface }]}>
              <Ionicons name="sunny-outline" size={20} color={theme.colors.arrow} />
            </View>
            <Text style={[styles.tileTitle, { color: theme.colors.text }]}>Flare-Up Mode</Text>
            <Text style={[styles.tileMeta, { color: theme.colors.textSecondary }]}>
              8 min • Pure gentle down-training
            </Text>
          </Pressable>
        </View>

        {/* 1-TAP DAILY CHECK-IN CARD */}
        <Card tone="soft" style={styles.checkInCard}>
          <View style={styles.checkInRow}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.checkInTitle, { color: theme.colors.text }]}>
                {todayCheckIn ? 'Today’s Check-In Logged' : 'Daily 30-Second Check-In'}
              </Text>
              <Text style={[styles.checkInSub, { color: theme.colors.textSecondary }]}>
                {todayCheckIn
                  ? `Pelvic ${todayCheckIn.pelvicPain}/10 • Buttock ${todayCheckIn.buttockPain}/10 • Walk ${todayCheckIn.walkMinutes}m`
                  : 'Track pelvic comfort, post-ejaculation ache, libido & walking.'}
              </Text>
            </View>
            <AppButton
              label="Log Daily Check-In"
              variant={todayCheckIn ? 'secondary' : 'primary'}
              size="sm"
              onPress={() => openCheckInModal()}
            />
          </View>
        </Card>

        {/* PHASE 2+ BRISK WALK CIRCULATION PROMPT */}
        {effectivePhase >= 2 && (
          <Card tone="surface" style={styles.walkCard}>
            <View style={styles.checkInRow}>
              <Ionicons name="walk-outline" size={24} color={theme.colors.primary} />
              <View style={{ flex: 1, marginLeft: 10 }}>
                <Text style={[styles.walkTitle, { color: theme.colors.text }]}>
                  Daily Circulation Habit
                </Text>
                <Text style={[styles.checkInSub, { color: theme.colors.textMuted }]}>
                  Target: 20–30 min brisk walk today • Logged: {todayCheckIn?.walkMinutes ?? 0} min
                </Text>
              </View>
              <Pressable onPress={() => openCheckInModal()}>
                <Text style={{ color: theme.colors.primary, fontWeight: '700', fontSize: 13 }}>
                  Update
                </Text>
              </Pressable>
            </View>
          </Card>
        )}

        {/* Safety reminder */}
        <View style={[styles.safetyBanner, { borderColor: theme.colors.border }]}>
          <Ionicons name="shield-checkmark-outline" size={16} color={theme.colors.textMuted} />
          <Text style={[styles.safetyText, { color: theme.colors.textMuted }]}>
            {effectivePhase === 1
              ? 'Month 1 Rule: Zero Kegel squeezing. Focus 100% on calm lengthening & exhale release.'
              : '100% private & offline. Stop any stretch if sharp pain occurs and tap Gentle Mode.'}
          </Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 18, paddingBottom: 32 },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  greeting: { fontSize: 11, fontWeight: '700', letterSpacing: 1.1 },
  title: { fontSize: 28, fontWeight: '800', letterSpacing: -0.5, marginTop: 2 },
  streakPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
  },
  streakText: { fontSize: 13, fontWeight: '700' },
  badgeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 14 },
  flareCard: { marginBottom: 16 },
  flareTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  flareIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  flareTitle: { fontSize: 16, fontWeight: '700' },
  flareBody: { fontSize: 13, marginTop: 2, lineHeight: 18 },
  heroCard: { marginBottom: 18 },
  heroHeader: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  heroLabel: { fontSize: 12, fontWeight: '700', letterSpacing: 0.3 },
  heroTitle: { fontSize: 20, fontWeight: '800', marginTop: 2 },
  heroSub: { fontSize: 13, marginTop: 3 },
  durationTag: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 14,
    alignItems: 'center',
    minWidth: 52,
  },
  durationNum: { fontSize: 20, fontWeight: '800', lineHeight: 22 },
  durationUnit: { fontSize: 10, fontWeight: '700' },
  pausedNote: { fontSize: 12, fontWeight: '600', marginBottom: 10, lineHeight: 17 },
  sectionTitle: { fontSize: 17, fontWeight: '700', marginBottom: 10 },
  chipGrid: { flexDirection: 'row', gap: 12, marginBottom: 16 },
  quickTile: {
    flex: 1,
    padding: 14,
    borderWidth: 1,
  },
  tileIcon: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  tileTitle: { fontSize: 14, fontWeight: '700', marginBottom: 4 },
  tileMeta: { fontSize: 12, lineHeight: 16 },
  checkInCard: { marginBottom: 12 },
  checkInRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  checkInTitle: { fontSize: 15, fontWeight: '700' },
  checkInSub: { fontSize: 12, marginTop: 3, lineHeight: 17 },
  walkCard: { marginBottom: 12, paddingVertical: 14 },
  walkTitle: { fontSize: 14, fontWeight: '700' },
  safetyBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderTopWidth: 1,
    marginTop: 6,
  },
  safetyText: { flex: 1, fontSize: 12, lineHeight: 17 },
});
