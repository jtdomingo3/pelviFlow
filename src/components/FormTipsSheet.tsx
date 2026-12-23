import React, { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../theme/ThemeContext';
import { Exercise } from '../types';
import { Badge } from './ui';
import {
  buildExerciseSpeechSegments,
  speakGuideSequence,
  stopSpeech,
} from '../services/audioService';

interface FormTipsSheetProps {
  visible: boolean;
  exercise: Exercise | null;
  onClose: () => void;
}

export const FormTipsSheet: React.FC<FormTipsSheetProps> = ({ visible, exercise, onClose }) => {
  const { theme } = useTheme();
  const [speaking, setSpeaking] = useState(false);

  useEffect(() => {
    if (!visible) {
      stopSpeech();
      setSpeaking(false);
    }
  }, [visible]);

  useEffect(() => {
    return () => {
      stopSpeech();
    };
  }, []);

  if (!exercise) return null;

  const toggleListen = () => {
    if (speaking) {
      stopSpeech();
      setSpeaking(false);
      return;
    }
    setSpeaking(true);
    speakGuideSequence(buildExerciseSpeechSegments(exercise, 'all'), {
      onDone: () => setSpeaking(false),
      onStopped: () => setSpeaking(false),
    });
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <Pressable
        style={[styles.backdrop, { backgroundColor: theme.colors.overlay }]}
        onPress={onClose}
      >
        <Pressable
          style={[
            styles.sheet,
            {
              backgroundColor: theme.colors.background,
              borderTopLeftRadius: theme.radius.xl,
              borderTopRightRadius: theme.radius.xl,
            },
          ]}
          onPress={() => {}}
        >
          <View style={styles.handleRow}>
            <View style={[styles.handle, { backgroundColor: theme.colors.borderStrong }]} />
          </View>
          <View style={styles.header}>
            <View style={{ flex: 1, paddingRight: 10 }}>
              <Badge label={exercise.category} tone="sage" />
              <Text style={[styles.title, { color: theme.colors.text, marginTop: 8 }]}>
                {exercise.name}
              </Text>
              <Pressable
                onPress={toggleListen}
                style={[
                  styles.listenChip,
                  {
                    backgroundColor: speaking ? theme.colors.flare : theme.colors.primary,
                  },
                ]}
              >
                <Ionicons
                  name={speaking ? 'stop-circle-outline' : 'volume-high-outline'}
                  size={15}
                  color={speaking ? '#FFFFFF' : theme.colors.textOnPrimary}
                />
                <Text
                  style={[
                    styles.listenChipText,
                    { color: speaking ? '#FFFFFF' : theme.colors.textOnPrimary },
                  ]}
                >
                  {speaking ? 'Stop Reading' : 'Read Aloud'}
                </Text>
              </Pressable>
            </View>
            <Pressable onPress={onClose} hitSlop={10}>
              <Ionicons name="close-circle" size={28} color={theme.colors.textMuted} />
            </Pressable>
          </View>

          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 28 }}>
            <View
              style={[
                styles.section,
                { backgroundColor: theme.colors.surfaceSage, borderRadius: theme.radius.md },
              ]}
            >
              <View style={styles.sectionHeader}>
                <Ionicons name="checkmark-circle" size={18} color={theme.colors.success} />
                <Text style={[styles.sectionTitle, { color: theme.colors.text }]}>How To (Do)</Text>
              </View>
              {exercise.howTo.map((step, i) => (
                <Text key={i} style={[styles.itemText, { color: theme.colors.text }]}>
                  {i + 1}. {step}
                </Text>
              ))}
            </View>

            <View
              style={[
                styles.section,
                { backgroundColor: theme.colors.flareSoft, borderRadius: theme.radius.md },
              ]}
            >
              <View style={styles.sectionHeader}>
                <Ionicons name="alert-circle" size={18} color={theme.colors.flare} />
                <Text style={[styles.sectionTitle, { color: theme.colors.text }]}>What to Avoid</Text>
              </View>
              {exercise.avoid.map((mistake, i) => (
                <Text key={i} style={[styles.itemText, { color: theme.colors.text }]}>
                  • {mistake}
                </Text>
              ))}
            </View>

            <View
              style={[
                styles.section,
                {
                  backgroundColor: theme.colors.surface,
                  borderColor: theme.colors.border,
                  borderWidth: 1,
                  borderRadius: theme.radius.md,
                },
              ]}
            >
              <Text style={[styles.sectionTitle, { color: theme.colors.text, marginBottom: 6 }]}>
                Breath & Props
              </Text>
              <Text style={[styles.itemText, { color: theme.colors.textSecondary }]}>
                Breath cadence: {exercise.breathPattern.inhaleSec}s inhale /{' '}
                {exercise.breathPattern.exhaleSec}s exhale
              </Text>
              <Text style={[styles.itemText, { color: theme.colors.textSecondary }]}>
                Suggested props:{' '}
                {exercise.props.length > 0 ? exercise.props.join(', ') : 'None (bodyweight)'}
              </Text>
            </View>
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end' },
  sheet: { maxHeight: '82%', paddingHorizontal: 20, paddingTop: 10 },
  handleRow: { alignItems: 'center', marginBottom: 8 },
  handle: { width: 44, height: 4, borderRadius: 2 },
  header: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: 14 },
  title: { fontSize: 20, fontWeight: '700' },
  listenChip: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    marginTop: 10,
  },
  listenChipText: { fontSize: 12, fontWeight: '700' },
  section: { padding: 14, marginBottom: 12 },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 8 },
  sectionTitle: { fontSize: 15, fontWeight: '700' },
  itemText: { fontSize: 14, lineHeight: 20, marginBottom: 6 },
});
