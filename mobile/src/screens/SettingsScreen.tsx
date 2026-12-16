import React, { useEffect, useState } from 'react';
import {
  Alert,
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
import { useApp } from '../context/AppContext';
import { apiRequest, getApiBaseUrl, setApiBaseUrl } from '../services/api';
import { COLORS, RADII, SHADOWS } from '../theme/tokens';

export const SettingsScreen: React.FC<{ navigation: any }> = ({ navigation }) => {
  const { user, setUser, notifPrefs, updateNotifPrefs, logout, refreshDashboard } = useApp();
  const [name, setName] = useState(user?.name || '');
  const [email, setEmail] = useState(user?.email || '');
  const [serverUrl, setServerUrl] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const [privacyOpen, setPrivacyOpen] = useState(false);

  useEffect(() => {
    setName(user?.name || '');
    setEmail(user?.email || '');
    getApiBaseUrl().then(setServerUrl);
  }, [user]);

  const handleSaveProfile = async () => {
    try {
      const res = await apiRequest<{ user: any }>('/auth/profile', {
        method: 'PUT',
        body: { name: name.trim(), email: email.trim() },
      });
      setUser(res.user);
      await refreshDashboard();
      setStatusMsg('Profile updated!');
      setTimeout(() => setStatusMsg(''), 2500);
    } catch (e: any) {
      setStatusMsg(e?.message || 'Could not update profile.');
    }
  };

  const handleSaveServerUrl = async () => {
    if (!serverUrl.trim()) return;
    await setApiBaseUrl(serverUrl);
    setStatusMsg('API server URL updated!');
    setTimeout(() => setStatusMsg(''), 2500);
  };

  const handleClearHistory = async () => {
    const run = async () => {
      await apiRequest('/conversations', { method: 'DELETE' });
      setStatusMsg('Conversation history cleared.');
      setTimeout(() => setStatusMsg(''), 2500);
    };
    if (typeof window !== 'undefined' && window.confirm) {
      if (window.confirm('Delete all previous Nemo conversations?')) await run();
    } else {
      Alert.alert('Clear History', 'Delete all previous Nemo conversations?', [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete', style: 'destructive', onPress: run },
      ]);
    }
  };

  const handleDeleteAccount = async () => {
    const run = async () => {
      await apiRequest('/auth/account', { method: 'DELETE' });
      await logout();
    };
    if (typeof window !== 'undefined' && window.confirm) {
      if (window.confirm('Permanently delete your Nemo account and all financial data?')) await run();
    } else {
      Alert.alert('Delete Account', 'Permanently delete your Nemo account and all financial data?', [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete', style: 'destructive', onPress: run },
      ]);
    }
  };

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      <ScrollView contentContainerStyle={styles.container}>
        <Text style={styles.title}>Settings</Text>
        {statusMsg ? (
          <View style={styles.toast}>
            <Text style={styles.toastText}>{statusMsg}</Text>
          </View>
        ) : null}

        {/* Profile Information */}
        <View style={[styles.card, SHADOWS.card]}>
          <Text style={styles.sectionTitle}>Profile Information</Text>
          <TextInput value={name} onChangeText={setName} placeholder="Full Name" style={styles.input} />
          <TextInput
            value={email}
            onChangeText={setEmail}
            placeholder="Email"
            autoCapitalize="none"
            style={styles.input}
          />
          <Pressable onPress={handleSaveProfile} style={styles.primaryBtn}>
            <Text style={styles.primaryBtnText}>Save Profile</Text>
          </Pressable>
        </View>

        {/* Financial Information */}
        <View style={[styles.card, SHADOWS.card]}>
          <Text style={styles.sectionTitle}>Financial Profile</Text>
          <Pressable onPress={() => navigation.navigate('EditOnboarding')} style={styles.rowItem}>
            <Ionicons name="create-outline" size={20} color={COLORS.turquoiseDeep} />
            <Text style={styles.rowText}>Edit Onboarding Answers & Goals</Text>
            <Ionicons name="chevron-forward" size={18} color={COLORS.inkMuted} />
          </Pressable>
          <View style={styles.divider} />
          <Pressable onPress={() => navigation.navigate('BankStatement')} style={styles.rowItem}>
            <Ionicons name="document-text-outline" size={20} color={COLORS.turquoiseDeep} />
            <Text style={styles.rowText}>Upload New Bank Statement PDF</Text>
            <Ionicons name="chevron-forward" size={18} color={COLORS.inkMuted} />
          </Pressable>
        </View>

        {/* Notification Preferences */}
        <View style={[styles.card, SHADOWS.card]}>
          <View style={styles.rowBetween}>
            <Text style={styles.sectionTitle}>Notifications & Reminders</Text>
            <Pressable onPress={() => navigation.navigate('Notifications')}>
              <Text style={styles.link}>View Inbox</Text>
            </Pressable>
          </View>

          {[
            { key: 'budget_reminders', label: 'Monthly budget reminders' },
            { key: 'goal_reminders', label: 'Savings goal reminders' },
            { key: 'spending_alerts', label: 'Spending limit alerts' },
            { key: 'monthly_summary', label: 'Monthly financial summaries' },
          ].map((item) => (
            <View key={item.key} style={styles.toggleRow}>
              <Text style={styles.rowText}>{item.label}</Text>
              <Switch
                value={Boolean(notifPrefs?.[item.key as keyof typeof notifPrefs])}
                onValueChange={(val) => updateNotifPrefs({ [item.key]: val })}
                trackColor={{ true: COLORS.turquoise }}
              />
            </View>
          ))}
        </View>

        {/* Conversation History & Privacy */}
        <View style={[styles.card, SHADOWS.card]}>
          <Text style={styles.sectionTitle}>AI & Privacy</Text>
          <Pressable onPress={handleClearHistory} style={styles.rowItem}>
            <Ionicons name="chatbubble-ellipses-outline" size={20} color={COLORS.ink} />
            <Text style={styles.rowText}>Clear Nemo Conversation History</Text>
            <Ionicons name="trash-outline" size={18} color={COLORS.danger} />
          </Pressable>
          <View style={styles.divider} />
          <Pressable onPress={() => setPrivacyOpen(true)} style={styles.rowItem}>
            <Ionicons name="shield-checkmark-outline" size={20} color={COLORS.turquoiseDeep} />
            <Text style={styles.rowText}>Privacy & Data Transparency</Text>
            <Ionicons name="chevron-forward" size={18} color={COLORS.inkMuted} />
          </Pressable>
        </View>

        {/* Backend Server URL (for physical phone Expo Go LAN testing) */}
        <View style={[styles.card, SHADOWS.card]}>
          <Text style={styles.sectionTitle}>Backend Connection</Text>
          <Text style={styles.helperText}>
            Set to your computer&apos;s LAN IP (e.g. http://192.168.1.5:4000/api) when testing on a physical phone.
          </Text>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <TextInput
              value={serverUrl}
              onChangeText={setServerUrl}
              autoCapitalize="none"
              style={[styles.input, { flex: 1 }]}
            />
            <Pressable onPress={handleSaveServerUrl} style={styles.smallSaveBtn}>
              <Text style={styles.smallSaveText}>Set</Text>
            </Pressable>
          </View>
        </View>

        {/* Account Actions */}
        <Pressable onPress={logout} style={styles.logoutBtn}>
          <Ionicons name="log-out-outline" size={19} color={COLORS.ink} />
          <Text style={styles.logoutText}>Log Out</Text>
        </Pressable>

        <Pressable onPress={handleDeleteAccount} style={styles.deleteBtn}>
          <Text style={styles.deleteText}>Delete Account & Data</Text>
        </Pressable>
      </ScrollView>

      {/* Privacy Modal */}
      <Modal visible={privacyOpen} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Privacy & Data Transparency</Text>
            <Text style={styles.modalBody}>
              • Your financial profile, transactions, budgets, and conversation history are stored in your private workspace database.{'\n\n'}
              • Bank statement PDFs are parsed to extract dates, descriptions, and amounts—you review and confirm every transaction before it is saved.{'\n\n'}
              • Nemo never invents financial numbers and clearly labels actual recorded data vs onboarding estimates.
            </Text>
            <Pressable onPress={() => setPrivacyOpen(false)} style={styles.primaryBtn}>
              <Text style={styles.primaryBtnText}>Got it</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.paper },
  container: { paddingHorizontal: 18, paddingBottom: 36, gap: 14, paddingTop: 10 },
  title: { fontSize: 26, fontWeight: '900', color: COLORS.ink, letterSpacing: -0.5 },
  toast: { backgroundColor: COLORS.mint, padding: 12, borderRadius: 12 },
  toastText: { color: COLORS.turquoiseDeep, fontWeight: '800', fontSize: 13 },
  card: {
    backgroundColor: COLORS.card,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.line,
    padding: 16,
    gap: 10,
  },
  sectionTitle: { fontSize: 16, fontWeight: '900', color: COLORS.ink },
  input: {
    backgroundColor: COLORS.paper,
    borderWidth: 1,
    borderColor: COLORS.line,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14.5,
    fontWeight: '600',
    color: COLORS.ink,
  },
  primaryBtn: {
    backgroundColor: COLORS.turquoise,
    borderRadius: RADII.pill,
    paddingVertical: 12,
    alignItems: 'center',
  },
  primaryBtnText: { fontSize: 14.5, fontWeight: '900', color: COLORS.ink },
  rowItem: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6 },
  rowText: { flex: 1, fontSize: 14, fontWeight: '700', color: COLORS.ink },
  divider: { height: 1, backgroundColor: COLORS.line },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  link: { fontSize: 13, fontWeight: '800', color: COLORS.turquoiseDeep },
  toggleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 2 },
  helperText: { fontSize: 12, lineHeight: 17, color: COLORS.inkMuted },
  smallSaveBtn: {
    backgroundColor: COLORS.ink,
    borderRadius: 12,
    paddingHorizontal: 16,
    justifyContent: 'center',
  },
  smallSaveText: { color: '#FFFFFF', fontWeight: '800', fontSize: 13 },
  logoutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.line,
    borderRadius: RADII.pill,
    paddingVertical: 14,
  },
  logoutText: { fontSize: 15, fontWeight: '900', color: COLORS.ink },
  deleteBtn: { alignItems: 'center', paddingVertical: 8 },
  deleteText: { fontSize: 13.5, fontWeight: '800', color: COLORS.danger },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(37,50,56,0.45)', justifyContent: 'center', padding: 24 },
  modalCard: { backgroundColor: COLORS.paper, borderRadius: 24, padding: 22, gap: 14 },
  modalTitle: { fontSize: 19, fontWeight: '900', color: COLORS.ink },
  modalBody: { fontSize: 13.5, lineHeight: 20, color: COLORS.inkMuted },
});
