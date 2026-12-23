import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../theme/ThemeContext';
import { EXERCISE_CATEGORIES, EXERCISE_LIST } from '../data/exercises';
import { Exercise } from '../types';
import { Badge, Card } from '../components/ui';
import { ExerciseAnimator } from '../components/ExerciseAnimator';
import {
  buildExerciseSpeechSegments,
  speakGuideSequence,
  stopSpeech,
} from '../services/audioService';

export const LibraryScreen: React.FC = () => {
  const { theme } = useTheme();
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<(typeof EXERCISE_CATEGORIES)[number]>('All');
  const [selected, setSelected] = useState<Exercise | null>(null);
  const [previewSide, setPreviewSide] = useState<'left' | 'right'>('left');
  const [speakingSection, setSpeakingSection] = useState<'all' | 'howto' | 'avoid' | null>(null);

  const stopReading = useCallback(() => {
    stopSpeech();
    setSpeakingSection(null);
  }, []);

  const toggleRead = useCallback(
    (exercise: Exercise, section: 'all' | 'howto' | 'avoid') => {
      if (speakingSection === section) {
        stopReading();
        return;
      }
      setSpeakingSection(section);
      const segments = buildExerciseSpeechSegments(exercise, section);
      speakGuideSequence(segments, {
        onDone: () => setSpeakingSection(null),
        onStopped: () => setSpeakingSection(null),
      });
    },
    [speakingSection, stopReading]
  );

  // Stop narration when closing detail modal or leaving Library tab
  useEffect(() => {
    if (!selected) {
      stopReading();
    }
  }, [selected, stopReading]);

  useEffect(() => {
    return () => {
      stopSpeech();
    };
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return EXERCISE_LIST.filter((ex) => {
      if (category !== 'All' && ex.category !== category) return false;
      if (!q) return true;
      return (
        ex.name.toLowerCase().includes(q) ||
        ex.cueShort.toLowerCase().includes(q) ||
        ex.targetAreas.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [query, category]);

  return (
    <SafeAreaView edges={['top']} style={[styles.safe, { backgroundColor: theme.colors.background }]}>
      <View style={styles.header}>
        <Text style={[styles.kicker, { color: theme.colors.textMuted }]}>
          OFFLINE VECTOR LIBRARY
        </Text>
        <Text style={[styles.title, { color: theme.colors.text }]}>Exercise Library</Text>

        <View
          style={[
            styles.searchBox,
            {
              backgroundColor: theme.colors.surface,
              borderColor: theme.colors.border,
              borderRadius: theme.radius.full,
            },
          ]}
        >
          <Ionicons name="search" size={18} color={theme.colors.textMuted} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search stretches, muscles, breathing..."
            placeholderTextColor={theme.colors.textMuted}
            style={[styles.searchInput, { color: theme.colors.text }]}
          />
          {query.length > 0 && (
            <Pressable onPress={() => setQuery('')}>
              <Ionicons name="close-circle" size={18} color={theme.colors.textMuted} />
            </Pressable>
          )}
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterRow}
        >
          {EXERCISE_CATEGORIES.map((cat) => {
            const active = category === cat;
            return (
              <Pressable
                key={cat}
                onPress={() => setCategory(cat)}
                style={[
                  styles.filterChip,
                  {
                    backgroundColor: active ? theme.colors.primary : theme.colors.surface,
                    borderColor: active ? theme.colors.primary : theme.colors.border,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.filterText,
                    { color: active ? theme.colors.textOnPrimary : theme.colors.textSecondary },
                  ]}
                >
                  {cat}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      <ScrollView contentContainerStyle={styles.list} showsVerticalScrollIndicator={false}>
        {filtered.map((ex) => (
          <Pressable
            key={ex.id}
            onPress={() => {
              setPreviewSide('left');
              setSelected(ex);
            }}
            style={({ pressed }) => [{ opacity: pressed ? 0.84 : 1, marginBottom: 10 }]}
          >
            <Card tone="surface" style={styles.itemCard}>
              <View style={styles.itemRow}>
                <View
                  style={[
                    styles.catIcon,
                    {
                      backgroundColor:
                        ex.category === 'Relaxation'
                          ? theme.colors.surfaceSage
                          : ex.category === 'Mobility'
                          ? theme.colors.accentSoft
                          : theme.colors.surfaceSoft,
                    },
                  ]}
                >
                  <Ionicons
                    name={
                      ex.category === 'Relaxation'
                        ? 'leaf-outline'
                        : ex.category === 'Mobility'
                        ? 'body-outline'
                        : ex.category === 'Core'
                        ? 'fitness-outline'
                        : 'sync-outline'
                    }
                    size={22}
                    color={theme.colors.primary}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.itemName, { color: theme.colors.text }]}>{ex.name}</Text>
                  <Text style={[styles.itemCue, { color: theme.colors.textSecondary }]} numberOfLines={2}>
                    {ex.cueShort}
                  </Text>
                  <View style={styles.tagsRow}>
                    <Badge label={ex.category} tone="sage" />
                    <Badge label={`P${ex.phases.join('/P')}`} tone="muted" />
                    {ex.unilateral && <Badge label="L/R" tone="accent" />}
                  </View>
                </View>
                <Ionicons name="play-circle" size={26} color={theme.colors.primary} />
              </View>
            </Card>
          </Pressable>
        ))}

        {filtered.length === 0 && (
          <Text style={[styles.empty, { color: theme.colors.textMuted }]}>
            No exercises match “{query}”.
          </Text>
        )}
      </ScrollView>

      {/* Exercise Detail & Live Looping Animation Modal */}
      <Modal
        visible={selected !== null}
        animationType="slide"
        onRequestClose={() => setSelected(null)}
      >
        {selected && (
          <SafeAreaView edges={['top', 'bottom']} style={[styles.modalSafe, { backgroundColor: theme.colors.background }]}>
            <View style={styles.modalHeader}>
              <Pressable
                onPress={() => setSelected(null)}
                style={[styles.closeBtn, { backgroundColor: theme.colors.surfaceSoft }]}
              >
                <Ionicons name="close" size={22} color={theme.colors.text} />
              </Pressable>
              <Text style={[styles.modalTitle, { color: theme.colors.text }]} numberOfLines={1}>
                {selected.shortName}
              </Text>
              <View style={{ width: 40 }} />
            </View>

            <ScrollView contentContainerStyle={styles.modalScroll} showsVerticalScrollIndicator={false}>
              <View style={styles.tagsRow}>
                <Badge label={selected.category} tone="primary" />
                <Badge label={`Phases ${selected.phases.join(', ')}`} tone="sage" />
                {selected.unilateral && <Badge label="Unilateral L/R" tone="accent" />}
              </View>
              <Text style={[styles.detailName, { color: theme.colors.text }]}>{selected.name}</Text>

              <Pressable
                onPress={() => toggleRead(selected, 'all')}
                style={[
                  styles.listenBtn,
                  {
                    backgroundColor:
                      speakingSection === 'all' ? theme.colors.flare : theme.colors.primary,
                  },
                ]}
              >
                <Ionicons
                  name={speakingSection === 'all' ? 'stop-circle-outline' : 'volume-high-outline'}
                  size={20}
                  color={
                    speakingSection === 'all' ? '#FFFFFF' : theme.colors.textOnPrimary
                  }
                />
                <Text
                  style={[
                    styles.listenBtnText,
                    {
                      color:
                        speakingSection === 'all' ? '#FFFFFF' : theme.colors.textOnPrimary,
                    },
                  ]}
                >
                  {speakingSection === 'all'
                    ? 'Stop Reading Guide'
                    : 'Listen to Full Guide (Audio TTS)'}
                </Text>
              </Pressable>

              {selected.unilateral && (
                <View style={styles.sideToggleRow}>
                  {(['left', 'right'] as const).map((s) => {
                    const active = previewSide === s;
                    return (
                      <Pressable
                        key={s}
                        onPress={() => setPreviewSide(s)}
                        style={[
                          styles.sideToggleBtn,
                          {
                            backgroundColor: active
                              ? s === 'left'
                                ? theme.colors.primary
                                : theme.colors.accent
                              : theme.colors.surface,
                            borderColor: active
                              ? s === 'left'
                                ? theme.colors.primary
                                : theme.colors.accent
                              : theme.colors.border,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.sideToggleText,
                            {
                              color: active
                                ? s === 'left'
                                  ? theme.colors.textOnPrimary
                                  : '#1E2923'
                                : theme.colors.textSecondary,
                            },
                          ]}
                        >
                          {s === 'left' ? 'Preview Left Side' : 'Preview Right Side'}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              )}

              <ExerciseAnimator
                poseId={selected.id}
                side={selected.unilateral ? previewSide : 'both'}
                isPlaying={true}
                inhaleSec={selected.breathPattern.inhaleSec}
                exhaleSec={selected.breathPattern.exhaleSec}
                repCycleSec={selected.repCycleSec}
                repPhaseSplit={selected.repPhaseSplit}
                animationMode={selected.animationMode}
                height={224}
              />

              <View
                style={[
                  styles.tipBox,
                  { backgroundColor: theme.colors.surfaceSage, borderRadius: theme.radius.lg },
                ]}
              >
                <View style={styles.tipHeaderRow}>
                  <Text style={[styles.tipHeading, { color: theme.colors.text, marginBottom: 0 }]}>
                    How To (Step-by-Step)
                  </Text>
                  <Pressable
                    onPress={() => toggleRead(selected, 'howto')}
                    style={[
                      styles.miniListenBtn,
                      {
                        backgroundColor:
                          speakingSection === 'howto'
                            ? theme.colors.flare
                            : theme.colors.surface,
                      },
                    ]}
                  >
                    <Ionicons
                      name={speakingSection === 'howto' ? 'stop' : 'volume-high'}
                      size={14}
                      color={
                        speakingSection === 'howto' ? '#FFFFFF' : theme.colors.primary
                      }
                    />
                    <Text
                      style={[
                        styles.miniListenText,
                        {
                          color:
                            speakingSection === 'howto' ? '#FFFFFF' : theme.colors.primary,
                        },
                      ]}
                    >
                      {speakingSection === 'howto' ? 'Stop' : 'Listen'}
                    </Text>
                  </Pressable>
                </View>
                {selected.howTo.map((step, i) => (
                  <Text key={i} style={[styles.tipLine, { color: theme.colors.text }]}>
                    {i + 1}. {step}
                  </Text>
                ))}
              </View>

              <View
                style={[
                  styles.tipBox,
                  { backgroundColor: theme.colors.flareSoft, borderRadius: theme.radius.lg },
                ]}
              >
                <View style={styles.tipHeaderRow}>
                  <Text style={[styles.tipHeading, { color: theme.colors.text, marginBottom: 0 }]}>
                    What to Avoid
                  </Text>
                  <Pressable
                    onPress={() => toggleRead(selected, 'avoid')}
                    style={[
                      styles.miniListenBtn,
                      {
                        backgroundColor:
                          speakingSection === 'avoid'
                            ? theme.colors.flare
                            : theme.colors.surface,
                      },
                    ]}
                  >
                    <Ionicons
                      name={speakingSection === 'avoid' ? 'stop' : 'volume-high'}
                      size={14}
                      color={
                        speakingSection === 'avoid' ? '#FFFFFF' : theme.colors.flare
                      }
                    />
                    <Text
                      style={[
                        styles.miniListenText,
                        {
                          color:
                            speakingSection === 'avoid' ? '#FFFFFF' : theme.colors.flare,
                        },
                      ]}
                    >
                      {speakingSection === 'avoid' ? 'Stop' : 'Listen'}
                    </Text>
                  </Pressable>
                </View>
                {selected.avoid.map((item, i) => (
                  <Text key={i} style={[styles.tipLine, { color: theme.colors.text }]}>
                    • {item}
                  </Text>
                ))}
              </View>

              <Card tone="surface">
                <Text style={[styles.tipHeading, { color: theme.colors.text }]}>
                  Default Prescription
                </Text>
                <Text style={[styles.tipLine, { color: theme.colors.textSecondary }]}>
                  Sets: {selected.defaultSets} •{' '}
                  {selected.defaultDurationSec
                    ? `Hold ${selected.defaultDurationSec}s`
                    : `${selected.defaultReps} slow reps`}{' '}
                  • Rest {selected.defaultRestSec}s
                </Text>
                <Text style={[styles.tipLine, { color: theme.colors.textSecondary }]}>
                  Breath: {selected.breathPattern.inhaleSec}s inhale /{' '}
                  {selected.breathPattern.exhaleSec}s exhale
                </Text>
                <Text style={[styles.tipLine, { color: theme.colors.textSecondary }]}>
                  Props: {selected.props.join(', ') || 'None'}
                </Text>
              </Card>
            </ScrollView>
          </SafeAreaView>
        )}
      </Modal>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1 },
  header: { paddingHorizontal: 18, paddingTop: 18, paddingBottom: 8 },
  kicker: { fontSize: 11, fontWeight: '700', letterSpacing: 1.1 },
  title: { fontSize: 28, fontWeight: '800', letterSpacing: -0.5, marginTop: 2, marginBottom: 12 },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    paddingHorizontal: 14,
    height: 44,
    gap: 8,
    marginBottom: 12,
  },
  searchInput: { flex: 1, fontSize: 14 },
  filterRow: { gap: 8, paddingBottom: 4 },
  filterChip: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
  },
  filterText: { fontSize: 13, fontWeight: '700' },
  list: { paddingHorizontal: 18, paddingTop: 8, paddingBottom: 30 },
  itemCard: { padding: 14 },
  itemRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  catIcon: {
    width: 46,
    height: 46,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemName: { fontSize: 15, fontWeight: '700' },
  itemCue: { fontSize: 12, lineHeight: 17, marginTop: 2, marginBottom: 6 },
  tagsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  empty: { textAlign: 'center', padding: 30, fontSize: 14 },
  modalSafe: { flex: 1 },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  closeBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalTitle: { fontSize: 17, fontWeight: '700', flex: 1, textAlign: 'center' },
  modalScroll: { padding: 18, paddingBottom: 36, gap: 14 },
  detailName: { fontSize: 22, fontWeight: '800', marginTop: 2 },
  sideToggleRow: { flexDirection: 'row', gap: 10 },
  sideToggleBtn: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 999,
    borderWidth: 1,
    alignItems: 'center',
  },
  sideToggleText: { fontSize: 12, fontWeight: '700' },
  listenBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 12,
    paddingHorizontal: 18,
    borderRadius: 999,
  },
  listenBtnText: { fontSize: 14, fontWeight: '700' },
  tipBox: { padding: 16 },
  tipHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
    gap: 10,
  },
  miniListenBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  miniListenText: { fontSize: 11, fontWeight: '700' },
  tipHeading: { fontSize: 15, fontWeight: '700', marginBottom: 8 },
  tipLine: { fontSize: 14, lineHeight: 21, marginBottom: 6 },
});
