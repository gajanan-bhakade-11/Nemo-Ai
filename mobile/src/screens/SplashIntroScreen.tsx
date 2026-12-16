import React, { useEffect, useRef, useState } from 'react';
import { Animated, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { NemoAvatar } from '../components/NemoAvatar';
import { COLORS, RADII, SHADOWS } from '../theme/tokens';
import { NemoExpression } from '../types/finance';

const SLIDES: Array<{
  badge: string;
  title: string;
  subtitle: string;
  expression: NemoExpression;
  speech: string;
  pills: string[];
}> = [
  {
    badge: 'MEET NEMO AI',
    title: 'Understand your money.\nMake every paycheck count.',
    subtitle:
      'Nemo brings your income, expenses, budgets, and AI guidance together so you always know what you can comfortably spend and save.',
    expression: 'happy',
    speech: "Hi, I'm Nemo!",
    pills: ['Smart budgets', 'PDF statement scan', 'Personal AI companion'],
  },
  {
    badge: 'VOICE + PDF ONBOARDING',
    title: 'Tell Nemo by voice,\nor upload a statement.',
    subtitle:
      'Answer a few simple questions manually or hands-free with Voice Mode, or drop in your PDF bank statement for instant categorization.',
    expression: 'curious',
    speech: 'Speak or upload!',
    pills: ['Voice & manual mode', 'Auto-categorized', 'Actual vs Estimate clarity'],
  },
  {
    badge: 'YOUR EVERYDAY ROUTINE',
    title: 'Real answers grounded\nin your real numbers.',
    subtitle:
      'Ask Nemo if you can afford a purchase, track savings goals with celebrations, and get timely spending alerts before you go over budget.',
    expression: 'celebrating',
    speech: "Let's grow your savings!",
    pills: ['Context-aware AI', 'Goal celebrations', 'Smart reminders'],
  },
];

export const SplashIntroScreen: React.FC<{ onContinue: () => void }> = ({ onContinue }) => {
  const [index, setIndex] = useState(0);
  const fadeAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    fadeAnim.setValue(0);
    Animated.timing(fadeAnim, { toValue: 1, duration: 380, useNativeDriver: true }).start();
  }, [index, fadeAnim]);

  const slide = SLIDES[index];
  const isLast = index === SLIDES.length - 1;

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.header}>
        <View style={styles.brandRow}>
          <View style={styles.brandTile}>
            <Ionicons name="sparkles" size={19} color="#FFFFFF" />
          </View>
          <Text style={styles.brandWord}>Nemo</Text>
        </View>
        {!isLast && (
          <Pressable onPress={onContinue} hitSlop={10}>
            <Text style={styles.skipText}>Skip</Text>
          </Pressable>
        )}
      </View>

      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Animated.View style={[styles.heroBlock, { opacity: fadeAnim }]}>
          <View style={styles.pillBadge}>
            <Text style={styles.pillBadgeText}>{slide.badge}</Text>
          </View>

          <View style={styles.avatarWrap}>
            <NemoAvatar size={172} expression={slide.expression} speech={slide.speech} />
          </View>

          <Text style={styles.title}>{slide.title}</Text>
          <Text style={styles.subtitle}>{slide.subtitle}</Text>

          <View style={styles.featureWrap}>
            {slide.pills.map((p) => (
              <View key={p} style={styles.featureChip}>
                <Ionicons name="checkmark-circle" size={16} color={COLORS.turquoiseDeep} />
                <Text style={styles.featureText}>{p}</Text>
              </View>
            ))}
          </View>
        </Animated.View>
      </ScrollView>

      <View style={styles.footer}>
        <View style={styles.dots}>
          {SLIDES.map((_, i) => (
            <Pressable
              key={i}
              onPress={() => setIndex(i)}
              style={[styles.dot, i === index && styles.dotActive]}
            />
          ))}
        </View>

        <Pressable
          onPress={() => (isLast ? onContinue() : setIndex(index + 1))}
          style={[styles.primaryBtn, SHADOWS.soft]}
        >
          <Text style={styles.primaryBtnText}>
            {isLast ? 'Get started with Nemo' : 'Next'}
          </Text>
          <Ionicons name="arrow-forward" size={18} color={COLORS.ink} />
        </Pressable>

        {isLast && (
          <Pressable onPress={onContinue} style={styles.secondaryLink}>
            <Text style={styles.secondaryLinkText}>I already have an account</Text>
          </Pressable>
        )}
      </View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: COLORS.paper,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 22,
    paddingTop: 10,
    paddingBottom: 6,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  brandTile: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: COLORS.turquoise,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandWord: {
    fontSize: 21,
    fontWeight: '900',
    color: COLORS.ink,
    letterSpacing: -0.5,
  },
  skipText: {
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.inkMuted,
  },
  content: {
    flexGrow: 1,
    paddingHorizontal: 24,
    paddingTop: 16,
    paddingBottom: 20,
    justifyContent: 'center',
  },
  heroBlock: {
    alignItems: 'center',
  },
  pillBadge: {
    backgroundColor: COLORS.mint,
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: RADII.pill,
    marginBottom: 18,
  },
  pillBadgeText: {
    color: COLORS.turquoiseDeep,
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 1,
  },
  avatarWrap: {
    marginBottom: 22,
  },
  title: {
    fontSize: 28,
    lineHeight: 34,
    fontWeight: '900',
    color: COLORS.ink,
    textAlign: 'center',
    letterSpacing: -0.7,
    marginBottom: 12,
  },
  subtitle: {
    fontSize: 15.5,
    lineHeight: 22,
    color: COLORS.inkMuted,
    textAlign: 'center',
    marginBottom: 20,
    maxWidth: 360,
  },
  featureWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 8,
  },
  featureChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.line,
    borderRadius: RADII.pill,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  featureText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: COLORS.ink,
  },
  footer: {
    paddingHorizontal: 24,
    paddingBottom: 20,
    paddingTop: 8,
    gap: 12,
  },
  dots: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 8,
    marginBottom: 4,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: COLORS.line,
  },
  dotActive: {
    width: 24,
    backgroundColor: COLORS.turquoise,
  },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: COLORS.turquoise,
    borderRadius: RADII.pill,
    paddingVertical: 16,
  },
  primaryBtnText: {
    fontSize: 16,
    fontWeight: '900',
    color: COLORS.ink,
  },
  secondaryLink: {
    alignItems: 'center',
    paddingVertical: 6,
  },
  secondaryLinkText: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.inkMuted,
  },
});
