import React, { useEffect, useState } from 'react';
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
import * as Haptics from 'expo-haptics';
import { NemoAvatar } from '../components/NemoAvatar';
import { useApp } from '../context/AppContext';
import { apiRequest } from '../services/api';
import { COLORS, EXPENSE_CATEGORY_META, RADII, SHADOWS } from '../theme/tokens';

export const BudgetGoalsScreen: React.FC = () => {
  const { snapshot, refreshDashboard, refreshNotifications, triggerLocalNotification } = useApp();

  const [monthlyTotal, setMonthlyTotal] = useState('');
  const [catLimits, setCatLimits] = useState<Record<string, string>>({});
  const [savingBudgets, setSavingBudgets] = useState(false);
  const [savedToast, setSavedToast] = useState('');

  // Goal creation modal
  const [goalModal, setGoalModal] = useState(false);
  const [goalTitle, setGoalTitle] = useState('');
  const [goalTarget, setGoalTarget] = useState('');
  const [goalCurrent, setGoalCurrent] = useState('');

  // Contribute modal
  const [contribGoal, setContribGoal] = useState<any>(null);
  const [contribAmt, setContribAmt] = useState('100');
  const [celebrateGoal, setCelebrateGoal] = useState<string | null>(null);

  useEffect(() => {
    if (snapshot) {
      setMonthlyTotal(String(snapshot.summary.totalMonthlyBudget || ''));
      const map: Record<string, string> = {};
      for (const row of snapshot.categoryBreakdown) {
        map[row.category] = row.budgetLimit ? String(row.budgetLimit) : '';
      }
      setCatLimits(map);
    }
  }, [snapshot]);

  const handleSaveBudgets = async () => {
    setSavingBudgets(true);
    setSavedToast('');
    try {
      const numericCats: Record<string, number> = {};
      for (const [k, v] of Object.entries(catLimits)) {
        numericCats[k] = Number(v) || 0;
      }
      await apiRequest('/budgets', {
        method: 'PUT',
        body: {
          monthlyBudgetTotal: Number(monthlyTotal) || 0,
          categoryBudgets: numericCats,
        },
      });
      await refreshDashboard();
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      setSavedToast('Budgets updated!');
      setTimeout(() => setSavedToast(''), 2500);
    } finally {
      setSavingBudgets(false);
    }
  };

  const handleCreateGoal = async () => {
    if (!goalTitle.trim() || !(Number(goalTarget) > 0)) return;
    await apiRequest('/goals', {
      method: 'POST',
      body: {
        title: goalTitle.trim(),
        targetAmount: Number(goalTarget),
        currentAmount: Number(goalCurrent) || 0,
      },
    });
    await refreshDashboard();
    setGoalTitle('');
    setGoalTarget('');
    setGoalCurrent('');
    setGoalModal(false);
  };

  const handleContribute = async () => {
    if (!contribGoal || !(Number(contribAmt) > 0)) return;
    const res = await apiRequest<{ justCompleted: boolean }>(`/goals/${contribGoal.id}/contribute`, {
      method: 'POST',
      body: { amount: Number(contribAmt) },
    });
    await Promise.all([refreshDashboard(), refreshNotifications()]);
    const title = contribGoal.title;
    setContribGoal(null);
    if (res.justCompleted) {
      setCelebrateGoal(title);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      await triggerLocalNotification(`Goal Reached: ${title}!`, 'You hit 100% of your savings target!', 'BudgetGoals');
    } else {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    }
  };

  const s = snapshot?.summary;
  const income = Math.max(s?.totalMonthlyIncome || 1, 1);
  const essentialsAmt = s?.totalMonthlyExpenses || 0;
  const savingsAmt = s?.recommendedSavings || 0;
  const spendingRoom = Math.max(0, (s?.availableBalance || 0) - savingsAmt);

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView contentContainerStyle={styles.container}>
        <Text style={styles.title}>Budgets & Goals</Text>
        <Text style={styles.subtitle}>Plan where your paycheck goes and celebrate every milestone.</Text>

        {/* Paycheck Split Visualization */}
        <View style={[styles.card, SHADOWS.card]}>
          <Text style={styles.cardHeading}>Your Monthly Paycheck Split</Text>
          <View style={styles.splitBar}>
            <View
              style={{
                flex: Math.max(essentialsAmt / income, 0.08),
                backgroundColor: COLORS.turquoise,
              }}
            />
            <View
              style={{
                flex: Math.max(savingsAmt / income, 0.06),
                backgroundColor: COLORS.lavender,
              }}
            />
            <View
              style={{
                flex: Math.max(spendingRoom / income, 0.06),
                backgroundColor: COLORS.yellow,
              }}
            />
          </View>
          <View style={styles.splitLegend}>
            <View style={styles.legendChip}>
              <View style={[styles.dot, { backgroundColor: COLORS.turquoise }]} />
              <Text style={styles.legendText}>Expenses ${essentialsAmt.toLocaleString()}</Text>
            </View>
            <View style={styles.legendChip}>
              <View style={[styles.dot, { backgroundColor: COLORS.lavender }]} />
              <Text style={styles.legendText}>Target Save ${savingsAmt.toLocaleString()}</Text>
            </View>
            <View style={styles.legendChip}>
              <View style={[styles.dot, { backgroundColor: COLORS.yellow }]} />
              <Text style={styles.legendText}>Flexible ${spendingRoom.toLocaleString()}</Text>
            </View>
          </View>
        </View>

        {/* Monthly & Category Budgets */}
        <View style={[styles.card, SHADOWS.card]}>
          <View style={styles.rowBetween}>
            <Text style={styles.cardHeading}>Monthly Budget Target</Text>
            <Text
              style={[
                styles.remText,
                { color: (s?.budgetRemaining || 0) >= 0 ? COLORS.turquoiseDeep : COLORS.danger },
              ]}
            >
              {(s?.budgetRemaining || 0) >= 0
                ? `$${(s?.budgetRemaining || 0).toLocaleString()} left`
                : `$${Math.abs(s?.budgetRemaining || 0).toLocaleString()} over`}
            </Text>
          </View>

          <View style={styles.totalInputRow}>
            <Text style={styles.dollarSign}>$</Text>
            <TextInput
              value={monthlyTotal}
              onChangeText={setMonthlyTotal}
              keyboardType="numeric"
              placeholder="3500"
              style={styles.totalInput}
            />
          </View>

          <Text style={[styles.cardHeading, { marginTop: 6 }]}>Category Budgets</Text>
          {(snapshot?.categoryBreakdown || []).map((row) => {
            const meta = EXPENSE_CATEGORY_META[row.category] || EXPENSE_CATEGORY_META.other;
            const limit = Number(catLimits[row.category] || 0);
            const pct = limit > 0 ? Math.min(100, Math.round((row.amount / limit) * 100)) : 0;
            const over = limit > 0 && row.amount > limit;
            return (
              <View key={row.category} style={styles.catBudgetRow}>
                <View style={styles.catTop}>
                  <View style={[styles.iconTile, { backgroundColor: meta.bg }]}>
                    <Ionicons name={meta.icon as any} size={16} color={meta.color} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.catName}>{row.label}</Text>
                    <Text style={[styles.catSub, over && { color: COLORS.danger }]}>
                      Spent ${row.amount.toLocaleString()}
                      {limit > 0
                        ? over
                          ? ` · $${(row.amount - limit).toLocaleString()} over`
                          : ` · $${(limit - row.amount).toLocaleString()} left`
                        : ''}
                    </Text>
                  </View>
                  <View style={styles.limitBox}>
                    <Text style={styles.limitPrefix}>$</Text>
                    <TextInput
                      value={catLimits[row.category] || ''}
                      onChangeText={(v) => setCatLimits({ ...catLimits, [row.category]: v })}
                      placeholder="Limit"
                      keyboardType="numeric"
                      style={styles.limitInput}
                    />
                  </View>
                </View>
                {limit > 0 && (
                  <View style={styles.track}>
                    <View
                      style={[
                        styles.fill,
                        { width: `${pct}%`, backgroundColor: over ? COLORS.coral : COLORS.turquoise },
                      ]}
                    />
                  </View>
                )}
              </View>
            );
          })}

          <Pressable onPress={handleSaveBudgets} disabled={savingBudgets} style={[styles.saveBtn, SHADOWS.soft]}>
            <Text style={styles.saveBtnText}>
              {savingBudgets ? 'Saving...' : savedToast || 'Save Budget Plan'}
            </Text>
          </Pressable>
        </View>

        {/* Savings Goals */}
        <View style={[styles.card, SHADOWS.card]}>
          <View style={styles.rowBetween}>
            <Text style={styles.cardHeading}>Savings Goals</Text>
            <Pressable onPress={() => setGoalModal(true)} style={styles.newGoalPill}>
              <Ionicons name="add" size={16} color={COLORS.turquoiseDeep} />
              <Text style={styles.newGoalText}>New Goal</Text>
            </Pressable>
          </View>

          {(snapshot?.goals || []).map((g) => {
            const pct = g.target_amount > 0 ? Math.min(100, Math.round((g.current_amount / g.target_amount) * 100)) : 0;
            return (
              <View key={g.id} style={styles.goalCard}>
                <View style={styles.rowBetween}>
                  <Text style={styles.goalTitle}>
                    {g.title} {g.completed ? '🎉' : ''}
                  </Text>
                  <Text style={styles.goalPct}>{pct}%</Text>
                </View>
                <Text style={styles.goalSub}>
                  ${g.current_amount.toLocaleString()} saved of ${g.target_amount.toLocaleString()}
                </Text>
                <View style={styles.track}>
                  <View
                    style={[
                      styles.fill,
                      { width: `${pct}%`, backgroundColor: g.color || COLORS.turquoise },
                    ]}
                  />
                </View>
                <View style={styles.goalActions}>
                  <Pressable
                    onPress={() => {
                      setContribGoal(g);
                      setContribAmt('100');
                    }}
                    style={styles.contribBtn}
                  >
                    <Ionicons name="add-circle-outline" size={16} color={COLORS.turquoiseDeep} />
                    <Text style={styles.contribText}>Add Contribution</Text>
                  </Pressable>
                  <Pressable
                    onPress={async () => {
                      await apiRequest(`/goals/${g.id}`, { method: 'DELETE' });
                      await refreshDashboard();
                    }}
                  >
                    <Ionicons name="trash-outline" size={17} color={COLORS.inkSoft} />
                  </Pressable>
                </View>
              </View>
            );
          })}
        </View>
      </ScrollView>

      {/* New Goal Modal */}
      <Modal visible={goalModal} transparent animationType="slide">
        <View style={styles.modalBackdrop}>
          <View style={styles.modalSheet}>
            <View style={styles.rowBetween}>
              <Text style={styles.modalTitle}>Create Savings Goal</Text>
              <Pressable onPress={() => setGoalModal(false)}>
                <Ionicons name="close" size={22} color={COLORS.ink} />
              </Pressable>
            </View>
            <TextInput
              value={goalTitle}
              onChangeText={setGoalTitle}
              placeholder="Goal title (e.g. Emergency Fund)"
              style={styles.modalInput}
            />
            <TextInput
              value={goalTarget}
              onChangeText={setGoalTarget}
              placeholder="Target amount ($)"
              keyboardType="numeric"
              style={styles.modalInput}
            />
            <TextInput
              value={goalCurrent}
              onChangeText={setGoalCurrent}
              placeholder="Starting amount ($)"
              keyboardType="numeric"
              style={styles.modalInput}
            />
            <Pressable onPress={handleCreateGoal} style={[styles.saveBtn, SHADOWS.soft]}>
              <Text style={styles.saveBtnText}>Create Goal</Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      {/* Contribute Modal */}
      <Modal visible={Boolean(contribGoal)} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <View style={styles.modalSheet}>
            <Text style={styles.modalTitle}>Contribute to {contribGoal?.title}</Text>
            <TextInput
              value={contribAmt}
              onChangeText={setContribAmt}
              keyboardType="numeric"
              placeholder="100"
              style={styles.modalInput}
            />
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Pressable onPress={() => setContribGoal(null)} style={[styles.cancelBtn, { flex: 1 }]}>
                <Text style={styles.cancelText}>Cancel</Text>
              </Pressable>
              <Pressable onPress={handleContribute} style={[styles.saveBtn, { flex: 1 }]}>
                <Text style={styles.saveBtnText}>Add Savings</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      {/* Goal Celebration Modal */}
      <Modal visible={Boolean(celebrateGoal)} transparent animationType="fade">
        <View style={styles.celebBackdrop}>
          <View style={[styles.celebCard, SHADOWS.card]}>
            <NemoAvatar size={115} expression="celebrating" speech="You did it!" />
            <Text style={styles.celebTitle}>Goal Reached!</Text>
            <Text style={styles.celebSub}>
              Amazing consistency! You completed your &quot;{celebrateGoal}&quot; savings goal.
            </Text>
            <Pressable onPress={() => setCelebrateGoal(null)} style={[styles.saveBtn, { width: '100%' }]}>
              <Text style={styles.saveBtnText}>Keep Going!</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.paper },
  container: { paddingHorizontal: 18, paddingBottom: 32, gap: 14, paddingTop: 10 },
  title: { fontSize: 26, fontWeight: '900', color: COLORS.ink, letterSpacing: -0.5 },
  subtitle: { fontSize: 13.5, color: COLORS.inkMuted, marginTop: -8 },
  card: {
    backgroundColor: COLORS.card,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.line,
    padding: 16,
    gap: 12,
  },
  cardHeading: { fontSize: 16.5, fontWeight: '900', color: COLORS.ink },
  splitBar: { flexDirection: 'row', height: 14, borderRadius: 7, overflow: 'hidden', gap: 2 },
  splitLegend: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  legendChip: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 9, height: 9, borderRadius: 5 },
  legendText: { fontSize: 12.5, fontWeight: '700', color: COLORS.ink },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  remText: { fontSize: 13, fontWeight: '800' },
  totalInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.paper,
    borderWidth: 1,
    borderColor: COLORS.line,
    borderRadius: 14,
    paddingHorizontal: 14,
  },
  dollarSign: { fontSize: 22, fontWeight: '900', color: COLORS.inkMuted, marginRight: 4 },
  totalInput: { flex: 1, fontSize: 24, fontWeight: '900', color: COLORS.ink, paddingVertical: 10 },
  catBudgetRow: { gap: 6, paddingVertical: 4 },
  catTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  iconTile: { width: 34, height: 34, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  catName: { fontSize: 14, fontWeight: '800', color: COLORS.ink },
  catSub: { fontSize: 11.5, color: COLORS.inkMuted },
  limitBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.paper,
    borderWidth: 1,
    borderColor: COLORS.line,
    borderRadius: 10,
    paddingHorizontal: 8,
    width: 90,
  },
  limitPrefix: { fontSize: 13, fontWeight: '800', color: COLORS.inkMuted },
  limitInput: { flex: 1, textAlign: 'right', paddingVertical: 6, fontSize: 14, fontWeight: '800', color: COLORS.ink },
  track: { height: 7, borderRadius: 4, backgroundColor: '#EFEAE2', overflow: 'hidden' },
  fill: { height: 7, borderRadius: 4 },
  saveBtn: {
    backgroundColor: COLORS.turquoise,
    borderRadius: RADII.pill,
    paddingVertical: 14,
    alignItems: 'center',
  },
  saveBtnText: { fontSize: 15, fontWeight: '900', color: COLORS.ink },
  newGoalPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.mintSoft,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: RADII.pill,
  },
  newGoalText: { fontSize: 12.5, fontWeight: '800', color: COLORS.turquoiseDeep },
  goalCard: {
    backgroundColor: COLORS.paper,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.line,
    padding: 13,
    gap: 7,
  },
  goalTitle: { fontSize: 15, fontWeight: '900', color: COLORS.ink },
  goalPct: { fontSize: 13.5, fontWeight: '900', color: COLORS.turquoiseDeep },
  goalSub: { fontSize: 12.5, color: COLORS.inkMuted },
  goalActions: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 4 },
  contribBtn: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  contribText: { fontSize: 13, fontWeight: '800', color: COLORS.turquoiseDeep },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(37,50,56,0.4)', justifyContent: 'flex-end' },
  modalSheet: {
    backgroundColor: COLORS.paper,
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    padding: 22,
    gap: 12,
  },
  modalTitle: { fontSize: 19, fontWeight: '900', color: COLORS.ink },
  modalInput: {
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.line,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.ink,
  },
  cancelBtn: {
    backgroundColor: '#EFEAE2',
    borderRadius: RADII.pill,
    paddingVertical: 14,
    alignItems: 'center',
  },
  cancelText: { fontSize: 15, fontWeight: '800', color: COLORS.ink },
  celebBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(37,50,56,0.45)',
    justifyContent: 'center',
    padding: 24,
  },
  celebCard: {
    backgroundColor: COLORS.paper,
    borderRadius: 28,
    padding: 24,
    alignItems: 'center',
    gap: 12,
  },
  celebTitle: { fontSize: 24, fontWeight: '900', color: COLORS.ink },
  celebSub: { fontSize: 14.5, lineHeight: 20, color: COLORS.inkMuted, textAlign: 'center' },
});
