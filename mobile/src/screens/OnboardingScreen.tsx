import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as Speech from 'expo-speech';
import * as Haptics from 'expo-haptics';
import { NemoAvatar } from '../components/NemoAvatar';
import { useApp } from '../context/AppContext';
import { apiRequest } from '../services/api';
import { CATEGORY_LIST, COLORS, EXPENSE_CATEGORY_META, RADII, SHADOWS } from '../theme/tokens';
import { CategoryKey } from '../theme/tokens';

const SECTIONS = [
  { key: 'personal', title: 'About You', prompt: 'Tell me your name, age range, work status, and occupation.' },
  { key: 'income', title: 'Income', prompt: 'What is your take-home pay, pay frequency, and income source?' },
  { key: 'expenses', title: 'Monthly Expenses', prompt: 'What are your typical monthly expenses across categories?' },
  { key: 'commitments', title: 'Savings & Debt', prompt: 'What are your current savings, debt, and monthly debt repayments?' },
  { key: 'goals', title: 'Financial Goals', prompt: 'Which financial goals matter most to you right now?' },
  { key: 'challenges', title: 'Challenges', prompt: 'What feels hardest about managing your money today?' },
  { key: 'review', title: 'Picture & PDF', prompt: 'Review your picture or upload a bank statement PDF to verify actual transactions.' },
];

const AGE_RANGES = ['18-24', '25-34', '35-44', '45-54', '55+'];
const EMPLOYMENT_OPTIONS = [
  { label: 'Employed', icon: 'briefcase-outline', bg: COLORS.mintSoft, color: COLORS.turquoiseDeep },
  { label: 'Self-employed', icon: 'laptop-outline', bg: COLORS.lavenderSoft, color: '#5E4B9E' },
  { label: 'Student', icon: 'school-outline', bg: COLORS.yellowSoft, color: COLORS.warningText },
  { label: 'Between roles', icon: 'compass-outline', bg: COLORS.coralSoft, color: COLORS.danger },
];
const PAY_FREQUENCIES = [
  { key: 'weekly', label: 'Weekly' },
  { key: 'biweekly', label: 'Bi-weekly' },
  { key: 'semimonthly', label: '2x / Month' },
  { key: 'monthly', label: 'Monthly' },
  { key: 'annual', label: 'Annual' },
];
const INCOME_SOURCES = ['Salary', 'Freelance', 'Business', 'Investments', 'Part-time / Other'];
const EXTRA_SOURCES = ['Freelance', 'Side Hustle', 'Dividends', 'Rental Income', 'Bonus'];
const GOAL_OPTIONS = [
  'Build savings',
  'Reduce unnecessary spending',
  'Manage monthly expenses',
  'Reduce debt',
  'Save for a major purchase',
  'Improve overall financial wellness',
];
const CHALLENGE_OPTIONS = [
  'Difficulty saving money',
  'Spending more than planned',
  'Not knowing how to allocate a paycheck',
  'Difficulty managing expenses',
  'Not having a clear financial plan',
];

const VOICE_EXAMPLES: Record<string, string> = {
  personal: "My name is Maya, I'm 29, employed as a product manager",
  income: 'I earn 2600 biweekly from my salary',
  expenses: 'Rent is 1400, groceries 420, transportation 160, utilities 150, subscriptions 65',
  commitments: 'Savings is 4500, debt is 2000, repayment is 180',
  goals: 'I want to build savings and save for a major purchase',
  challenges: 'Spending more than planned and not knowing how to allocate a paycheck',
};

function computeMonthlyEstimate(amount: number, period: string, freq: string) {
  const val = Number(amount) || 0;
  const effective = period === 'annual' ? 'annual' : freq;
  switch (effective) {
    case 'weekly':
      return Math.round((val * 52) / 12);
    case 'biweekly':
      return Math.round((val * 26) / 12);
    case 'semimonthly':
      return Math.round(val * 2);
    case 'annual':
      return Math.round(val / 12);
    default:
      return Math.round(val);
  }
}

