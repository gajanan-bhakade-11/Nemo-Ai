import React, { useState } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { DataBadge } from '../components/DataBadge';
import { ExpenseDonutChart } from '../components/ExpenseDonutChart';
import { NemoAvatar } from '../components/NemoAvatar';
import { useApp } from '../context/AppContext';
import { COLORS, EXPENSE_CATEGORY_META, RADII, SHADOWS } from '../theme/tokens';

export const DashboardScreen: React.FC<{ navigation: any }> = ({ navigation }) => {
  const { user, snapshot, notifications, refreshDashboard, refreshNotifications } = useApp();
  const [refreshing, setRefreshing] = useState(false);

  const onRefresh = async () => {
    setRefreshing(true);
    await Promise.all([refreshDashboard(), refreshNotifications()]);
    setRefreshing(false);
  };

  const firstName = (snapshot?.profile?.name || user?.name || 'Friend').split(' ')[0];
  const s = snapshot?.summary;
  const unreadCount = notifications.filter((n) => !n.read).length;

  const nemoMood =
    !s || s.totalMonthlyIncome === 0
      ? 'curious'
      : s.availableBalance < 0
      ? 'concerned'
      : snapshot?.goals?.some((g) => g.completed)
      ? 'celebrating'
      : 'happy';

  const nemoBannerText = !s
    ? "Let's load your financial snapshot."
    : s.totalMonthlyIncome === 0
    ? 'Add your income or upload a statement so I can map out your month.'
    : s.availableBalance >= 0
    ? `You have $${s.availableBalance.toLocaleString()} left this month. About $${s.recommendedSavings.toLocaleString()} could go straight toward savings!`
    : `Spending is $${Math.abs(s.availableBalance).toLocaleString()} above income this month. Want to review your top categories together?`;

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView
        contentContainerStyle={styles.container}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={COLORS.turquoise} />}
      >
        {/* Top Bar */}
        <View style={styles.topRow}>
          <View style={styles.brandRow}>
            <View style={styles.brandTile}>
              <Ionicons name="sparkles" size={16} color="#FFFFFF" />
            </View>
            <Text style={styles.brandText}>Nemo</Text>
          </View>
          <View style={styles.topActions}>
            <Pressable
              onPress={() => navigation.navigate('BankStatement')}
              style={styles.iconPillBtn}
            >
              <Ionicons name="document-attach-outline" size={16} color={COLORS.turquoiseDeep} />
              <Text style={styles.iconPillText}>PDF</Text>
            </Pressable>
            <Pressable
              onPress={() => navigation.navigate('Notifications')}
              style={styles.bellBtn}
            >
              <Ionicons name="notifications-outline" size={20} color={COLORS.ink} />
              {unreadCount > 0 && (
                <View style={styles.unreadDot}>
                  <Text style={styles.unreadText}>{unreadCount > 9 ? '9+' : unreadCount}</Text>
                </View>
              )}
            </Pressable>
          </View>
        </View>

        <Text style={styles.greeting}>Hello, {firstName}.</Text>
        <Text style={styles.subGreeting}>
          {snapshot?.activeMonth ? `Overview for ${snapshot.activeMonth}` : 'Your personal finance overview'}
        </Text>

        {/* Contextual Nemo Companion Card */}
        <Pressable
          onPress={() => navigation.navigate('NemoChat')}
          style={[styles.nemoCard, SHADOWS.card]}
        >
          <NemoAvatar size={64} expression={nemoMood} interactive={false} />
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={styles.nemoCardLabel}>NEMO&apos;S TAKE</Text>
            <Text style={styles.nemoCardMsg}>{nemoBannerText}</Text>
            <View style={styles.askRow}>
              <Text style={styles.askLink}>Ask Nemo a question</Text>
              <Ionicons name="arrow-forward" size={14} color={COLORS.turquoiseDeep} />
            </View>
          </View>
        </Pressable>

        {/* Income & Expenses 2-Column */}
        <View style={styles.twoCol}>
          <Pressable
            onPress={() => navigation.navigate('Activity', { initialTab: 'income' })}
            style={[styles.statCard, SHADOWS.card]}
          >
            <Text style={styles.statTitle}>Monthly Income</Text>
            <Text style={styles.statValue}>${(s?.totalMonthlyIncome || 0).toLocaleString()}</Text>
            <DataBadge
              type={s?.incomeSourceType || 'NONE'}
              label={s?.incomeSourceType === 'ACTUAL' ? 'ACTUAL' : s?.incomeSourceType === 'ESTIMATE' ? 'ESTIMATE' : 'NOT SET'}
            />
          </Pressable>

          <Pressable
            onPress={() => navigation.navigate('Activity', { initialTab: 'expenses' })}
            style={[styles.statCard, SHADOWS.card]}
          >
            <Text style={styles.statTitle}>Monthly Expenses</Text>
            <Text style={styles.statValue}>${(s?.totalMonthlyExpenses || 0).toLocaleString()}</Text>
            <DataBadge
              type={s?.expenseSourceType || 'NONE'}
              label={s?.expenseSourceType === 'ACTUAL' ? 'ACTUAL' : s?.expenseSourceType === 'ESTIMATE' ? 'ESTIMATE' : 'NOT SET'}
            />
          </Pressable>
        </View>

        {/* Available Balance Highlight Card */}
        <View style={[styles.balanceCard, SHADOWS.card]}>
          <View style={styles.balanceHeader}>
            <View>
              <Text style={styles.balanceLabel}>Available Balance Left This Month</Text>
              <Text
                style={[
                  styles.balanceValue,
                  (s?.availableBalance || 0) < 0 && { color: COLORS.danger },
                ]}
              >
                {(s?.availableBalance || 0) < 0 ? '-' : ''}$
                {Math.abs(s?.availableBalance || 0).toLocaleString()}
              </Text>
            </View>
            <View style={styles.savingsPill}>
              <Text style={styles.savingsPillLabel}>Total Savings</Text>
              <Text style={styles.savingsPillVal}>${(s?.totalSavings || 0).toLocaleString()}</Text>
            </View>
          </View>
          <DataBadge type={s?.balanceSourceType || 'CALCULATED'} />
        </View>

        {/* Budget & Subscriptions Quick Strip */}
        <View style={styles.quickStrip}>
          <Pressable onPress={() => navigation.navigate('Budget')} style={styles.quickBox}>
            <Text style={styles.quickTitle}>Monthly Budget</Text>
            <Text style={styles.quickVal}>${(s?.totalMonthlyBudget || 0).toLocaleString()}</Text>
            <Text
              style={[
                styles.quickSub,
                { color: (s?.budgetRemaining || 0) >= 0 ? COLORS.turquoiseDeep : COLORS.danger },
              ]}
            >
              {(s?.budgetRemaining || 0) >= 0
                ? `$${(s?.budgetRemaining || 0).toLocaleString()} remaining`
                : `$${Math.abs(s?.budgetRemaining || 0).toLocaleString()} over`}
            </Text>
          </Pressable>
          <Pressable onPress={() => navigation.navigate('Activity')} style={styles.quickBox}>
            <Text style={styles.quickTitle}>Subscriptions</Text>
            <Text style={styles.quickVal}>${(s?.subscriptionsTotal || 0).toLocaleString()}/mo</Text>
            <Text style={styles.quickSub}>Recurring detected</Text>
          </Pressable>
        </View>

        {/* Expense Breakdown */}
        <View style={[styles.sectionCard, SHADOWS.card]}>
          <View style={styles.sectionHeaderRow}>
            <View>
              <Text style={styles.sectionTitle}>Where the month goes</Text>
              <Text style={styles.sectionSub}>
                {s?.expenseSourceType === 'ACTUAL'
                  ? 'From your logged & statement transactions'
                  : 'From your onboarding estimates'}
              </Text>
            </View>
            <Pressable onPress={() => navigation.navigate('Activity')}>
              <Text style={styles.linkText}>Manage</Text>
            </Pressable>
          </View>

          <ExpenseDonutChart
            categories={snapshot?.categoryBreakdown || []}
            total={(snapshot?.categoryBreakdown || []).reduce((acc, c) => acc + c.amount, 0)}
          />

          <View style={styles.barsWrap}>
            {(snapshot?.categoryBreakdown || [])
              .filter((c) => c.amount > 0)
              .sort((a, b) => b.amount - a.amount)
              .slice(0, 5)
              .map((cat) => {
                const meta = EXPENSE_CATEGORY_META[cat.category] || EXPENSE_CATEGORY_META.other;
                const over = cat.budgetLimit > 0 && cat.amount > cat.budgetLimit;
                return (
                  <View key={cat.category} style={styles.barItem}>
                    <View style={styles.barLabelRow}>
                      <Text style={styles.barName}>{cat.label}</Text>
                      <Text style={[styles.barAmt, over && { color: COLORS.danger }]}>
                        ${cat.amount.toLocaleString()}
                        {cat.budgetLimit > 0 ? ` / $${cat.budgetLimit.toLocaleString()}` : ''}
                      </Text>
                    </View>
                    <View style={styles.barTrack}>
                      <View
                        style={[
                          styles.barFill,
                          {
                            width: `${Math.min(100, Math.max(6, cat.percentOfTotal))}%`,
                            backgroundColor: over ? COLORS.coral : meta.color,
                          },
                        ]}
                      />
                    </View>
                  </View>
                );
              })}
          </View>
        </View>

        {/* AI Insights */}
        {snapshot?.insights && snapshot.insights.length > 0 && (
          <View style={styles.sectionBlock}>
            <Text style={styles.blockHeading}>AI Financial Insights</Text>
            {snapshot.insights.map((ins) => (
              <View
                key={ins.id}
                style={[
                  styles.insightCard,
                  ins.type === 'warning'
                    ? { backgroundColor: COLORS.coralSoft, borderColor: COLORS.coral }
                    : ins.type === 'positive'
                    ? { backgroundColor: COLORS.mintSoft, borderColor: COLORS.turquoise }
                    : { backgroundColor: COLORS.yellowSoft, borderColor: COLORS.yellow },
                ]}
              >
                <Ionicons
                  name={
                    ins.type === 'warning'
                      ? 'warning-outline'
                      : ins.type === 'positive'
                      ? 'trending-up-outline'
                      : 'bulb-outline'
                  }
                  size={20}
                  color={
                    ins.type === 'warning'
                      ? COLORS.danger
                      : ins.type === 'positive'
                      ? COLORS.turquoiseDeep
                      : COLORS.warningText
                  }
                />
                <View style={{ flex: 1 }}>
                  <Text style={styles.insightTitle}>{ins.title}</Text>
                  <Text style={styles.insightBody}>{ins.body}</Text>
                </View>
              </View>
            ))}
          </View>
        )}

        {/* Savings Goals */}
        <View style={[styles.sectionCard, SHADOWS.card]}>
          <View style={styles.sectionHeaderRow}>
            <Text style={styles.sectionTitle}>Savings Goals</Text>
            <Pressable onPress={() => navigation.navigate('Budget')}>
              <Text style={styles.linkText}>Update</Text>
            </Pressable>
          </View>

          {(snapshot?.goals || []).length === 0 ? (
            <Pressable onPress={() => navigation.navigate('Budget')} style={styles.emptyGoalBtn}>
              <Ionicons name="add-circle-outline" size={20} color={COLORS.turquoiseDeep} />
              <Text style={styles.emptyGoalText}>Create your first savings goal</Text>
            </Pressable>
          ) : (
            (snapshot?.goals || []).map((g) => {
              const pct = g.target_amount > 0 ? Math.min(100, Math.round((g.current_amount / g.target_amount) * 100)) : 0;
              return (
                <View key={g.id} style={styles.goalRow}>
                  <View style={styles.barLabelRow}>
                    <Text style={styles.barName}>{g.title}</Text>
                    <Text style={styles.barAmt}>
                      ${g.current_amount.toLocaleString()} / ${g.target_amount.toLocaleString()} ({pct}%)
                    </Text>
                  </View>
                  <View style={styles.barTrack}>
                    <View
                      style={[
                        styles.barFill,
                        { width: `${pct}%`, backgroundColor: g.color || COLORS.turquoise },
                      ]}
                    />
                  </View>
                </View>
              );
            })
          )}
        </View>

        {/* Recent Transactions */}
        <View style={[styles.sectionCard, SHADOWS.card]}>
          <View style={styles.sectionHeaderRow}>
            <Text style={styles.sectionTitle}>Recent Transactions</Text>
            <Pressable onPress={() => navigation.navigate('Activity')}>
              <Text style={styles.linkText}>See all</Text>
            </Pressable>
          </View>
          {(snapshot?.recentTransactions || []).length === 0 ? (
            <Text style={styles.emptyTxText}>
              No actual transactions recorded yet. Add an income/expense or upload a PDF statement!
            </Text>
          ) : (
            (snapshot?.recentTransactions || []).slice(0, 6).map((tx) => {
              const isIncome = tx.txType === 'income';
              const meta = isIncome
                ? { icon: 'arrow-down-circle-outline', color: COLORS.turquoiseDeep, bg: COLORS.mintSoft }
                : EXPENSE_CATEGORY_META[tx.category as keyof typeof EXPENSE_CATEGORY_META] || EXPENSE_CATEGORY_META.other;
              return (
                <View key={tx.id} style={styles.txRow}>
                  <View style={[styles.txIcon, { backgroundColor: meta.bg }]}>
                    <Ionicons name={meta.icon as any} size={18} color={meta.color} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.txTitle} numberOfLines={1}>
                      {tx.description}
                    </Text>
                    <Text style={styles.txSub}>{tx.date}</Text>
                  </View>
                  <Text style={[styles.txAmount, { color: isIncome ? COLORS.turquoiseDeep : COLORS.ink }]}>
                    {isIncome ? '+' : '-'}${Number(tx.amount).toLocaleString()}
                  </Text>
                </View>
              );
            })
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.paper },
  container: { paddingHorizontal: 18, paddingBottom: 32, gap: 14 },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 6,
  },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  brandTile: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: COLORS.turquoise,
    alignItems: 'center',
    justifyContent: 'center',
  },
  brandText: { fontSize: 19, fontWeight: '900', color: COLORS.ink, letterSpacing: -0.4 },
  topActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  iconPillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.mintSoft,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: RADII.pill,
  },
  iconPillText: { fontSize: 12, fontWeight: '800', color: COLORS.turquoiseDeep },
  bellBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  unreadDot: {
    position: 'absolute',
    top: -2,
    right: -2,
    minWidth: 17,
    height: 17,
    borderRadius: 9,
    backgroundColor: COLORS.coral,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
  },
  unreadText: { color: '#FFFFFF', fontSize: 10, fontWeight: '900' },
  greeting: { fontSize: 29, fontWeight: '900', color: COLORS.ink, letterSpacing: -0.7, marginTop: 4 },
  subGreeting: { fontSize: 13.5, color: COLORS.inkMuted, marginTop: -8 },
  nemoCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: COLORS.card,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.line,
    padding: 14,
  },
  nemoCardLabel: { fontSize: 10.5, fontWeight: '900', color: COLORS.turquoiseDeep, letterSpacing: 0.7 },
  nemoCardMsg: { fontSize: 13.5, lineHeight: 19, fontWeight: '700', color: COLORS.ink },
  askRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 },
  askLink: { fontSize: 13, fontWeight: '900', color: COLORS.turquoiseDeep },
  twoCol: { flexDirection: 'row', gap: 12 },
  statCard: {
    flex: 1,
    backgroundColor: COLORS.card,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.line,
    padding: 15,
    gap: 6,
  },
  statTitle: { fontSize: 12.5, fontWeight: '700', color: COLORS.inkMuted },
  statValue: { fontSize: 23, fontWeight: '900', color: COLORS.ink, letterSpacing: -0.5 },
  balanceCard: {
    backgroundColor: COLORS.mintSoft,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.turquoise,
    padding: 16,
    gap: 10,
  },
  balanceHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 },
  balanceLabel: { fontSize: 13, fontWeight: '700', color: COLORS.turquoiseDeep },
  balanceValue: { fontSize: 30, fontWeight: '900', color: COLORS.ink, letterSpacing: -0.6, marginTop: 2 },
  savingsPill: {
    backgroundColor: COLORS.card,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 8,
    alignItems: 'flex-end',
  },
  savingsPillLabel: { fontSize: 11, fontWeight: '700', color: COLORS.inkMuted },
  savingsPillVal: { fontSize: 15, fontWeight: '900', color: COLORS.turquoiseDeep },
  quickStrip: { flexDirection: 'row', gap: 12 },
  quickBox: {
    flex: 1,
    backgroundColor: COLORS.card,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.line,
    padding: 14,
    gap: 3,
  },
  quickTitle: { fontSize: 12, fontWeight: '700', color: COLORS.inkMuted },
  quickVal: { fontSize: 18, fontWeight: '900', color: COLORS.ink },
  quickSub: { fontSize: 11.5, fontWeight: '700', color: COLORS.inkMuted },
  sectionCard: {
    backgroundColor: COLORS.card,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.line,
    padding: 16,
    gap: 14,
  },
  sectionHeaderRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  sectionTitle: { fontSize: 17, fontWeight: '900', color: COLORS.ink },
  sectionSub: { fontSize: 12, color: COLORS.inkMuted, marginTop: 1 },
  linkText: { fontSize: 13.5, fontWeight: '800', color: COLORS.turquoiseDeep },
  barsWrap: { gap: 10 },
  barItem: { gap: 5 },
  barLabelRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  barName: { fontSize: 13.5, fontWeight: '800', color: COLORS.ink },
  barAmt: { fontSize: 13, fontWeight: '800', color: COLORS.inkMuted },
  barTrack: { height: 8, borderRadius: 4, backgroundColor: '#EFEAE2', overflow: 'hidden' },
  barFill: { height: 8, borderRadius: 4 },
  sectionBlock: { gap: 10 },
  blockHeading: { fontSize: 17, fontWeight: '900', color: COLORS.ink, marginTop: 2 },
  insightCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    borderRadius: RADII.md,
    borderWidth: 1,
    padding: 14,
  },
  insightTitle: { fontSize: 14, fontWeight: '900', color: COLORS.ink },
  insightBody: { fontSize: 12.5, lineHeight: 18, color: COLORS.ink, marginTop: 2 },
  goalRow: { gap: 6 },
  emptyGoalBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
    borderRadius: 14,
    backgroundColor: COLORS.mintSoft,
  },
  emptyGoalText: { fontSize: 14, fontWeight: '800', color: COLORS.turquoiseDeep },
  emptyTxText: { fontSize: 13.5, lineHeight: 19, color: COLORS.inkMuted },
  txRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  txIcon: { width: 36, height: 36, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  txTitle: { fontSize: 14, fontWeight: '800', color: COLORS.ink },
  txSub: { fontSize: 11.5, color: COLORS.inkMuted },
  txAmount: { fontSize: 14.5, fontWeight: '900' },
});
