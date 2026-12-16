import React, { useState } from 'react';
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
import * as DocumentPicker from 'expo-document-picker';
import * as Haptics from 'expo-haptics';
import { Ionicons } from '@expo/vector-icons';
import { NemoAvatar } from '../components/NemoAvatar';
import { useApp } from '../context/AppContext';
import { apiRequest, getApiBaseUrl, getAuthToken } from '../services/api';
import { CATEGORY_LIST, COLORS, EXPENSE_CATEGORY_META, RADII, SHADOWS } from '../theme/tokens';
import { StatementExtractedItem } from '../types/finance';

export const BankStatementScreen: React.FC<{ navigation: any; route?: any }> = ({
  navigation,
  route,
}) => {
  const { refreshDashboard, setOnboardingCompleted, refreshNotifications } = useApp();
  const fromOnboarding = Boolean(route?.params?.fromOnboarding);

  const [selectedDoc, setSelectedDoc] = useState<{ name: string; size?: number; uri?: string } | null>(null);
  const [stage, setStage] = useState<'idle' | 'uploading' | 'extracting' | 'ready' | 'error'>('idle');
  const [errorMsg, setErrorMsg] = useState('');
  const [statementId, setStatementId] = useState<string | null>(null);
  const [pageCount, setPageCount] = useState(1);
  const [items, setItems] = useState<StatementExtractedItem[]>([]);
  const [saving, setSaving] = useState(false);

  const liveSummary = React.useMemo(() => {
    const active = items.filter((i) => i.included);
    const totalIncome = active
      .filter((i) => i.type === 'income')
      .reduce((s, i) => s + (Number(i.amount) || 0), 0);
    const totalExpenses = active
      .filter((i) => i.type === 'expense')
      .reduce((s, i) => s + (Number(i.amount) || 0), 0);
    return {
      count: active.length,
      totalIncome: Math.round(totalIncome * 100) / 100,
      totalExpenses: Math.round(totalExpenses * 100) / 100,
      net: Math.round((totalIncome - totalExpenses) * 100) / 100,
    };
  }, [items]);

  const handlePickPdf = async () => {
    setErrorMsg('');
    try {
      const res = await DocumentPicker.getDocumentAsync({
        type: 'application/pdf',
        copyToCacheDirectory: true,
      });
      if (res.canceled || !res.assets?.length) return;
      const asset = res.assets[0];
      setSelectedDoc({ name: asset.name, size: asset.size, uri: asset.uri });
      await uploadPickedFile(asset);
    } catch (e: any) {
      setStage('error');
      setErrorMsg(e?.message || 'Could not select PDF file.');
    }
  };

  const uploadPickedFile = async (asset: DocumentPicker.DocumentPickerAsset) => {
    setStage('uploading');
    setErrorMsg('');
    try {
      const formData = new FormData();
      if (Platform.OS === 'web' && (asset as any).file) {
        formData.append('statement', (asset as any).file);
      } else {
        formData.append('statement', {
          uri: asset.uri,
          name: asset.name || 'statement.pdf',
          type: asset.mimeType || 'application/pdf',
        } as any);
      }
      setTimeout(() => setStage((s) => (s === 'uploading' ? 'extracting' : s)), 450);

      const baseUrl = await getApiBaseUrl();
      const token = await getAuthToken();
      const resp = await fetch(`${baseUrl}/statements/upload`, {
        method: 'POST',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: formData,
      });
      const json = await resp.json();
      if (!resp.ok) {
        throw new Error(json?.error || 'Unable to process this PDF bank statement.');
      }
      setStatementId(json.statement.id);
      setPageCount(json.statement.pageCount || 1);
      setItems(json.statement.items || []);
      setStage('ready');
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    } catch (e: any) {
      setStage('error');
      setErrorMsg(e?.message || 'Unable to process this PDF bank statement.');
    }
  };

  const handleUseSamplePdf = async () => {
    setErrorMsg('');
    setSelectedDoc({ name: 'horizon-bank-statement-sample.pdf', size: 3240 });
    setStage('uploading');
    try {
      setTimeout(() => setStage((s) => (s === 'uploading' ? 'extracting' : s)), 350);
      const res = await apiRequest<{ statement: any }>('/statements/upload', {
        method: 'POST',
        body: { useSample: true },
      });
      setStatementId(res.statement.id);
      setPageCount(res.statement.pageCount || 1);
      setItems(res.statement.items || []);
      setStage('ready');
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    } catch (e: any) {
      setStage('error');
      setErrorMsg(e?.message || 'Could not process sample statement.');
    }
  };

  const handleConfirmMerge = async () => {
    if (!statementId) return;
    setSaving(true);
    setErrorMsg('');
    try {
      await apiRequest(`/statements/${statementId}/confirm`, {
        method: 'PUT',
        body: { items },
      });
      if (fromOnboarding) {
        await apiRequest('/onboarding', {
          method: 'PUT',
          body: { onboarding_completed: true },
        });
        setOnboardingCompleted(true);
      }
      await Promise.all([refreshDashboard(), refreshNotifications()]);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      if (!fromOnboarding) navigation.goBack();
    } catch (e: any) {
      setErrorMsg(e?.message || 'Failed to save statement transactions.');
    } finally {
      setSaving(false);
    }
  };

  const updateItem = (id: string, patch: Partial<StatementExtractedItem>) => {
    setItems((prev) => prev.map((it) => (it.id === id ? { ...it, ...patch } : it)));
  };

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.topBar}>
        <Pressable onPress={() => navigation.goBack()} style={styles.backCircle}>
          <Ionicons name="arrow-back" size={20} color={COLORS.ink} />
        </Pressable>
        <Text style={styles.headerTitle}>Bank Statement Upload</Text>
        <View style={{ width: 38 }} />
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.nemoBanner}>
          <NemoAvatar
            size={60}
            expression={
              stage === 'error'
                ? 'concerned'
                : stage === 'uploading' || stage === 'extracting'
                ? 'thinking'
                : stage === 'ready'
                ? 'celebrating'
                : 'curious'
            }
          />
          <View style={{ flex: 1 }}>
            <Text style={styles.nemoTitle}>
              {stage === 'ready'
                ? `Found ${items.length} transactions!`
                : stage === 'error'
                ? "Hmm, I couldn't read that file"
                : 'Upload your latest PDF statement'}
            </Text>
            <Text style={styles.nemoSub}>
              {stage === 'ready'
                ? 'Review, edit categories or amounts below, then merge into your financial profile.'
                : 'Nemo extracts dates, descriptions, amounts, and separates income from expenses automatically.'}
            </Text>
          </View>
        </View>

        {/* Upload / Preview Card */}
        <View style={[styles.card, SHADOWS.card]}>
          {selectedDoc ? (
            <View style={styles.docPreview}>
              <View style={styles.pdfIconBox}>
                <Ionicons name="document-text" size={26} color="#5E4B9E" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.docName} numberOfLines={1}>
                  {selectedDoc.name}
                </Text>
                <Text style={styles.docMeta}>
                  PDF Document · {selectedDoc.size ? `${Math.round(selectedDoc.size / 1024)} KB` : 'Ready'} · {pageCount} page(s)
                </Text>
              </View>
              <Pressable onPress={handlePickPdf} style={styles.replaceBtn}>
                <Text style={styles.replaceText}>Change</Text>
              </Pressable>
            </View>
          ) : (
            <Pressable onPress={handlePickPdf} style={styles.dropZone}>
              <View style={styles.uploadCircle}>
                <Ionicons name="cloud-upload-outline" size={28} color={COLORS.turquoiseDeep} />
              </View>
              <Text style={styles.dropTitle}>Select PDF Bank Statement</Text>
              <Text style={styles.dropSub}>Digital PDF statements up to 10 MB</Text>
            </Pressable>
          )}

          {(stage === 'uploading' || stage === 'extracting') && (
            <View style={styles.statusBox}>
              <ActivityIndicator color={COLORS.turquoiseDeep} />
              <Text style={styles.statusText}>
                {stage === 'uploading'
                  ? 'Uploading & verifying PDF structure...'
                  : 'Extracting dates, descriptions, and categorizing transactions...'}
              </Text>
            </View>
          )}

          {stage === 'error' && (
            <View style={styles.errorBox}>
              <Ionicons name="alert-circle" size={20} color={COLORS.danger} />
              <View style={{ flex: 1 }}>
                <Text style={styles.errorTitle}>Document could not be processed</Text>
                <Text style={styles.errorBody}>{errorMsg}</Text>
              </View>
            </View>
          )}

          <Pressable onPress={handleUseSamplePdf} style={styles.sampleBtn}>
            <Ionicons name="sparkles-outline" size={16} color={COLORS.turquoiseDeep} />
            <Text style={styles.sampleBtnText}>Generate & Scan Sample PDF Statement</Text>
          </Pressable>
        </View>

        {/* Extracted Summary & Review List */}
        {stage === 'ready' && (
          <>
            <View style={[styles.summaryCard, SHADOWS.card]}>
              <Text style={styles.sectionHeading}>Extracted Financial Summary</Text>
              <View style={styles.statGrid}>
                <View style={[styles.statBox, { backgroundColor: COLORS.mintSoft }]}>
                  <Text style={styles.statLabel}>Income ({items.filter((i) => i.included && i.type === 'income').length})</Text>
                  <Text style={[styles.statVal, { color: COLORS.turquoiseDeep }]}>
                    +${liveSummary.totalIncome.toLocaleString()}
                  </Text>
                </View>
                <View style={[styles.statBox, { backgroundColor: COLORS.coralSoft }]}>
                  <Text style={styles.statLabel}>Expenses ({items.filter((i) => i.included && i.type === 'expense').length})</Text>
                  <Text style={[styles.statVal, { color: COLORS.danger }]}>
                    -${liveSummary.totalExpenses.toLocaleString()}
                  </Text>
                </View>
              </View>
              <View style={styles.netRow}>
                <Text style={styles.netLabel}>Net Statement Cash Flow ({liveSummary.count} selected)</Text>
                <Text style={styles.netVal}>
                  {liveSummary.net >= 0 ? '+' : '-'}${Math.abs(liveSummary.net).toLocaleString()}
                </Text>
              </View>
            </View>

            <Text style={styles.sectionHeading}>Review & Correct Transactions</Text>
            {items.map((tx) => (
              <View key={tx.id} style={[styles.txCard, !tx.included && { opacity: 0.48 }]}>
                <View style={styles.txTopRow}>
                  <Pressable
                    onPress={() => updateItem(tx.id, { included: !tx.included })}
                    style={styles.checkBtn}
                  >
                    <Ionicons
                      name={tx.included ? 'checkbox' : 'square-outline'}
                      size={22}
                      color={tx.included ? COLORS.turquoiseDeep : COLORS.inkSoft}
                    />
                  </Pressable>
                  <View style={{ flex: 1 }}>
                    <TextInput
                      value={tx.description}
                      onChangeText={(d) => updateItem(tx.id, { description: d })}
                      style={styles.txDescInput}
                    />
                    <Text style={styles.txDate}>{tx.date}</Text>
                  </View>
                  <View style={styles.txAmtWrap}>
                    <Text style={[styles.txSign, { color: tx.type === 'income' ? COLORS.turquoiseDeep : COLORS.ink }]}>
                      {tx.type === 'income' ? '+$' : '-$'}
                    </Text>
                    <TextInput
                      value={String(tx.amount)}
                      onChangeText={(v) => updateItem(tx.id, { amount: Number(v.replace(/[^0-9.]/g, '')) || 0 })}
                      keyboardType="numeric"
                      style={styles.txAmtInput}
                    />
                  </View>
                </View>

                <View style={styles.txControlsRow}>
                  <Pressable
                    onPress={() =>
                      updateItem(tx.id, {
                        type: tx.type === 'income' ? 'expense' : 'income',
                        category: tx.type === 'income' ? 'other' : 'income',
                      })
                    }
                    style={[
                      styles.typeBadge,
                      { backgroundColor: tx.type === 'income' ? COLORS.mint : COLORS.yellowSoft },
                    ]}
                  >
                    <Text
                      style={{
                        fontSize: 11,
                        fontWeight: '800',
                        color: tx.type === 'income' ? COLORS.turquoiseDeep : COLORS.warningText,
                      }}
                    >
                      {tx.type === 'income' ? 'INCOME (tap to flip)' : 'EXPENSE (tap to flip)'}
                    </Text>
                  </Pressable>

                  {tx.type === 'expense' && (
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                      {CATEGORY_LIST.map((c) => {
                        const active = tx.category === c;
                        return (
                          <Pressable
                            key={c}
                            onPress={() => updateItem(tx.id, { category: c })}
                            style={[styles.miniCatPill, active && styles.miniCatPillActive]}
                          >
                            <Text style={[styles.miniCatText, active && styles.miniCatTextActive]}>
                              {EXPENSE_CATEGORY_META[c].label}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </ScrollView>
                  )}
                </View>
              </View>
            ))}
          </>
        )}
      </ScrollView>

      {stage === 'ready' && (
        <View style={styles.dock}>
          <Pressable onPress={handleConfirmMerge} disabled={saving} style={[styles.ctaBtn, SHADOWS.soft]}>
            {saving ? (
              <ActivityIndicator color={COLORS.ink} />
            ) : (
              <>
                <Text style={styles.ctaText}>Confirm & Merge into Financial Profile</Text>
                <Ionicons name="checkmark-circle" size={18} color={COLORS.ink} />
              </>
            )}
          </Pressable>
        </View>
      )}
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
  headerTitle: { fontSize: 16, fontWeight: '900', color: COLORS.ink },
  content: { paddingHorizontal: 18, paddingBottom: 32, gap: 14 },
  nemoBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: COLORS.mintSoft,
    borderRadius: RADII.lg,
    padding: 14,
  },
  nemoTitle: { fontSize: 16, fontWeight: '900', color: COLORS.ink },
  nemoSub: { fontSize: 13, lineHeight: 18, color: COLORS.inkMuted, marginTop: 2 },
  card: {
    backgroundColor: COLORS.card,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.line,
    padding: 16,
    gap: 12,
  },
  dropZone: {
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: COLORS.turquoise,
    borderRadius: RADII.md,
    backgroundColor: COLORS.paper,
    paddingVertical: 24,
    alignItems: 'center',
    gap: 6,
  },
  uploadCircle: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: COLORS.mint,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  dropTitle: { fontSize: 15.5, fontWeight: '900', color: COLORS.ink },
  dropSub: { fontSize: 12.5, color: COLORS.inkMuted },
  docPreview: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  pdfIconBox: {
    width: 48,
    height: 48,
    borderRadius: 14,
    backgroundColor: COLORS.lavenderSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  docName: { fontSize: 14.5, fontWeight: '800', color: COLORS.ink },
  docMeta: { fontSize: 12, color: COLORS.inkMuted, marginTop: 2 },
  replaceBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.paper,
    borderWidth: 1,
    borderColor: COLORS.line,
  },
  replaceText: { fontSize: 12, fontWeight: '800', color: COLORS.ink },
  statusBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: COLORS.yellowSoft,
    padding: 12,
    borderRadius: 12,
  },
  statusText: { flex: 1, fontSize: 13, fontWeight: '700', color: COLORS.warningText },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    backgroundColor: COLORS.coralSoft,
    padding: 12,
    borderRadius: 12,
  },
  errorTitle: { fontSize: 13.5, fontWeight: '900', color: COLORS.danger },
  errorBody: { fontSize: 12.5, color: COLORS.ink, marginTop: 2, lineHeight: 17 },
  sampleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 11,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.mintSoft,
  },
  sampleBtnText: { fontSize: 13, fontWeight: '800', color: COLORS.turquoiseDeep },
  summaryCard: {
    backgroundColor: COLORS.card,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.line,
    padding: 16,
    gap: 12,
  },
  sectionHeading: { fontSize: 16, fontWeight: '900', color: COLORS.ink },
  statGrid: { flexDirection: 'row', gap: 10 },
  statBox: { flex: 1, borderRadius: 14, padding: 12, gap: 4 },
  statLabel: { fontSize: 12, fontWeight: '700', color: COLORS.inkMuted },
  statVal: { fontSize: 19, fontWeight: '900' },
  netRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingTop: 4 },
  netLabel: { fontSize: 13, fontWeight: '700', color: COLORS.inkMuted },
  netVal: { fontSize: 16, fontWeight: '900', color: COLORS.ink },
  txCard: {
    backgroundColor: COLORS.card,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.line,
    padding: 12,
    gap: 10,
  },
  txTopRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  checkBtn: { padding: 2 },
  txDescInput: { fontSize: 14, fontWeight: '800', color: COLORS.ink, padding: 0 },
  txDate: { fontSize: 11.5, color: COLORS.inkMuted, marginTop: 2 },
  txAmtWrap: { flexDirection: 'row', alignItems: 'center' },
  txSign: { fontSize: 14, fontWeight: '900' },
  txAmtInput: { fontSize: 15, fontWeight: '900', color: COLORS.ink, minWidth: 56, textAlign: 'right', padding: 0 },
  txControlsRow: { gap: 8 },
  typeBadge: { alignSelf: 'flex-start', paddingHorizontal: 10, paddingVertical: 4, borderRadius: RADII.pill },
  miniCatPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.paper,
    borderWidth: 1,
    borderColor: COLORS.line,
  },
  miniCatPillActive: { backgroundColor: COLORS.ink, borderColor: COLORS.ink },
  miniCatText: { fontSize: 11.5, fontWeight: '700', color: COLORS.inkMuted },
  miniCatTextActive: { color: '#FFFFFF' },
  dock: {
    paddingHorizontal: 18,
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
    paddingVertical: 15,
  },
  ctaText: { fontSize: 15, fontWeight: '900', color: COLORS.ink },
});
