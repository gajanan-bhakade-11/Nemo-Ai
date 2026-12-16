import React, { useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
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
import { NemoAvatar } from '../components/NemoAvatar';
import { useApp } from '../context/AppContext';
import { COLORS, RADII, SHADOWS } from '../theme/tokens';

export const AuthScreen: React.FC<{ onBack?: () => void }> = ({ onBack }) => {
  const { login, signup, loginDemo } = useApp();
  const [mode, setMode] = useState<'signup' | 'login'>('signup');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async () => {
    setError('');
    if (mode === 'signup' && !name.trim()) {
      setError('Please enter your name so Nemo knows how to greet you.');
      return;
    }
    if (!email.trim() || !email.includes('@')) {
      setError('Please enter a valid email address.');
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }

    setLoading(true);
    try {
      if (mode === 'signup') {
        await signup(name.trim(), email.trim(), password);
      } else {
        await login(email.trim(), password);
      }
    } catch (e: any) {
      setError(e?.message || 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleDemo = async () => {
    setError('');
    setLoading(true);
    try {
      await loginDemo();
    } catch (e: any) {
      setError(e?.message || 'Could not sign into demo account.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.safe}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
          <View style={styles.topRow}>
            {onBack ? (
              <Pressable onPress={onBack} style={styles.backBtn}>
                <Ionicons name="arrow-back" size={20} color={COLORS.ink} />
              </Pressable>
            ) : (
              <View style={{ width: 38 }} />
            )}
            <Text style={styles.topTitle}>Nemo Workspace</Text>
            <View style={{ width: 38 }} />
          </View>

          <View style={styles.mascotHeader}>
            <NemoAvatar
              size={84}
              expression={error ? 'concerned' : 'happy'}
              speech={mode === 'signup' ? "Let's set you up!" : 'Welcome back!'}
            />
          </View>

          <Text style={styles.heading}>
            {mode === 'signup' ? 'Create your account' : 'Log in to Nemo'}
          </Text>
          <Text style={styles.subheading}>
            {mode === 'signup'
              ? 'Save your financial profile, budgets, and AI conversations securely.'
              : 'Pick up right where you left off with your personal money plan.'}
          </Text>

          <View style={styles.segmentWrap}>
            <Pressable
              onPress={() => {
                setMode('signup');
                setError('');
              }}
              style={[styles.segmentBtn, mode === 'signup' && styles.segmentActive]}
            >
              <Text style={[styles.segmentText, mode === 'signup' && styles.segmentTextActive]}>
                Sign Up
              </Text>
            </Pressable>
            <Pressable
              onPress={() => {
                setMode('login');
                setError('');
              }}
              style={[styles.segmentBtn, mode === 'login' && styles.segmentActive]}
            >
              <Text style={[styles.segmentText, mode === 'login' && styles.segmentTextActive]}>
                Log In
              </Text>
            </Pressable>
          </View>

          <View style={[styles.card, SHADOWS.card]}>
            {mode === 'signup' && (
              <View style={styles.fieldGroup}>
                <Text style={styles.label}>Full Name</Text>
                <TextInput
                  value={name}
                  onChangeText={setName}
                  placeholder="Alex Rivera"
                  placeholderTextColor={COLORS.inkSoft}
                  style={styles.input}
                  autoCapitalize="words"
                />
              </View>
            )}

            <View style={styles.fieldGroup}>
              <Text style={styles.label}>Email Address</Text>
              <TextInput
                value={email}
                onChangeText={setEmail}
                placeholder="alex@email.com"
                placeholderTextColor={COLORS.inkSoft}
                style={styles.input}
                keyboardType="email-address"
                autoCapitalize="none"
              />
            </View>

            <View style={styles.fieldGroup}>
              <Text style={styles.label}>Password</Text>
              <View style={styles.passwordRow}>
                <TextInput
                  value={password}
                  onChangeText={setPassword}
                  placeholder="At least 6 characters"
                  placeholderTextColor={COLORS.inkSoft}
                  style={[styles.input, { flex: 1, borderWidth: 0, marginBottom: 0 }]}
                  secureTextEntry={!showPass}
                  autoCapitalize="none"
                />
                <Pressable onPress={() => setShowPass(!showPass)} style={styles.eyeBtn}>
                  <Ionicons
                    name={showPass ? 'eye-off-outline' : 'eye-outline'}
                    size={20}
                    color={COLORS.inkMuted}
                  />
                </Pressable>
              </View>
            </View>

            {error ? (
              <View style={styles.errorBox}>
                <Ionicons name="alert-circle" size={18} color={COLORS.danger} />
                <Text style={styles.errorText}>{error}</Text>
              </View>
            ) : null}

            <Pressable
              onPress={handleSubmit}
              disabled={loading}
              style={[styles.submitBtn, SHADOWS.soft, loading && { opacity: 0.7 }]}
            >
              {loading ? (
                <ActivityIndicator color={COLORS.ink} />
              ) : (
                <Text style={styles.submitBtnText}>
                  {mode === 'signup' ? 'Create my free account' : 'Access my workspace'}
                </Text>
              )}
            </Pressable>
          </View>

          <View style={styles.reassuranceBox}>
            <Ionicons name="shield-checkmark-outline" size={18} color={COLORS.turquoiseDeep} />
            <Text style={styles.reassuranceText}>
              Private by design. Your numbers stay in your personal workspace and are never shared.
            </Text>
          </View>

          <View style={styles.dividerRow}>
            <View style={styles.dividerLine} />
            <Text style={styles.dividerLabel}>OR EXPLORE IMMEDIATELY</Text>
            <View style={styles.dividerLine} />
          </View>

          <Pressable onPress={handleDemo} disabled={loading} style={styles.demoBtn}>
            <Ionicons name="flash-outline" size={18} color={COLORS.turquoiseDeep} />
            <Text style={styles.demoBtnText}>Load Sample Workspace (Alex Rivera)</Text>
          </Pressable>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: COLORS.paper,
  },
  container: {
    paddingHorizontal: 22,
    paddingBottom: 32,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: COLORS.turquoiseDeep,
    letterSpacing: 0.6,
    textTransform: 'uppercase',
  },
  mascotHeader: {
    alignItems: 'center',
    marginTop: 4,
    marginBottom: 14,
  },
  heading: {
    fontSize: 27,
    fontWeight: '900',
    color: COLORS.ink,
    letterSpacing: -0.5,
  },
  subheading: {
    fontSize: 14.5,
    lineHeight: 20,
    color: COLORS.inkMuted,
    marginTop: 6,
    marginBottom: 18,
  },
  segmentWrap: {
    flexDirection: 'row',
    backgroundColor: '#EFEAE2',
    borderRadius: RADII.pill,
    padding: 4,
    marginBottom: 16,
  },
  segmentBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: RADII.pill,
    alignItems: 'center',
  },
  segmentActive: {
    backgroundColor: COLORS.card,
  },
  segmentText: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.inkMuted,
  },
  segmentTextActive: {
    color: COLORS.ink,
    fontWeight: '900',
  },
  card: {
    backgroundColor: COLORS.card,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.line,
    padding: 18,
    gap: 14,
  },
  fieldGroup: {
    gap: 6,
  },
  label: {
    fontSize: 13,
    fontWeight: '800',
    color: COLORS.ink,
  },
  input: {
    backgroundColor: COLORS.paper,
    borderWidth: 1,
    borderColor: COLORS.line,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    color: COLORS.ink,
    fontWeight: '600',
  },
  passwordRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.paper,
    borderWidth: 1,
    borderColor: COLORS.line,
    borderRadius: 14,
    paddingRight: 10,
  },
  eyeBtn: {
    padding: 6,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.coralSoft,
    padding: 12,
    borderRadius: 12,
  },
  errorText: {
    flex: 1,
    color: COLORS.danger,
    fontSize: 13,
    fontWeight: '700',
  },
  submitBtn: {
    backgroundColor: COLORS.turquoise,
    borderRadius: RADII.pill,
    paddingVertical: 15,
    alignItems: 'center',
    marginTop: 4,
  },
  submitBtnText: {
    fontSize: 16,
    fontWeight: '900',
    color: COLORS.ink,
  },
  reassuranceBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: COLORS.mintSoft,
    padding: 14,
    borderRadius: RADII.md,
    marginTop: 16,
  },
  reassuranceText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 18,
    color: COLORS.turquoiseDeep,
    fontWeight: '700',
  },
  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginVertical: 18,
  },
  dividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: COLORS.line,
  },
  dividerLabel: {
    fontSize: 11,
    fontWeight: '800',
    color: COLORS.inkSoft,
    letterSpacing: 0.6,
  },
  demoBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: COLORS.card,
    borderWidth: 1.5,
    borderColor: COLORS.turquoise,
    borderRadius: RADII.pill,
    paddingVertical: 14,
  },
  demoBtnText: {
    fontSize: 14.5,
    fontWeight: '800',
    color: COLORS.turquoiseDeep,
  },
});
