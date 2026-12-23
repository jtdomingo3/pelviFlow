import React, { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  interpolate,
  useAnimatedProps,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import Svg, {
  Circle,
  Ellipse,
  G,
  Line,
  Path,
  Polygon,
  Rect,
} from 'react-native-svg';
import { EXERCISE_POSES } from './exercisePoses';
import { useTheme } from '../theme/ThemeContext';
import { PoseId } from '../types';

const AnimatedCircle = Animated.createAnimatedComponent(Circle);
const AnimatedLine = Animated.createAnimatedComponent(Line);
const AnimatedPath = Animated.createAnimatedComponent(Path);
const AnimatedEllipse = Animated.createAnimatedComponent(Ellipse);
const AnimatedRect = Animated.createAnimatedComponent(Rect);

export interface ExerciseAnimatorProps {
  poseId: PoseId;
  side?: 'both' | 'left' | 'right';
  isPlaying?: boolean;
  inhaleSec?: number;
  exhaleSec?: number;
  repCycleSec?: number;
  repPhaseSplit?: number;
  animationMode?: 'hold' | 'rep' | 'breath_drop';
  height?: number;
  showCaption?: boolean;
  showHalo?: boolean;
  compact?: boolean;
}

const lerp = (a: number, b: number, t: number) => {
  'worklet';
  return a + (b - a) * t;
};

/**
 * Modular 60 FPS articulated 2D vector human figure driven by react-native-reanimated.
 * Renders props (yoga mat, pillows, bolster, chair, rolled towel), directional flow arrows,
 * pelvic floor elevator meter / release arc, synchronized Breathing Pacer Halo,
 * and unilateral LEFT / RIGHT mirror flip.
 */
export const ExerciseAnimator: React.FC<ExerciseAnimatorProps> = ({
  poseId,
  side = 'both',
  isPlaying = true,
  inhaleSec = 4,
  exhaleSec = 6,
  repCycleSec = 8,
  repPhaseSplit = 0.5,
  animationMode = 'hold',
  height = 220,
  showCaption = true,
  showHalo = true,
  compact = false,
}) => {
  const { theme } = useTheme();
  const config = EXERCISE_POSES[poseId];
  const { poseA, poseB } = config;
  const indicatorCenter = config.pelvicIndicatorCenter ?? poseA.hip;

  // Motion progress: 0 = Pose A (inhale / lift / position A), 1 = Pose B (exhale / full release / position B)
  const motion = useSharedValue(0);
  const breathPulse = useSharedValue(0);
  const arrowDrift = useSharedValue(0);

  useEffect(() => {
    cancelAnimation(motion);
    cancelAnimation(breathPulse);
    cancelAnimation(arrowDrift);

    if (!isPlaying) {
      return;
    }

    const durA =
      animationMode === 'hold'
        ? Math.max(1.5, inhaleSec) * 1000
        : Math.max(0.8, repCycleSec * repPhaseSplit) * 1000;
    const durB =
      animationMode === 'hold'
        ? Math.max(1.5, exhaleSec) * 1000
        : Math.max(1.2, repCycleSec * (1 - repPhaseSplit)) * 1000;

    // Align animation start directly with BreathPacer (Inhale 0 -> 1 -> Exhale)
    // and getRepState (Phase A: lift/release durA -> Phase B: drop/return durB).
    motion.value = 1;
    motion.value = withRepeat(
      withSequence(
        withTiming(0, { duration: durA, easing: Easing.inOut(Easing.sin) }),
        withTiming(1, { duration: durB, easing: Easing.inOut(Easing.sin) })
      ),
      -1,
      false
    );

    breathPulse.value = 0;
    breathPulse.value = withRepeat(
      withSequence(
        withTiming(1, { duration: Math.max(1.5, inhaleSec) * 1000, easing: Easing.inOut(Easing.sin) }),
        withTiming(0, { duration: Math.max(1.5, exhaleSec) * 1000, easing: Easing.inOut(Easing.sin) })
      ),
      -1,
      false
    );

    arrowDrift.value = 0;
    arrowDrift.value = withRepeat(
      withTiming(1, { duration: 1800, easing: Easing.inOut(Easing.quad) }),
      -1,
      true
    );

    return () => {
      cancelAnimation(motion);
      cancelAnimation(breathPulse);
      cancelAnimation(arrowDrift);
    };
  }, [isPlaying, poseId, inhaleSec, exhaleSec, repCycleSec, repPhaseSplit, animationMode, motion, breathPulse, arrowDrift]);

  // Breathing Pacer Halo
  const haloProps = useAnimatedProps(() => ({
    r: interpolate(breathPulse.value, [0, 1], [config.haloBaseRadius * 0.72, config.haloBaseRadius * 1.48]),
    opacity: interpolate(breathPulse.value, [0, 1], [theme.isDark ? 0.24 : 0.16, theme.isDark ? 0.5 : 0.42]),
  }));

  const haloOuterProps = useAnimatedProps(() => ({
    r: interpolate(breathPulse.value, [0, 1], [config.haloBaseRadius * 1.0, config.haloBaseRadius * 1.88]),
    opacity: interpolate(breathPulse.value, [0, 1], [theme.isDark ? 0.1 : 0.06, theme.isDark ? 0.24 : 0.18]),
  }));

  // Concentric pulse ripple ring (distinct visual for Quick Pulses with Full Reset)
  const pulseWaveProps = useAnimatedProps(() => ({
    r: interpolate(motion.value, [0, 0.35, 1], [10, 26, 38]),
    opacity: interpolate(motion.value, [0, 0.35, 1], [0.85, 0.45, 0.0]),
  }));

  // Head
  const headProps = useAnimatedProps(() => ({
    cx: lerp(poseA.head.x, poseB.head.x, motion.value),
    cy: lerp(poseA.head.y, poseB.head.y, motion.value),
  }));

  // Torso curve (neck -> spineMid -> hip)
  const torsoProps = useAnimatedProps(() => {
    const sx = lerp(poseA.shoulder.x, poseB.shoulder.x, motion.value);
    const sy = lerp(poseA.shoulder.y, poseB.shoulder.y, motion.value);
    const mx = lerp(poseA.spineMid.x, poseB.spineMid.x, motion.value);
    const my = lerp(poseA.spineMid.y, poseB.spineMid.y, motion.value);
    const hx = lerp(poseA.hip.x, poseB.hip.x, motion.value);
    const hy = lerp(poseA.hip.y, poseB.hip.y, motion.value);
    return { d: `M ${sx} ${sy} Q ${mx} ${my} ${hx} ${hy}` };
  });

  // Neck connector
  const neckProps = useAnimatedProps(() => ({
    x1: lerp(poseA.head.x, poseB.head.x, motion.value),
    y1: lerp(poseA.head.y, poseB.head.y, motion.value),
    x2: lerp(poseA.shoulder.x, poseB.shoulder.x, motion.value),
    y2: lerp(poseA.shoulder.y, poseB.shoulder.y, motion.value),
  }));

  // Belly breathing expansion ellipse
  const bellyProps = useAnimatedProps(() => ({
    cx: lerp(poseA.bellyCenter.x, poseB.bellyCenter.x, motion.value),
    cy: lerp(poseA.bellyCenter.y, poseB.bellyCenter.y, motion.value),
    rx: lerp(poseA.bellyRadius * 1.15, poseB.bellyRadius * 1.15, motion.value),
    ry: lerp(poseA.bellyRadius * 0.72, poseB.bellyRadius * 0.72, motion.value),
    opacity: interpolate(motion.value, [0, 1], [theme.isDark ? 0.36 : 0.28, theme.isDark ? 0.2 : 0.14]),
  }));

  // Back Arm
  const backUpperArmProps = useAnimatedProps(() => ({
    x1: lerp(poseA.shoulder.x, poseB.shoulder.x, motion.value),
    y1: lerp(poseA.shoulder.y, poseB.shoulder.y, motion.value),
    x2: lerp(poseA.backElbow.x, poseB.backElbow.x, motion.value),
    y2: lerp(poseA.backElbow.y, poseB.backElbow.y, motion.value),
  }));
  const backLowerArmProps = useAnimatedProps(() => ({
    x1: lerp(poseA.backElbow.x, poseB.backElbow.x, motion.value),
    y1: lerp(poseA.backElbow.y, poseB.backElbow.y, motion.value),
    x2: lerp(poseA.backHand.x, poseB.backHand.x, motion.value),
    y2: lerp(poseA.backHand.y, poseB.backHand.y, motion.value),
  }));

  // Front Arm
  const frontUpperArmProps = useAnimatedProps(() => ({
    x1: lerp(poseA.shoulder.x, poseB.shoulder.x, motion.value),
    y1: lerp(poseA.shoulder.y, poseB.shoulder.y, motion.value),
    x2: lerp(poseA.frontElbow.x, poseB.frontElbow.x, motion.value),
    y2: lerp(poseA.frontElbow.y, poseB.frontElbow.y, motion.value),
  }));
  const frontLowerArmProps = useAnimatedProps(() => ({
    x1: lerp(poseA.frontElbow.x, poseB.frontElbow.x, motion.value),
    y1: lerp(poseA.frontElbow.y, poseB.frontElbow.y, motion.value),
    x2: lerp(poseA.frontHand.x, poseB.frontHand.x, motion.value),
    y2: lerp(poseA.frontHand.y, poseB.frontHand.y, motion.value),
  }));

  // Back Leg
  const backThighProps = useAnimatedProps(() => ({
    x1: lerp(poseA.hip.x, poseB.hip.x, motion.value),
    y1: lerp(poseA.hip.y, poseB.hip.y, motion.value),
    x2: lerp(poseA.backKnee.x, poseB.backKnee.x, motion.value),
    y2: lerp(poseA.backKnee.y, poseB.backKnee.y, motion.value),
  }));
  const backShinProps = useAnimatedProps(() => ({
    x1: lerp(poseA.backKnee.x, poseB.backKnee.x, motion.value),
    y1: lerp(poseA.backKnee.y, poseB.backKnee.y, motion.value),
    x2: lerp(poseA.backAnkle.x, poseB.backAnkle.x, motion.value),
    y2: lerp(poseA.backAnkle.y, poseB.backAnkle.y, motion.value),
  }));

  // Front Leg
  const frontThighProps = useAnimatedProps(() => ({
    x1: lerp(poseA.hip.x, poseB.hip.x, motion.value),
    y1: lerp(poseA.hip.y, poseB.hip.y, motion.value),
    x2: lerp(poseA.frontKnee.x, poseB.frontKnee.x, motion.value),
    y2: lerp(poseA.frontKnee.y, poseB.frontKnee.y, motion.value),
  }));
  const frontShinProps = useAnimatedProps(() => ({
    x1: lerp(poseA.frontKnee.x, poseB.frontKnee.x, motion.value),
    y1: lerp(poseA.frontKnee.y, poseB.frontKnee.y, motion.value),
    x2: lerp(poseA.frontAnkle.x, poseB.frontAnkle.x, motion.value),
    y2: lerp(poseA.frontAnkle.y, poseB.frontAnkle.y, motion.value),
  }));

  // Joint accents (hips & knees dots for anatomical clarity)
  const hipDotProps = useAnimatedProps(() => ({
    cx: lerp(poseA.hip.x, poseB.hip.x, motion.value),
    cy: lerp(poseA.hip.y, poseB.hip.y, motion.value),
  }));

  // Pelvic Floor Release / Lift Indicator Arc (tracks hip delta cleanly)
  const pelvicArcProps = useAnimatedProps(() => {
    const offY = lerp(poseA.pelvicArcOffsetY, poseB.pelvicArcOffsetY, motion.value);
    const dx = lerp(poseA.hip.x, poseB.hip.x, motion.value) - poseA.hip.x;
    const dy = lerp(poseA.hip.y, poseB.hip.y, motion.value) - poseA.hip.y;
    const cx = indicatorCenter.x + dx;
    const cy = indicatorCenter.y + dy;
    const width = 26 + Math.max(0, offY) * 0.65;
    return {
      d: `M ${cx - width} ${cy} Q ${cx} ${cy + offY * 1.6} ${cx + width} ${cy}`,
      strokeWidth: 3.5,
      opacity: 0.95,
    };
  });

  // Animated Arrow opacity drift
  const arrowOpacityProps = useAnimatedProps(() => ({
    opacity: interpolate(arrowDrift.value, [0, 1], [0.42, 0.98]),
  }));

  // Elevator meter dot (for Reverse Kegels / 1:3 Elevators / Quick Pulses)
  const elevatorDotProps = useAnimatedProps(() => {
    const offY = lerp(poseA.pelvicArcOffsetY, poseB.pelvicArcOffsetY, motion.value);
    // map -12 (gentle 40% lift) -> y=56, 14 (full open drop) -> y=148
    const y = interpolate(offY, [-12, 0, 14], [58, 98, 142]);
    return { cy: y };
  });

  const elevatorFillProps = useAnimatedProps(() => {
    const offY = lerp(poseA.pelvicArcOffsetY, poseB.pelvicArcOffsetY, motion.value);
    const y = interpolate(offY, [-12, 0, 14], [58, 98, 142]);
    return { y, height: Math.max(6, 148 - y) };
  });

  const shouldMirror = side === 'right' && config.layout === 'side';
  const showSideBadge = side === 'left' || side === 'right';

  return (
    <View
      style={[
        styles.wrapper,
        {
          backgroundColor: theme.colors.surfaceSoft,
          borderColor: theme.colors.border,
          borderRadius: theme.radius.lg,
          paddingVertical: compact ? 6 : 10,
        },
      ]}
    >
      {showSideBadge && (
        <View
          style={[
            styles.sideBadge,
            {
              backgroundColor: side === 'left' ? theme.colors.primary : theme.colors.accent,
            },
          ]}
        >
          <Text
            style={[
              styles.sideBadgeText,
              {
                color: side === 'left' ? theme.colors.textOnPrimary : '#1E2923',
              },
            ]}
          >
            {side === 'left' ? 'LEFT SIDE' : 'RIGHT SIDE'}
          </Text>
        </View>
      )}

      <Svg width="100%" height={height} viewBox="0 0 320 205">
        {/* Soft background calm circle */}
        <Circle cx="160" cy="112" r="92" fill={theme.colors.surfaceSage} opacity={0.42} />

        {/* Subtle floor reference line */}
        <Line x1="20" y1="181" x2="300" y2="181" stroke={theme.colors.borderStrong} strokeWidth="1.5" />

        {/* Mirrored group for unilateral right-side stretches */}
        <G transform={shouldMirror ? 'translate(320, 0) scale(-1, 1)' : undefined}>
          {/* Yoga Mat */}
          {config.mat !== false && (
            <G>
              <Rect
                x="30"
                y="174"
                width="260"
                height="8"
                rx="4"
                fill={theme.colors.mat}
                stroke={theme.colors.matEdge}
                strokeWidth="1"
              />
            </G>
          )}

          {/* Support Pillows */}
          {config.pillows?.map((p, idx) => (
            <Rect
              key={`pillow-${idx}`}
              x={p.x}
              y={p.y}
              width={p.w}
              height={p.h}
              rx={p.rx ?? 8}
              fill={theme.colors.accentSoft}
              stroke={theme.colors.accent}
              strokeWidth="1.8"
            />
          ))}

          {/* Bolster */}
          {config.bolster && (
            <Ellipse
              cx={config.bolster.cx}
              cy={config.bolster.cy}
              rx={config.bolster.rx}
              ry={config.bolster.ry}
              fill={theme.colors.accentSoft}
              stroke={theme.colors.accent}
              strokeWidth="2"
            />
          )}

          {/* Rolled Towel (under heels for Deep Squat) */}
          {config.towel && (
            <Rect
              x={config.towel.x}
              y={config.towel.y}
              width={config.towel.w}
              height={config.towel.h}
              rx="5"
              fill={theme.colors.accentSoft}
              stroke={theme.colors.accent}
              strokeWidth="1.8"
            />
          )}

          {/* Chair Prop (for Supported Deep Squat) */}
          {config.chair && (
            <G stroke={theme.colors.textSecondary} strokeWidth="3.5" strokeLinecap="round">
              {/* Backrest */}
              <Line
                x1={config.chair.x}
                y1={config.chair.topY}
                x2={config.chair.x}
                y2={config.chair.y}
              />
              {/* Seat */}
              <Line
                x1={config.chair.x}
                y1={config.chair.seatY}
                x2={config.chair.x + config.chair.width}
                y2={config.chair.seatY}
              />
              {/* Front leg */}
              <Line
                x1={config.chair.x + config.chair.width - 4}
                y1={config.chair.seatY}
                x2={config.chair.x + config.chair.width - 4}
                y2={config.chair.y}
              />
              {/* Lower support brace */}
              <Line
                x1={config.chair.x}
                y1={config.chair.seatY + 26}
                x2={config.chair.x + config.chair.width - 4}
                y2={config.chair.seatY + 26}
                strokeWidth="2"
              />
            </G>
          )}

          {/* Subtle alignment / range guide lines */}
          {config.guideLines?.map((g, idx) => (
            <Line
              key={`guide-${idx}`}
              x1={g.x1}
              y1={g.y1}
              x2={g.x2}
              y2={g.y2}
              stroke={theme.isDark ? theme.colors.textSecondary : theme.colors.borderStrong}
              strokeWidth="1.6"
              strokeDasharray={g.dashed !== false ? '4 4' : undefined}
              opacity={0.78}
            />
          ))}

          {/* Symmetrical top-down body frame hints (Butterfly shoulders, hips & feet) */}
          {config.layout === 'symmetrical_supine' && (
            <G stroke={theme.colors.figureBody} strokeLinecap="round">
              <Line x1="138" y1="70" x2="182" y2="70" strokeWidth="14" />
              <Line x1="145" y1="126" x2="175" y2="126" strokeWidth="15" />
              <Ellipse cx="160" cy="171" rx="13" ry="6" fill={theme.colors.figureLimbBack} stroke="none" />
            </G>
          )}

          {/* Quick-Pulse concentric ripple cue */}
          {config.showPulseWaves && (
            <AnimatedCircle
              cx={indicatorCenter.x}
              cy={indicatorCenter.y}
              fill="none"
              stroke={theme.colors.accent}
              strokeWidth="2.2"
              animatedProps={pulseWaveProps}
            />
          )}

          {/* Breathing Pacer Halo */}
          {showHalo && (
            <G>
              <AnimatedCircle
                cx={config.haloCenter.x}
                cy={config.haloCenter.y}
                fill={theme.colors.accent}
                animatedProps={haloOuterProps}
              />
              <AnimatedCircle
                cx={config.haloCenter.x}
                cy={config.haloCenter.y}
                fill={theme.colors.surfaceSage}
                stroke={theme.colors.accent}
                strokeWidth="1.5"
                animatedProps={haloProps}
              />
            </G>
          )}

          {/* Belly Breathing Bulge */}
          <AnimatedEllipse
            fill={theme.colors.figureAccent}
            animatedProps={bellyProps}
          />

          {/* BACK LIMBS (slightly lighter for clean 2D depth) */}
          <AnimatedLine
            stroke={theme.colors.figureLimbBack}
            strokeWidth="11"
            strokeLinecap="round"
            animatedProps={backThighProps}
          />
          <AnimatedLine
            stroke={theme.colors.figureLimbBack}
            strokeWidth="9.5"
            strokeLinecap="round"
            animatedProps={backShinProps}
          />
          <AnimatedLine
            stroke={theme.colors.figureLimbBack}
            strokeWidth="9"
            strokeLinecap="round"
            animatedProps={backUpperArmProps}
          />
          <AnimatedLine
            stroke={theme.colors.figureLimbBack}
            strokeWidth="8"
            strokeLinecap="round"
            animatedProps={backLowerArmProps}
          />

          {/* TORSO & NECK */}
          <AnimatedLine
            stroke={theme.colors.figureBody}
            strokeWidth="11"
            strokeLinecap="round"
            animatedProps={neckProps}
          />
          <AnimatedPath
            fill="none"
            stroke={theme.colors.figureBody}
            strokeWidth={config.layout === 'symmetrical_supine' ? 28 : 20}
            strokeLinecap="round"
            animatedProps={torsoProps}
          />

          {/* FRONT LIMBS */}
          <AnimatedLine
            stroke={theme.colors.figureBody}
            strokeWidth="12"
            strokeLinecap="round"
            animatedProps={frontThighProps}
          />
          <AnimatedLine
            stroke={theme.colors.figureBody}
            strokeWidth="10"
            strokeLinecap="round"
            animatedProps={frontShinProps}
          />
          <AnimatedLine
            stroke={theme.colors.figureBody}
            strokeWidth="9.5"
            strokeLinecap="round"
            animatedProps={frontUpperArmProps}
          />
          <AnimatedLine
            stroke={theme.colors.figureBody}
            strokeWidth="8.5"
            strokeLinecap="round"
            animatedProps={frontLowerArmProps}
          />

          {/* HEAD */}
          <AnimatedCircle
            r="14.5"
            fill={theme.colors.figureHead}
            animatedProps={headProps}
          />

          {/* Subtle Pelvis Anchor Dot */}
          <AnimatedCircle
            r="4.5"
            fill={theme.colors.figureAccent}
            animatedProps={hipDotProps}
          />

          {/* Pelvic Floor Softening / Elevator Arc */}
          {config.pelvicIndicatorCenter && (
            <AnimatedPath
              fill="none"
              stroke={theme.colors.accent}
              strokeDasharray="5 4"
              strokeLinecap="round"
              animatedProps={pelvicArcProps}
            />
          )}

          {/* Directional Motion Flow Arrows */}
          {config.arrows.map((arrow, idx) => (
            <G key={`arr-${idx}`}>
              <AnimatedPath
                d={arrow.d}
                fill="none"
                stroke={theme.colors.arrow}
                strokeWidth="2.4"
                strokeDasharray="5 4"
                strokeLinecap="round"
                animatedProps={arrowOpacityProps}
              />
              <G transform={`translate(${arrow.headX}, ${arrow.headY}) rotate(${arrow.headAngleDeg})`}>
                <Polygon points="0,0 -7,-4.2 -7,4.2" fill={theme.colors.arrow} />
              </G>
            </G>
          ))}
        </G>

        {/* Side Elevator / Release Meter (kept un-mirrored so it reads cleanly) */}
        {config.showElevatorMeter && (
          <G>
            <Rect
              x="284"
              y="48"
              width="12"
              height="100"
              rx="6"
              fill={theme.colors.surface}
              stroke={theme.colors.borderStrong}
              strokeWidth="1.2"
            />
            <AnimatedRect
              x="285"
              width="10"
              rx="5"
              fill={theme.colors.accent}
              opacity={0.55}
              animatedProps={elevatorFillProps}
            />
            {/* Neutral baseline marker */}
            <Line x1="278" y1="98" x2="302" y2="98" stroke={theme.colors.textMuted} strokeDasharray="3 2" strokeWidth="1" />
            <AnimatedCircle
              cx="290"
              r="7.5"
              fill={theme.colors.primary}
              stroke={theme.colors.surface}
              strokeWidth="2"
              animatedProps={elevatorDotProps}
            />
          </G>
        )}
      </Svg>

      {showCaption && (
        <View style={styles.captionRow}>
          <View style={[styles.captionPill, { backgroundColor: theme.colors.surface }]}>
            <Text style={[styles.captionDot, { color: theme.colors.accent }]}>● </Text>
            <Text style={[styles.captionText, { color: theme.colors.textSecondary }]} numberOfLines={1}>
              {config.captionA}
            </Text>
          </View>
          <View style={[styles.captionPill, { backgroundColor: theme.colors.surface }]}>
            <Text style={[styles.captionDot, { color: theme.colors.success }]}>● </Text>
            <Text style={[styles.captionText, { color: theme.colors.textSecondary }]} numberOfLines={1}>
              {config.captionB}
            </Text>
          </View>
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  wrapper: {
    width: '100%',
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    position: 'relative',
  },
  sideBadge: {
    position: 'absolute',
    top: 10,
    left: 12,
    zIndex: 10,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  sideBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.7,
  },
  captionRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 10,
    paddingTop: 2,
  },
  captionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  captionDot: {
    fontSize: 10,
  },
  captionText: {
    fontSize: 11,
    fontWeight: '600',
  },
});
