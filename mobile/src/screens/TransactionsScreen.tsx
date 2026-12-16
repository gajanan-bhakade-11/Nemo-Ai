import React, { useMemo, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useApp } from '../context/AppContext';
import { apiRequest } from '../services/api';
import { CATEGORY_LIST, COLORS, EXPENSE_CATEGORY_META, RADII, SHADOWS } from '../theme/tokens';
import { CategoryKey } from '../theme/tokens';

const FREQUENCIES = ['monthly', 'biweekly', 'weekly', 'semimonthly', 'annual'];

export const TransactionsScreen: React.FC<{ route?: any; navigation: any }> = ({ route, navigation }) => {
  const { snapshot, refreshDashboard, refreshNotifications, triggerLocalNotification } = useApp();
  const [tab, setTab] = useState<'expenses' | 'income'>(route?.params?.initialTab || 'expenses');
  const [catFilter, setCatFilter] = useState<string>('all');
  const [periodFilter, setPeriodFilter] = useState<'all' | 'this_month' | 'last_month'>('all');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [amount, setAmount] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<CategoryKey>('groceries');
  const [frequency, setFrequency] = useState('monthly');
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [isRecurring, setIsRecurring] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const filteredExpenses = useMemo(() => {
    let list = snapshot?.expenses || [];
    if (catFilter !== 'all') list = list.filter((e) => e.category === catFilter);
    if (periodFilter === 'this_month') {
      const ym = new Date().toISOString().slice(0, 7);
      list = list.filter((e) => String(e.date).startsWith(ym));
    } else if (periodFilter === 'last_month') {
      const d = new Date();
      d.setMonth(d.getMonth() - 1);
      const ym = d.toISOString().slice(0, 7);
      list = list.filter((e) => String(e.date).startsWith(ym));
    }
    return list;
  }, [snapshot?.expenses, catFilter, periodFilter]);

  const openAdd = () => {
    setEditingId(null);
    setAmount('');
    setDescription('');
    setCategory('groceries');
    setFrequency('monthly');
    setDate(new Date().toISOString().slice(0, 10));
    setIsRecurring(false);
    setError('');
    setModalOpen(true);
  };

  const openEditExpense = (item: any) => {
    setTab('expenses');
    setEditingId(item.id);
    setAmount(String(item.amount));
    setDescription(item.description);
    setCategory(item.category);
    setDate(item.date);
    setIsRecurring(Boolean(item.is_recurring));
    setError('');
    setModalOpen(true);
  };

  const openEditIncome = (item: any) => {
    setTab('income');
    setEditingId(item.id);
    setAmount(String(item.amount));
    setDescription(item.source);
    setFrequency(item.frequency || 'monthly');
    setDate(item.date);
    setError('');
    setModalOpen(true);
  };

  const handleSave = async () => {
    setError('');
    const num = Number(amount);
    if (!Number.isFinite(num) || num <= 0 || !description.trim()) {
      setError('Please enter a positive amount and description/source.');
      return;
    }
    setSaving(true);
    try {
      if (tab === 'expenses') {
        const endpoint = editingId ? `/expenses/${editingId}` : '/expenses';
        const res = await apiRequest<{ alert?: { title: string; body: string } }>(endpoint, {
          method: editingId ? 'PUT' : 'POST',
          body: { amount: num, category, description: description.trim(), date, isRecurring },
        });
        if (res.alert) {
          await triggerLocalNotification(res.alert.title, res.alert.body, 'BudgetGoals');
        }
      } else {
        const endpoint = editingId ? `/incomes/${editingId}` : '/incomes';
        await apiRequest(endpoint, {
          method: editingId ? 'PUT' : 'POST',
          body: { amount: num, source: description.trim(), frequency, date },
        });
      }
      await Promise.all([refreshDashboard(), refreshNotifications()]);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      setModalOpen(false);
    } catch (e: any) {
      setError(e?.message || 'Failed to save.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string, kind: 'expenses' | 'income') => {
    const path = kind === 'expenses' ? `/expenses/${id}` : `/incomes/${id}`;
    await apiRequest(path, { method: 'DELETE' });
    await refreshDashboard();
    Haptics.selectionAsync().catch(() => {});
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <View style={styles.header}>
        <Text style={styles.title}>Money Activity</Text>
        <View style={styles.headerBtns}>
          <Pressable onPress={() => navigation.navigate('BankStatement')} style={styles.pdfBtn}>
            <Ionicons name="document-text-outline" size={16} color={COLORS.turquoiseDeep} />
            <Text style={styles.pdfBtnText}>Scan PDF</Text>
          </Pressable>
          <Pressable onPress={openAdd} style={styles.addBtn}>
            <Ionicons name="add" size={20} color={COLORS.ink} />
            <Text style={styles.addBtnText}>Add</Text>
          </Pressable>
        </View>
      </View>

      {/* Expenses vs Income Switch */}
      <View style={styles.segmentWrap}>
        <Pressable
          onPress={() => setTab('expenses')}
          style={[styles.segBtn, tab === 'expenses' && styles.segActive]}
        >
          <Text style={[styles.segText, tab === 'expenses' && styles.segTextActive]}>
            Expenses ({(snapshot?.expenses || []).length})
          </Text>
        </Pressable>
        <Pressable
          onPress={() => setTab('income')}
          style={[styles.segBtn, tab === 'income' && styles.segActive]}
        >
          <Text style={[styles.segText, tab === 'income' && styles.segTextActive]}>
            Income ({(snapshot?.incomes || []).length})
          </Text>
        </Pressable>
      </View>

      {tab === 'expenses' && (
        <View style={styles.filtersBlock}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
            {(['all', 'this_month', 'last_month'] as const).map((p) => (
              <Pressable
                key={p}
                onPress={() => setPeriodFilter(p)}
                style={[styles.filterPill, periodFilter === p && styles.filterPillActive]}
              >
                <Text style={[styles.filterText, periodFilter === p && styles.filterTextActive]}>
                  {p === 'all' ? 'All Time' : p === 'this_month' ? 'This Month' : 'Last Month'}
                </Text>
              </Pressable>
            ))}
          </ScrollView>

          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
            <Pressable
              onPress={() => setCatFilter('all')}
              style={[styles.filterPill, catFilter === 'all' && styles.filterPillActive]}
            >
              <Text style={[styles.filterText, catFilter === 'all' && styles.filterTextActive]}>
                All Categories
              </Text>
            </Pressable>
            {CATEGORY_LIST.map((c) => (
              <Pressable
                key={c}
                onPress={() => setCatFilter(c)}
                style={[styles.filterPill, catFilter === c && styles.filterPillActive]}
              >
                <Text style={[styles.filterText, catFilter === c && styles.filterTextActive]}>
                  {EXPENSE_CATEGORY_META[c].label}
                </Text>
              </Pressable>
            ))}
          </ScrollView>
        </View>
      )}

      <ScrollView contentContainerStyle={styles.list}>
        {tab === 'expenses' ? (
          filteredExpenses.length === 0 ? (
            <View style={styles.emptyCard}>
              <Text style={styles.emptyTitle}>No matching expenses</Text>
              <Text style={styles.emptySub}>Tap &quot;+ Add&quot; or scan a bank statement PDF to log expenses.</Text>
            </View>
          ) : (
            filteredExpenses.map((item) => {
              const meta = EXPENSE_CATEGORY_META[item.category] || EXPENSE_CATEGORY_META.other;
              return (
                <Pressable key={item.id} onPress={() => openEditExpense(item)} style={[styles.rowCard, SHADOWS.card]}>
                  <View style={[styles.iconTile, { backgroundColor: meta.bg }]}>
                    <Ionicons name={meta.icon as any} size={18} color={meta.color} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.rowTitle}>{item.description}</Text>
                    <Text style={styles.rowSub}>
                      {meta.label} · {item.date}
                      {item.is_recurring ? ' · Recurring' : ''}
                    </Text>
                  </View>
                  <View style={styles.rowRight}>
                    <Text style={styles.rowAmt}>-${Number(item.amount).toLocaleString()}</Text>
                    <Pressable onPress={() => handleDelete(item.id, 'expenses')} hitSlop={8}>
                      <Ionicons name="trash-outline" size={16} color={COLORS.inkSoft} />
                    </Pressable>
                  </View>
                </Pressable>
              );
            })
          )
        ) : (snapshot?.incomes || []).length === 0 ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyTitle}>No recorded income entries yet</Text>
            <Text style={styles.emptySub}>Tap &quot;+ Add&quot; to record a paycheck or side income.</Text>
          </View>
        ) : (
          (snapshot?.incomes || []).map((item) => (
            <Pressable key={item.id} onPress={() => openEditIncome(item)} style={[styles.rowCard, SHADOWS.card]}>
              <View style={[styles.iconTile, { backgroundColor: COLORS.mintSoft }]}>
                <Ionicons name="cash-outline" size={18} color={COLORS.turquoiseDeep} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.rowTitle}>{item.source}</Text>
                <Text style={styles.rowSub}>
                  {item.frequency} · {item.date}
                </Text>
              </View>
              <View style={styles.rowRight}>
                <Text style={[styles.rowAmt, { color: COLORS.turquoiseDeep }]}>
                  +${Number(item.amount).toLocaleString()}
                </Text>
                <Pressable onPress={() => handleDelete(item.id, 'income')} hitSlop={8}>
                  <Ionicons name="trash-outline" size={16} color={COLORS.inkSoft} />
                </Pressable>
              </View>
            </Pressable>
          ))
        )}
      </ScrollView>

      {/* Add / Edit Modal */}
      <Modal visible={modalOpen} animationType="slide" transparent>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>
                {editingId ? 'Edit' : 'Add'} {tab === 'expenses' ? 'Expense' : 'Income'}
              </Text>
              <Pressable onPress={() => setModalOpen(false)}>
                <Ionicons name="close" size={24} color={COLORS.ink} />
              </Pressable>
            </View>

            <Text style={styles.label}>Amount ($)</Text>
            <TextInput
              value={amount}
              onChangeText={setAmount}
              placeholder="0.00"
              keyboardType="numeric"
              style={styles.input}
            />

            <Text style={styles.label}>{tab === 'expenses' ? 'Description' : 'Income Source'}</Text>
            <TextInput
              value={description}
              onChangeText={setDescription}
              placeholder={tab === 'expenses' ? 'e.g. Trader Joe’s Groceries' : 'e.g. Primary Salary'}
              style={styles.input}
            />

            {tab === 'expenses' ? (
              <>
                <Text style={styles.label}>Category</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                  {CATEGORY_LIST.map((c) => (
                    <Pressable
                      key={c}
                      onPress={() => setCategory(c)}
                      style={[styles.filterPill, category === c && styles.filterPillActive]}
                    >
                      <Text style={[styles.filterText, category === c && styles.filterTextActive]}>
                        {EXPENSE_CATEGORY_META[c].label}
                      </Text>
                    </Pressable>
                  ))}
                </ScrollView>
                <View style={styles.switchRow}>
                  <Text style={styles.label}>Recurring monthly charge</Text>
                  <Switch
                    value={isRecurring}
                    onValueChange={setIsRecurring}
                    trackColor={{ true: COLORS.turquoise }}
                  />
                </View>
              </>
            ) : (
              <>
                <Text style={styles.label}>Payment Frequency</Text>
                <View style={styles.freqRow}>
                  {FREQUENCIES.map((f) => (
                    <Pressable
                      key={f}
                      onPress={() => setFrequency(f)}
                      style={[styles.filterPill, frequency === f && styles.filterPillActive]}
                    >
                      <Text style={[styles.filterText, frequency === f && styles.filterTextActive]}>{f}</Text>
                    </Pressable>
                  ))}
                </View>
              </>
            )}

            <Text style={styles.label}>Date (YYYY-MM-DD)</Text>
            <TextInput value={date} onChangeText={setDate} style={styles.input} />

            {error ? <Text style={styles.errText}>{error}</Text> : null}

            <Pressable onPress={handleSave} disabled={saving} style={[styles.saveBtn, SHADOWS.soft]}>
              <Text style={styles.saveBtnText}>{saving ? 'Saving...' : 'Save Entry'}</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.paper },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 12,
  },
  title: { fontSize: 25, fontWeight: '900', color: COLORS.ink, letterSpacing: -0.5 },
  headerBtns: { flexDirection: 'row', gap: 8 },
  pdfBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: COLORS.mintSoft,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: RADII.pill,
  },
  pdfBtnText: { fontSize: 13, fontWeight: '800', color: COLORS.turquoiseDeep },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.turquoise,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: RADII.pill,
  },
  addBtnText: { fontSize: 13.5, fontWeight: '900', color: COLORS.ink },
  segmentWrap: {
    flexDirection: 'row',
    marginHorizontal: 18,
    backgroundColor: '#EFEAE2',
    borderRadius: RADII.pill,
    padding: 4,
    marginBottom: 10,
  },
  segBtn: { flex: 1, paddingVertical: 9, borderRadius: RADII.pill, alignItems: 'center' },
  segActive: { backgroundColor: COLORS.card },
  segText: { fontSize: 13.5, fontWeight: '700', color: COLORS.inkMuted },
  segTextActive: { color: COLORS.ink, fontWeight: '900' },
  filtersBlock: { gap: 8, marginBottom: 8 },
  filterRow: { paddingHorizontal: 18, gap: 8 },
  filterPill: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.line,
  },
  filterPillActive: { backgroundColor: COLORS.ink, borderColor: COLORS.ink },
  filterText: { fontSize: 12, fontWeight: '700', color: COLORS.inkMuted },
  filterTextActive: { color: '#FFFFFF' },
  list: { paddingHorizontal: 18, paddingBottom: 30, gap: 10, paddingTop: 4 },
  rowCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: COLORS.card,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.line,
    padding: 13,
  },
  iconTile: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  rowTitle: { fontSize: 14.5, fontWeight: '800', color: COLORS.ink },
  rowSub: { fontSize: 12, color: COLORS.inkMuted, marginTop: 2 },
  rowRight: { alignItems: 'flex-end', gap: 6 },
  rowAmt: { fontSize: 15, fontWeight: '900', color: COLORS.ink },
  emptyCard: {
    backgroundColor: COLORS.card,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.line,
    padding: 24,
    alignItems: 'center',
    gap: 6,
  },
  emptyTitle: { fontSize: 16, fontWeight: '900', color: COLORS.ink },
  emptySub: { fontSize: 13, color: COLORS.inkMuted, textAlign: 'center' },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(37,50,56,0.4)', justifyContent: 'flex-end' },
  modalSheet: {
    backgroundColor: COLORS.paper,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    padding: 22,
    gap: 10,
  },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 },
  modalTitle: { fontSize: 20, fontWeight: '900', color: COLORS.ink },
  label: { fontSize: 12.5, fontWeight: '800', color: COLORS.ink },
  input: {
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.line,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.ink,
  },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginVertical: 4 },
  freqRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  errText: { color: COLORS.danger, fontSize: 13, fontWeight: '700' },
  saveBtn: {
    backgroundColor: COLORS.turquoise,
    borderRadius: RADII.pill,
    paddingVertical: 15,
    alignItems: 'center',
    marginTop: 6,
  },
  saveBtnText: { fontSize: 15.5, fontWeight: '900', color: COLORS.ink },
});