export const OnboardingScreen: React.FC<{
  navigation: any;
  isEditing?: boolean;
}> = ({ navigation, isEditing = false }) => {
  const { user, snapshot, refreshDashboard, setOnboardingCompleted } = useApp();
  const profile = snapshot?.profile;

  const [stepIndex, setStepIndex] = useState(0);
  const [voiceMode, setVoiceMode] = useState(false);
  const [voiceMuted, setVoiceMuted] = useState(false);
  const [listening, setListening] = useState(false);
  const [voiceTranscript, setVoiceTranscript] = useState('');
  const [voiceFeedback, setVoiceFeedback] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  // Form states initialized from existing profile if resuming/editing
  const [name, setName] = useState(profile?.name || user?.name || '');
  const [ageRange, setAgeRange] = useState(profile?.age_range || '25-34');
  const [employmentStatus, setEmploymentStatus] = useState(profile?.employment_status || 'Employed');
  const [occupation, setOccupation] = useState(profile?.occupation || '');

  const [incomeAmount, setIncomeAmount] = useState(String(profile?.income_amount || ''));
  const [incomePeriod, setIncomePeriod] = useState<'monthly' | 'annual'>(profile?.income_period || 'monthly');
  const [primarySource, setPrimarySource] = useState(profile?.primary_income_source || 'Salary');
  const [extraSources, setExtraSources] = useState<string[]>(profile?.additional_income_sources || []);
  const [payFrequency, setPayFrequency] = useState<any>(profile?.pay_frequency || 'monthly');

  const [expenseEstimates, setExpenseEstimates] = useState<Record<string, string>>(() => {
    const out: Record<string, string> = {};
    for (const c of CATEGORY_LIST) {
      const existing = profile?.expense_estimates?.[c];
      out[c] = existing ? String(existing) : '';
    }
    return out;
  });

  const [currentSavings, setCurrentSavings] = useState(String(profile?.current_savings || ''));
  const [existingDebt, setExistingDebt] = useState(String(profile?.existing_debt || ''));
  const [monthlyDebtRepayments, setMonthlyDebtRepayments] = useState(String(profile?.monthly_debt_repayments || ''));
  const [otherCommitments, setOtherCommitments] = useState(String(profile?.other_commitments || ''));

  const [goals, setGoals] = useState<string[]>(profile?.goals || ['Build savings']);
  const [customGoal, setCustomGoal] = useState('');
  const [challenges, setChallenges] = useState<string[]>(profile?.challenges || []);
  const [completedSections, setCompletedSections] = useState<string[]>(profile?.completed_sections || []);

  const currentSection = SECTIONS[stepIndex];

  useEffect(() => {
    if (voiceMode && !voiceMuted && Platform.OS !== 'web') {
      Speech.stop();
      Speech.speak(currentSection.prompt, { rate: 0.98 });
    }
    return () => {
      if (Platform.OS !== 'web') Speech.stop();
    };
  }, [voiceMode, voiceMuted, stepIndex, currentSection.prompt]);

  const monthlyIncomeEst = useMemo(
    () => computeMonthlyEstimate(Number(incomeAmount) || 0, incomePeriod, payFrequency),
    [incomeAmount, incomePeriod, payFrequency]
  );

  const monthlyExpenseEst = useMemo(() => {
    let sum = 0;
    for (const c of CATEGORY_LIST) sum += Number(expenseEstimates[c] || 0);
    sum += Number(monthlyDebtRepayments || 0) + Number(otherCommitments || 0);
    return Math.round(sum);
  }, [expenseEstimates, monthlyDebtRepayments, otherCommitments]);

  const buildPayload = (markComplete: boolean, extraCompleted?: string[]) => {
    const numericExpenses: Record<string, number> = {};
    for (const c of CATEGORY_LIST) {
      numericExpenses[c] = Number(expenseEstimates[c] || 0);
    }
    return {
      name: name.trim() || user?.name || 'Friend',
      age_range: ageRange,
      employment_status: employmentStatus,
      occupation: occupation.trim(),
      income_amount: Number(incomeAmount) || 0,
      income_period: incomePeriod,
      primary_income_source: primarySource,
      additional_income_sources: extraSources,
      pay_frequency: payFrequency,
      monthly_income_estimate: monthlyIncomeEst,
      expense_estimates: numericExpenses,
      current_savings: Number(currentSavings) || 0,
      existing_debt: Number(existingDebt) || 0,
      monthly_debt_repayments: Number(monthlyDebtRepayments) || 0,
      other_commitments: Number(otherCommitments) || 0,
      goals,
      challenges,
      completed_sections: extraCompleted || completedSections,
      onboarding_mode: voiceMode ? 'voice' : 'manual',
      onboarding_completed: markComplete,
    };
  };

  const saveProgress = async (markComplete = false) => {
    setError('');
    setSaving(true);
    try {
      const nextCompleted = Array.from(new Set([...completedSections, currentSection.key]));
      setCompletedSections(nextCompleted);
      await apiRequest('/onboarding', {
        method: 'PUT',
        body: buildPayload(markComplete, nextCompleted),
      });
      await refreshDashboard();
      if (markComplete) {
        setOnboardingCompleted(true);
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        if (isEditing) {
          navigation.goBack();
        }
      }
    } catch (e: any) {
      setError(e?.message || 'Could not save progress.');
    } finally {
      setSaving(false);
    }
  };

  const handleNext = async () => {
    await saveProgress(false);
    if (stepIndex < SECTIONS.length - 1) {
      setStepIndex(stepIndex + 1);
      setVoiceTranscript('');
      setVoiceFeedback('');
    }
  };

  const applyVoiceTranscript = async (textToParse: string) => {
    if (!textToParse.trim()) return;
    setVoiceFeedback('Understanding what you shared...');
    try {
      const res = await apiRequest<{ parsed: any; nemoFeedback: string }>('/onboarding/voice-parse', {
        method: 'POST',
        body: { transcript: textToParse, section: currentSection.key },
      });
      const p = res.parsed || {};
      if (p.name) setName(p.name);
      if (p.age_range) setAgeRange(p.age_range);
      if (p.employment_status) setEmploymentStatus(p.employment_status);
      if (p.occupation) setOccupation(p.occupation);
      if (p.income_amount !== undefined) setIncomeAmount(String(p.income_amount));
      if (p.income_period) setIncomePeriod(p.income_period);
      if (p.pay_frequency) setPayFrequency(p.pay_frequency);
      if (p.primary_income_source) setPrimarySource(p.primary_income_source);
      if (p.expense_estimates) {
        setExpenseEstimates((prev) => {
          const next = { ...prev };
          for (const [k, v] of Object.entries(p.expense_estimates)) {
            next[k] = String(v);
          }
          return next;
        });
      }
      if (p.current_savings !== undefined) setCurrentSavings(String(p.current_savings));
      if (p.existing_debt !== undefined) setExistingDebt(String(p.existing_debt));
      if (p.monthly_debt_repayments !== undefined) setMonthlyDebtRepayments(String(p.monthly_debt_repayments));
      if (p.goals) setGoals(Array.from(new Set([...goals, ...p.goals])));
      if (p.challenges) setChallenges(Array.from(new Set([...challenges, ...p.challenges])));
      setVoiceFeedback(res.nemoFeedback);
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    } catch (e: any) {
      setVoiceFeedback(e?.message || 'Could not parse voice input.');
    }
  };

  const startVoiceListen = () => {
    setVoiceFeedback('');
    // Real Web Speech Recognition when running on Web browser
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
      if (SpeechRec) {
        const rec = new SpeechRec();
        rec.lang = 'en-US';
        rec.interimResults = false;
        setListening(true);
        rec.onresult = (event: any) => {
          const spoken = event.results?.[0]?.[0]?.transcript || '';
          setVoiceTranscript(spoken);
          setListening(false);
          applyVoiceTranscript(spoken);
        };
        rec.onerror = () => {
          setListening(false);
          setVoiceFeedback('Microphone unavailable — type or tap an example phrase below!');
        };
        rec.onend = () => setListening(false);
        rec.start();
        return;
      }
    }
    // Native simulated voice capture trigger + editable transcript fallback
    setListening(true);
    setTimeout(() => {
      setListening(false);
      const sample = VOICE_EXAMPLES[currentSection.key] || '';
      if (!voiceTranscript && sample) {
        setVoiceTranscript(sample);
        applyVoiceTranscript(sample);
      }
    }, 1200);
  };

  const toggleItem = (list: string[], setList: (v: string[]) => void, value: string) => {
    Haptics.selectionAsync().catch(() => {});
    if (list.includes(value)) setList(list.filter((x) => x !== value));
    else setList([...list, value]);
  };

  const renderSection = () => {
    switch (currentSection.key) {
      case 'personal':
        return (
          <View style={styles.sectionBody}>
            <Text style={styles.questionTitle}>Let&apos;s get to know you</Text>
            <Text style={styles.questionSub}>This helps Nemo tailor suggestions to your stage of life.</Text>

            <Text style={styles.label}>Your Name</Text>
            <TextInput
              value={name}
              onChangeText={setName}
              placeholder="Alex Rivera"
              placeholderTextColor={COLORS.inkSoft}
              style={styles.input}
            />

            <Text style={styles.label}>Age Range</Text>
            <View style={styles.chipRow}>
              {AGE_RANGES.map((r) => (
                <Pressable
                  key={r}
                  onPress={() => setAgeRange(r)}
                  style={[styles.chip, ageRange === r && styles.chipSelected]}
                >
                  <Text style={[styles.chipText, ageRange === r && styles.chipTextSelected]}>{r}</Text>
                </Pressable>
              ))}
            </View>

            <Text style={styles.label}>Employment Status</Text>
            <View style={styles.grid2}>
              {EMPLOYMENT_OPTIONS.map((opt) => {
                const selected = employmentStatus === opt.label;
                return (
                  <Pressable
                    key={opt.label}
                    onPress={() => setEmploymentStatus(opt.label)}
                    style={[styles.optionCard, selected && styles.optionCardSelected]}
                  >
                    <View style={[styles.iconTile, { backgroundColor: opt.bg }]}>
                      <Ionicons name={opt.icon as any} size={20} color={opt.color} />
                    </View>
                    <Text style={styles.optionCardTitle}>{opt.label}</Text>
                  </Pressable>
                );
              })}
            </View>

            <Text style={styles.label}>Occupation (optional)</Text>
            <TextInput
              value={occupation}
              onChangeText={setOccupation}
              placeholder="e.g. Product Designer, Nurse, Student"
              placeholderTextColor={COLORS.inkSoft}
              style={styles.input}
            />
          </View>
        );

      case 'income':
        return (
          <View style={styles.sectionBody}>
            <Text style={styles.questionTitle}>How much comes in?</Text>
            <Text style={styles.questionSub}>Enter your take-home pay after tax. We convert it automatically.</Text>

            <View style={styles.segmentRow}>
              {(['monthly', 'annual'] as const).map((p) => (
                <Pressable
                  key={p}
                  onPress={() => {
                    setIncomePeriod(p);
                    if (p === 'annual') setPayFrequency('annual');
                    else if (payFrequency === 'annual') setPayFrequency('monthly');
                  }}
                  style={[styles.segBtn, incomePeriod === p && styles.segBtnActive]}
                >
                  <Text style={[styles.segText, incomePeriod === p && styles.segTextActive]}>
                    {p === 'monthly' ? 'Per Paycheck / Month' : 'Annual Salary'}
                  </Text>
                </Pressable>
              ))}
            </View>

            <View style={[styles.bigNumberCard, SHADOWS.card]}>
              <Text style={styles.currencyPrefix}>$</Text>
              <TextInput
                value={incomeAmount}
                onChangeText={setIncomeAmount}
                placeholder="2600"
                placeholderTextColor={COLORS.inkSoft}
                keyboardType="numeric"
                style={styles.bigNumberInput}
              />
            </View>

            {incomePeriod === 'monthly' && (
              <>
                <Text style={styles.label}>Pay Frequency</Text>
                <View style={styles.chipRow}>
                  {PAY_FREQUENCIES.filter((f) => f.key !== 'annual').map((f) => (
                    <Pressable
                      key={f.key}
                      onPress={() => setPayFrequency(f.key)}
                      style={[styles.chip, payFrequency === f.key && styles.chipSelected]}
                    >
                      <Text style={[styles.chipText, payFrequency === f.key && styles.chipTextSelected]}>
                        {f.label}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </>
            )}

            <View style={styles.liveEstimateBox}>
              <Text style={styles.liveEstimateLabel}>Estimated monthly take-home</Text>
              <Text style={styles.liveEstimateVal}>${monthlyIncomeEst.toLocaleString()}/mo</Text>
            </View>

            <Text style={styles.label}>Primary Income Source</Text>
            <View style={styles.chipRow}>
              {INCOME_SOURCES.map((src) => (
                <Pressable
                  key={src}
                  onPress={() => setPrimarySource(src)}
                  style={[styles.chip, primarySource === src && styles.chipSelected]}
                >
                  <Text style={[styles.chipText, primarySource === src && styles.chipTextSelected]}>{src}</Text>
                </Pressable>
              ))}
            </View>

            <Text style={styles.label}>Additional Income Sources (optional)</Text>
            <View style={styles.chipRow}>
              {EXTRA_SOURCES.map((src) => {
                const active = extraSources.includes(src);
                return (
                  <Pressable
                    key={src}
                    onPress={() => toggleItem(extraSources, setExtraSources, src)}
                    style={[styles.chip, active && styles.chipSelected]}
                  >
                    <Text style={[styles.chipText, active && styles.chipTextSelected]}>{src}</Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        );

      case 'expenses':
        return (
          <View style={styles.sectionBody}>
            <Text style={styles.questionTitle}>What goes out each month?</Text>
            <Text style={styles.questionSub}>Rough estimates are totally fine — you can refine them or upload a statement next.</Text>

            {CATEGORY_LIST.map((cat: CategoryKey) => {
              const meta = EXPENSE_CATEGORY_META[cat];
              return (
                <View key={cat} style={styles.expenseRow}>
                  <View style={[styles.iconTile, { backgroundColor: meta.bg }]}>
                    <Ionicons name={meta.icon as any} size={18} color={meta.color} />
                  </View>
                  <Text style={styles.expenseLabel}>{meta.label}</Text>
                  <View style={styles.smallInputWrap}>
                    <Text style={styles.smallDollar}>$</Text>
                    <TextInput
                      value={expenseEstimates[cat]}
                      onChangeText={(val) => setExpenseEstimates({ ...expenseEstimates, [cat]: val })}
                      placeholder="0"
                      placeholderTextColor={COLORS.inkSoft}
                      keyboardType="numeric"
                      style={styles.smallInput}
                    />
                  </View>
                </View>
              );
            })}

            <View style={styles.liveEstimateBox}>
              <Text style={styles.liveEstimateLabel}>Estimated category total</Text>
              <Text style={styles.liveEstimateVal}>${monthlyExpenseEst.toLocaleString()}/mo</Text>
            </View>
          </View>
        );

      case 'commitments':
        return (
          <View style={styles.sectionBody}>
            <Text style={styles.questionTitle}>Savings & financial commitments</Text>
            <Text style={styles.questionSub}>Helps Nemo calculate your real cushion and debt payoff pace.</Text>

            <Text style={styles.label}>Current Savings</Text>
            <TextInput
              value={currentSavings}
              onChangeText={setCurrentSavings}
              placeholder="e.g. 4500"
              placeholderTextColor={COLORS.inkSoft}
              keyboardType="numeric"
              style={styles.input}
            />

            <Text style={styles.label}>Existing Total Debt (credit cards, loans, etc.)</Text>
            <TextInput
              value={existingDebt}
              onChangeText={setExistingDebt}
              placeholder="e.g. 2500"
              placeholderTextColor={COLORS.inkSoft}
              keyboardType="numeric"
              style={styles.input}
            />

            <Text style={styles.label}>Monthly Debt Repayments</Text>
            <TextInput
              value={monthlyDebtRepayments}
              onChangeText={setMonthlyDebtRepayments}
              placeholder="e.g. 220"
              placeholderTextColor={COLORS.inkSoft}
              keyboardType="numeric"
              style={styles.input}
            />

            <Text style={styles.label}>Other Regular Financial Commitments (monthly)</Text>
            <TextInput
              value={otherCommitments}
              onChangeText={setOtherCommitments}
              placeholder="e.g. 0"
              placeholderTextColor={COLORS.inkSoft}
              keyboardType="numeric"
              style={styles.input}
            />
          </View>
        );

      case 'goals':
        return (
          <View style={styles.sectionBody}>
            <Text style={styles.questionTitle}>What are your financial goals?</Text>
            <Text style={styles.questionSub}>Select all that resonate with you.</Text>

            <View style={styles.grid2}>
              {GOAL_OPTIONS.map((g) => {
                const selected = goals.includes(g);
                return (
                  <Pressable
                    key={g}
                    onPress={() => toggleItem(goals, setGoals, g)}
                    style={[styles.goalTile, selected && styles.optionCardSelected]}
                  >
                    <Ionicons
                      name={selected ? 'checkmark-circle' : 'ellipse-outline'}
                      size={20}
                      color={selected ? COLORS.turquoiseDeep : COLORS.inkSoft}
                    />
                    <Text style={styles.goalTileText}>{g}</Text>
                  </Pressable>
                );
              })}
            </View>

            <View style={styles.customGoalRow}>
              <TextInput
                value={customGoal}
                onChangeText={setCustomGoal}
                placeholder="Add another goal (e.g. Home down payment)"
                placeholderTextColor={COLORS.inkSoft}
                style={[styles.input, { flex: 1, marginBottom: 0 }]}
              />
              <Pressable
                onPress={() => {
                  if (customGoal.trim()) {
                    setGoals(Array.from(new Set([...goals, customGoal.trim()])));
                    setCustomGoal('');
                  }
                }}
                style={styles.addMiniBtn}
              >
                <Ionicons name="add" size={22} color={COLORS.ink} />
              </Pressable>
            </View>
          </View>
        );

      case 'challenges':
        return (
          <View style={styles.sectionBody}>
            <Text style={styles.questionTitle}>What&apos;s hardest right now?</Text>
            <Text style={styles.questionSub}>Nemo will keep an eye on these patterns for you.</Text>

            {CHALLENGE_OPTIONS.map((ch) => {
              const selected = challenges.includes(ch);
              return (
                <Pressable
                  key={ch}
                  onPress={() => toggleItem(challenges, setChallenges, ch)}
                  style={[styles.listSelectCard, selected && styles.optionCardSelected]}
                >
                  <Ionicons
                    name={selected ? 'checkbox' : 'square-outline'}
                    size={22}
                    color={selected ? COLORS.turquoiseDeep : COLORS.inkSoft}
                  />
                  <Text style={styles.listSelectText}>{ch}</Text>
                </Pressable>
              );
            })}
          </View>
        );

      case 'review':
      default: {
        const leftover = monthlyIncomeEst - monthlyExpenseEst;
        return (
          <View style={styles.sectionBody}>
            <Text style={styles.questionTitle}>
              {(name || 'Friend').split(' ')[0]}, here&apos;s your picture so far.
            </Text>
            <Text style={styles.questionSub}>
              You can upload your PDF bank statement now for exact transactions, or jump straight into your dashboard.
            </Text>

            <View style={[styles.summaryCard, SHADOWS.card]}>
              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>Estimated Monthly Income</Text>
                <Text style={[styles.summaryVal, { color: COLORS.turquoiseDeep }]}>
                  ${monthlyIncomeEst.toLocaleString()}
                </Text>
              </View>
              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>Estimated Monthly Expenses</Text>
                <Text style={styles.summaryVal}>${monthlyExpenseEst.toLocaleString()}</Text>
              </View>
              <View style={styles.summaryDivider} />
              <View style={styles.summaryRow}>
                <Text style={[styles.summaryLabel, { fontWeight: '900', color: COLORS.ink }]}>
                  Estimated Left Each Month
                </Text>
                <Text
                  style={[
                    styles.summaryVal,
                    { fontSize: 20, color: leftover >= 0 ? COLORS.turquoiseDeep : COLORS.danger },
                  ]}
                >
                  ${leftover.toLocaleString()}
                </Text>
              </View>
            </View>

            <Pressable
              onPress={async () => {
                await saveProgress(false);
                navigation.navigate('BankStatement', { fromOnboarding: true });
              }}
              style={[styles.pdfCard, SHADOWS.card]}
            >
              <View style={[styles.iconTile, { backgroundColor: COLORS.lavenderSoft, width: 46, height: 46 }]}>
                <Ionicons name="document-text-outline" size={24} color="#5E4B9E" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.pdfTitle}>Upload PDF Bank Statement</Text>
                <Text style={styles.pdfSub}>
                  Extract real dates, income & categorized expenses automatically
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={20} color={COLORS.inkMuted} />
            </Pressable>
          </View>
        );
      }
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      {/* Top Bar */}
      <View style={styles.topBar}>
        <Pressable
          onPress={() => {
            if (stepIndex > 0) setStepIndex(stepIndex - 1);
            else if (isEditing) navigation.goBack();
          }}
          style={styles.backCircle}
        >
          <Ionicons name="arrow-back" size={20} color={COLORS.ink} />
        </Pressable>

        <View style={styles.modeToggle}>
          <Pressable
            onPress={() => setVoiceMode(false)}
            style={[styles.modePill, !voiceMode && styles.modePillActive]}
          >
            <Ionicons name="create-outline" size={14} color={!voiceMode ? COLORS.ink : COLORS.inkMuted} />
            <Text style={[styles.modeText, !voiceMode && styles.modeTextActive]}>Manual</Text>
          </Pressable>
          <Pressable
            onPress={() => setVoiceMode(true)}
            style={[styles.modePill, voiceMode && styles.modePillActive]}
          >
            <Ionicons name="mic-outline" size={14} color={voiceMode ? COLORS.ink : COLORS.inkMuted} />
            <Text style={[styles.modeText, voiceMode && styles.modeTextActive]}>Voice</Text>
          </Pressable>
        </View>

        <Pressable onPress={() => saveProgress(false)} hitSlop={8}>
          <Text style={styles.saveDraftText}>Save</Text>
        </Pressable>
      </View>

      {/* Section Stepper Pills (Jump / Resume / Edit) */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.stepperRow}
        style={{ maxHeight: 46 }}
      >
        {SECTIONS.map((sec, idx) => {
          const active = idx === stepIndex;
          const done = completedSections.includes(sec.key);
          return (
            <Pressable
              key={sec.key}
              onPress={() => setStepIndex(idx)}
              style={[styles.stepPill, active && styles.stepPillActive, done && !active && styles.stepPillDone]}
            >
              {done && !active && <Ionicons name="checkmark" size={12} color={COLORS.turquoiseDeep} />}
              <Text style={[styles.stepPillText, active && styles.stepPillTextActive]}>
                {idx + 1}. {sec.title}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
        {/* Nemo Companion Callout */}
        <View style={styles.nemoLine}>
          <NemoAvatar
            size={54}
            expression={listening ? 'listening' : voiceMode ? 'curious' : 'happy'}
          />
          <View style={styles.nemoPromptBox}>
            <Text style={styles.nemoPromptText}>{currentSection.prompt}</Text>
          </View>
          {voiceMode && (
            <Pressable onPress={() => setVoiceMuted(!voiceMuted)} style={styles.muteBtn}>
              <Ionicons
                name={voiceMuted ? 'volume-mute-outline' : 'volume-high-outline'}
                size={18}
                color={COLORS.turquoiseDeep}
              />
            </Pressable>
          )}
        </View>

        {/* Voice Mode Panel */}
        {voiceMode && currentSection.key !== 'review' && (
          <View style={[styles.voiceCard, SHADOWS.card]}>
            <View style={styles.voiceTopRow}>
              <Pressable
                onPress={startVoiceListen}
                style={[styles.micBtn, listening && styles.micBtnListening]}
              >
                <Ionicons name={listening ? 'radio' : 'mic'} size={22} color={COLORS.ink} />
                <Text style={styles.micBtnText}>
                  {listening ? 'Listening...' : 'Tap to Speak'}
                </Text>
              </Pressable>
              {VOICE_EXAMPLES[currentSection.key] && (
                <Pressable
                  onPress={() => {
                    const ex = VOICE_EXAMPLES[currentSection.key];
                    setVoiceTranscript(ex);
                    applyVoiceTranscript(ex);
                  }}
                  style={styles.tryVoiceChip}
                >
                  <Text style={styles.tryVoiceText}>Try sample phrase</Text>
                </Pressable>
              )}
            </View>

            <View style={styles.transcriptRow}>
              <TextInput
                value={voiceTranscript}
                onChangeText={setVoiceTranscript}
                placeholder="Or type/dictate what you'd say to Nemo..."
                placeholderTextColor={COLORS.inkSoft}
                style={[styles.input, { flex: 1, marginBottom: 0 }]}
              />
              <Pressable onPress={() => applyVoiceTranscript(voiceTranscript)} style={styles.applyVoiceBtn}>
                <Text style={styles.applyVoiceText}>Fill</Text>
              </Pressable>
            </View>

            {voiceFeedback ? <Text style={styles.voiceFeedback}>{voiceFeedback}</Text> : null}
          </View>
        )}

        {renderSection()}

        {error ? <Text style={styles.errorText}>{error}</Text> : null}
      </ScrollView>

      {/* Bottom Sticky Dock */}
      <View style={styles.dock}>
        {stepIndex < SECTIONS.length - 1 ? (
          <Pressable onPress={handleNext} disabled={saving} style={[styles.ctaBtn, SHADOWS.soft]}>
            {saving ? (
              <ActivityIndicator color={COLORS.ink} />
            ) : (
              <>
                <Text style={styles.ctaText}>Save & Continue</Text>
                <Ionicons name="arrow-forward" size={18} color={COLORS.ink} />
              </>
            )}
          </Pressable>
        ) : (
          <Pressable
            onPress={() => saveProgress(true)}
            disabled={saving}
            style={[styles.ctaBtn, SHADOWS.soft]}
          >
            {saving ? (
              <ActivityIndicator color={COLORS.ink} />
            ) : (
              <>
                <Text style={styles.ctaText}>
                  {isEditing ? 'Save Updated Profile' : 'See My Financial Dashboard'}
                </Text>
                <Ionicons name="sparkles" size={18} color={COLORS.ink} />
              </>
            )}
          </Pressable>
        )}
      </View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.paper },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 10,
  },
  backCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modeToggle: {
    flexDirection: 'row',
    backgroundColor: '#EFEAE2',
    borderRadius: RADII.pill,
    padding: 3,
  },
  modePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: RADII.pill,
  },
  modePillActive: { backgroundColor: COLORS.card },
  modeText: { fontSize: 12.5, fontWeight: '700', color: COLORS.inkMuted },
  modeTextActive: { color: COLORS.ink, fontWeight: '900' },
  saveDraftText: { fontSize: 14, fontWeight: '800', color: COLORS.turquoiseDeep },
  stepperRow: { paddingHorizontal: 18, gap: 8, alignItems: 'center' },
  stepPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.line,
  },
  stepPillActive: { backgroundColor: COLORS.ink, borderColor: COLORS.ink },
  stepPillDone: { backgroundColor: COLORS.mintSoft, borderColor: COLORS.turquoise },
  stepPillText: { fontSize: 12, fontWeight: '700', color: COLORS.inkMuted },
  stepPillTextActive: { color: '#FFFFFF' },
  scrollContent: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 28 },
  nemoLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 16,
  },
  nemoPromptBox: {
    flex: 1,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.line,
    borderRadius: 16,
    padding: 12,
  },
  nemoPromptText: { fontSize: 13.5, lineHeight: 19, fontWeight: '700', color: COLORS.ink },
  muteBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: COLORS.mintSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  voiceCard: {
    backgroundColor: COLORS.mintSoft,
    borderRadius: RADII.md,
    borderWidth: 1.5,
    borderColor: COLORS.turquoise,
    padding: 14,
    marginBottom: 18,
    gap: 10,
  },
  voiceTopRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  micBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.turquoise,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: RADII.pill,
  },
  micBtnListening: { backgroundColor: COLORS.yellow },
  micBtnText: { fontSize: 13.5, fontWeight: '900', color: COLORS.ink },
  tryVoiceChip: {
    backgroundColor: COLORS.card,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: RADII.pill,
    borderWidth: 1,
    borderColor: COLORS.line,
  },
  tryVoiceText: { fontSize: 12, fontWeight: '800', color: COLORS.turquoiseDeep },
  transcriptRow: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  applyVoiceBtn: {
    backgroundColor: COLORS.ink,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 12,
  },
  applyVoiceText: { color: '#FFFFFF', fontWeight: '800', fontSize: 13 },
  voiceFeedback: { fontSize: 12.5, fontWeight: '700', color: COLORS.turquoiseDeep },
  sectionBody: { gap: 10 },
  questionTitle: { fontSize: 23, fontWeight: '900', color: COLORS.ink, letterSpacing: -0.4 },
  questionSub: { fontSize: 14, lineHeight: 20, color: COLORS.inkMuted, marginBottom: 6 },
  label: { fontSize: 13, fontWeight: '800', color: COLORS.ink, marginTop: 4 },
  input: {
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.line,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    fontWeight: '600',
    color: COLORS.ink,
    marginBottom: 4,
  },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 4 },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.line,
  },
  chipSelected: { backgroundColor: COLORS.mintSoft, borderColor: COLORS.turquoise, borderWidth: 1.5 },
  chipText: { fontSize: 13.5, fontWeight: '700', color: COLORS.inkMuted },
  chipTextSelected: { color: COLORS.turquoiseDeep, fontWeight: '900' },
  grid2: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  optionCard: {
    width: '48%',
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.line,
    borderRadius: RADII.md,
    padding: 14,
    gap: 10,
  },
  optionCardSelected: { borderColor: COLORS.turquoise, backgroundColor: COLORS.mintSoft, borderWidth: 1.5 },
  iconTile: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  optionCardTitle: { fontSize: 14.5, fontWeight: '800', color: COLORS.ink },
  segmentRow: { flexDirection: 'row', backgroundColor: '#EFEAE2', borderRadius: RADII.pill, padding: 4 },
  segBtn: { flex: 1, paddingVertical: 9, borderRadius: RADII.pill, alignItems: 'center' },
  segBtnActive: { backgroundColor: COLORS.card },
  segText: { fontSize: 13, fontWeight: '700', color: COLORS.inkMuted },
  segTextActive: { color: COLORS.ink, fontWeight: '900' },
  bigNumberCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.line,
    borderRadius: RADII.lg,
    paddingHorizontal: 18,
    paddingVertical: 14,
  },
  currencyPrefix: { fontSize: 28, fontWeight: '900', color: COLORS.inkMuted, marginRight: 6 },
  bigNumberInput: { flex: 1, fontSize: 30, fontWeight: '900', color: COLORS.ink },
  liveEstimateBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: COLORS.mintSoft,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginTop: 4,
  },
  liveEstimateLabel: { fontSize: 13, fontWeight: '700', color: COLORS.turquoiseDeep },
  liveEstimateVal: { fontSize: 17, fontWeight: '900', color: COLORS.turquoiseDeep },
  expenseRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.line,
    borderRadius: 16,
    padding: 10,
    gap: 10,
  },
  expenseLabel: { flex: 1, fontSize: 14, fontWeight: '800', color: COLORS.ink },
  smallInputWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.paper,
    borderWidth: 1,
    borderColor: COLORS.line,
    borderRadius: 12,
    paddingHorizontal: 10,
    width: 104,
  },
  smallDollar: { fontSize: 14, fontWeight: '800', color: COLORS.inkMuted },
  smallInput: { flex: 1, paddingVertical: 8, fontSize: 15, fontWeight: '800', color: COLORS.ink, textAlign: 'right' },
  goalTile: {
    width: '48%',
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.line,
    borderRadius: RADII.md,
    padding: 14,
    gap: 8,
  },
  goalTileText: { fontSize: 13.5, fontWeight: '800', color: COLORS.ink, lineHeight: 18 },
  customGoalRow: { flexDirection: 'row', gap: 8, marginTop: 6, alignItems: 'center' },
  addMiniBtn: {
    width: 46,
    height: 46,
    borderRadius: 14,
    backgroundColor: COLORS.turquoise,
    alignItems: 'center',
    justifyContent: 'center',
  },
  listSelectCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.line,
    borderRadius: 16,
    padding: 14,
  },
  listSelectText: { flex: 1, fontSize: 14.5, fontWeight: '700', color: COLORS.ink },
  summaryCard: {
    backgroundColor: COLORS.card,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.line,
    padding: 18,
    gap: 12,
  },
  summaryRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  summaryLabel: { fontSize: 14, fontWeight: '700', color: COLORS.inkMuted },
  summaryVal: { fontSize: 16, fontWeight: '900', color: COLORS.ink },
  summaryDivider: { height: 1, backgroundColor: COLORS.line },
  pdfCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: COLORS.card,
    borderRadius: RADII.lg,
    borderWidth: 1.5,
    borderColor: COLORS.lavender,
    padding: 16,
    marginTop: 6,
  },
  pdfTitle: { fontSize: 15.5, fontWeight: '900', color: COLORS.ink },
  pdfSub: { fontSize: 12.5, color: COLORS.inkMuted, marginTop: 2 },
  errorText: { color: COLORS.danger, fontSize: 13, fontWeight: '700', marginTop: 10 },
  dock: {
    paddingHorizontal: 20,
    paddingVertical: 14,
    backgroundColor: COLORS.paper,
    borderTopWidth: 1,
    borderTopColor: COLORS.line,
  },
  ctaBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: COLORS.turquoise,
    borderRadius: RADII.pill,
    paddingVertical: 16,
  },
  ctaText: { fontSize: 16, fontWeight: '900', color: COLORS.ink },
});
