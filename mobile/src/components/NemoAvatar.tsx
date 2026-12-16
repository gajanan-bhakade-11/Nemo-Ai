import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Ellipse, G, Path } from 'react-native-svg';
import * as Haptics from 'expo-haptics';
import { COLORS, SHADOWS } from '../theme/tokens';
import { NemoExpression } from '../types/finance';

interface NemoAvatarProps {
  size?: number;
  expression?: NemoExpression;
  speech?: string;
  interactive?: boolean;
  onPress?: () => void;
}

export const NemoAvatar: React.FC<NemoAvatarProps> = ({
  size = 110,
  expression = 'happy',
  speech,
  interactive = true,
  onPress,
}) => {
  const floatAnim = useRef(new Animated.Value(0)).current;
  const pulseAnim = useRef(new Animated.Value(1)).current;
  const bounceAnim = useRef(new Animated.Value(1)).current;
  const waveAnim = useRef(new Animated.Value(0)).current;
  const [isBlinking, setIsBlinking] = useState(false);
  const [tapBoost, setTapBoost] = useState(false);

  useEffect(() => {
    const floatLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(floatAnim, {
          toValue: -5,
          duration: 1600,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(floatAnim, {
          toValue: 0,
          duration: 1600,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ])
    );
    floatLoop.start();
    return () => floatLoop.stop();
  }, [floatAnim]);

  // Natural blinking
  useEffect(() => {
    const timer = setInterval(() => {
      setIsBlinking(true);
      setTimeout(() => setIsBlinking(false), 140);
    }, 3600);
    return () => clearInterval(timer);
  }, []);

  // Listening / celebrating / thinking animations
  useEffect(() => {
    if (expression === 'listening') {
      const ring = Animated.loop(
        Animated.sequence([
          Animated.timing(waveAnim, { toValue: 1, duration: 1100, useNativeDriver: true }),
          Animated.timing(waveAnim, { toValue: 0, duration: 0, useNativeDriver: true }),
        ])
      );
      ring.start();
      return () => ring.stop();
    }
    if (expression === 'celebrating') {
      const hop = Animated.loop(
        Animated.sequence([
          Animated.timing(pulseAnim, { toValue: 1.07, duration: 350, useNativeDriver: true }),
          Animated.timing(pulseAnim, { toValue: 1, duration: 350, useNativeDriver: true }),
        ])
      );
      hop.start();
      return () => hop.stop();
    }
    pulseAnim.setValue(1);
    waveAnim.setValue(0);
  }, [expression, pulseAnim, waveAnim]);

  const handlePress = () => {
    if (!interactive && !onPress) return;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    setTapBoost(true);
    Animated.sequence([
      Animated.timing(bounceAnim, { toValue: 1.12, duration: 130, useNativeDriver: true }),
      Animated.spring(bounceAnim, { toValue: 1, friction: 4, useNativeDriver: true }),
    ]).start(() => setTapBoost(false));
    onPress?.();
  };

  const activeExpression: NemoExpression = tapBoost ? 'celebrating' : expression;

  const renderMouth = () => {
    switch (activeExpression) {
      case 'celebrating':
        return <Path d="M 33 53 Q 50 69 67 53 Z" fill="#253238" stroke="#253238" strokeWidth="2.5" strokeLinejoin="round" />;
      case 'concerned':
        return <Path d="M 37 61 Q 50 53 63 61" fill="none" stroke="#253238" strokeWidth="4" strokeLinecap="round" />;
      case 'curious':
        return <Ellipse cx="51" cy="58" rx="5.5" ry="6.5" fill="#253238" />;
      case 'thinking':
        return <Path d="M 41 58 Q 50 56 59 58" fill="none" stroke="#253238" strokeWidth="4" strokeLinecap="round" />;
      case 'listening':
        return <Ellipse cx="50" cy="57" rx="7" ry="4.5" fill="#253238" />;
      case 'happy':
      default:
        return <Path d="M 35 53 Q 50 67 65 53" fill="none" stroke="#253238" strokeWidth="4.2" strokeLinecap="round" />;
    }
  };

  const renderEyes = () => {
    if (isBlinking) {
      return (
        <G>
          <Path d="M 30 41 Q 36 44 42 41" stroke="#253238" strokeWidth="3.5" strokeLinecap="round" fill="none" />
          <Path d="M 58 41 Q 64 44 70 41" stroke="#253238" strokeWidth="3.5" strokeLinecap="round" fill="none" />
        </G>
      );
    }
    if (activeExpression === 'celebrating') {
      return (
        <G>
          <Path d="M 30 43 Q 36 35 42 43" stroke="#253238" strokeWidth="3.8" strokeLinecap="round" fill="none" />
          <Path d="M 58 43 Q 64 35 70 43" stroke="#253238" strokeWidth="3.8" strokeLinecap="round" fill="none" />
        </G>
      );
    }
    const leftY = activeExpression === 'thinking' ? 38 : 40;
    const rightY = activeExpression === 'curious' ? 38 : 40;
    return (
      <G>
        <Circle cx="36" cy={leftY} r="5.2" fill="#253238" />
        <Circle cx="64" cy={rightY} r="5.2" fill="#253238" />
        <Circle cx="34.2" cy={leftY - 1.8} r="1.7" fill="#FFFFFF" />
        <Circle cx="62.2" cy={rightY - 1.8} r="1.7" fill="#FFFFFF" />
        {activeExpression === 'concerned' && (
          <G>
            <Path d="M 29 33 L 40 36" stroke="#253238" strokeWidth="2.8" strokeLinecap="round" />
            <Path d="M 71 33 L 60 36" stroke="#253238" strokeWidth="2.8" strokeLinecap="round" />
          </G>
        )}
      </G>
    );
  };

  const bodyBg = activeExpression === 'concerned' ? '#22B8AC' : COLORS.turquoise;

  return (
    <Pressable onPress={handlePress} disabled={!interactive && !onPress} style={styles.wrapper}>
      {expression === 'listening' && (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.voiceWave,
            {
              width: size + 24,
              height: size + 24,
              borderRadius: (size + 24) / 2,
              opacity: waveAnim.interpolate({ inputRange: [0, 1], outputRange: [0.6, 0] }),
              transform: [{ scale: waveAnim.interpolate({ inputRange: [0, 1], outputRange: [0.95, 1.28] }) }],
            },
          ]}
        />
      )}

      <Animated.View
        style={[
          styles.avatarRing,
          SHADOWS.soft,
          {
            width: size,
            height: size,
            borderRadius: size / 2,
            transform: [{ translateY: floatAnim }, { scale: Animated.multiply(pulseAnim, bounceAnim) }],
          },
        ]}
      >
        <Svg width={size - 10} height={size - 10} viewBox="0 0 100 100">
          {/* Outer character circle */}
          <Circle cx="50" cy="50" r="48" fill={bodyBg} />
          {/* Little friendly fin/sprout tuft at top */}
          <Path d="M 46 6 Q 50 -2 56 6" fill={COLORS.mint} opacity="0.9" />
          {/* Subtle top highlight */}
          <Ellipse cx="35" cy="20" rx="14" ry="6" fill="#FFFFFF" opacity="0.22" />
          {/* Blush cheeks */}
          <Circle cx="24" cy="51" r="6" fill={COLORS.coral} opacity="0.88" />
          <Circle cx="76" cy="51" r="6" fill={COLORS.coral} opacity="0.88" />
          {/* Eyes & Mouth */}
          {renderEyes()}
          {renderMouth()}
          {/* Sparkles when celebrating */}
          {activeExpression === 'celebrating' && (
            <G>
              <Path d="M 14 20 L 16 14 L 18 20 L 24 22 L 18 24 L 16 30 L 14 24 L 8 22 Z" fill={COLORS.yellow} />
              <Path d="M 84 18 L 86 13 L 88 18 L 93 20 L 88 22 L 86 27 L 84 22 L 79 20 Z" fill={COLORS.yellow} />
            </G>
          )}
        </Svg>
      </Animated.View>

      {expression === 'thinking' && (
        <View style={styles.thinkingPill}>
          <Text style={styles.thinkingText}>•••</Text>
        </View>
      )}

      {speech ? (
        <View style={[styles.speechBubble, SHADOWS.card]}>
          <Text style={styles.speechText}>{speech}</Text>
        </View>
      ) : null}
    </Pressable>
  );
};

const styles = StyleSheet.create({
  wrapper: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarRing: {
    backgroundColor: '#FFFFFF',
    padding: 5,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  voiceWave: {
    position: 'absolute',
    borderWidth: 3,
    borderColor: COLORS.turquoise,
  },
  speechBubble: {
    marginTop: -12,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: COLORS.line,
  },
  speechText: {
    color: COLORS.ink,
    fontSize: 13,
    fontWeight: '800',
  },
  thinkingPill: {
    position: 'absolute',
    top: -4,
    right: -10,
    backgroundColor: COLORS.yellowSoft,
    borderColor: COLORS.yellow,
    borderWidth: 1.5,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  thinkingText: {
    color: COLORS.warningText,
    fontWeight: '900',
    fontSize: 12,
    letterSpacing: 1,
  },
});
