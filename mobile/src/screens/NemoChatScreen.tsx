import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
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
import { apiRequest } from '../services/api';
import { COLORS, RADII, SHADOWS } from '../theme/tokens';
import { ChatMessage, ConversationItem, NemoExpression } from '../types/finance';

const STARTER_PROMPTS = [
  'How much money do I have left this month?',
  'Where am I spending most of my money?',
  'How much should I save from my paycheck?',
  'Can I afford to spend more this month?',
  'How much am I spending on subscriptions?',
  'How can I reduce my monthly expenses?',
  'What are my biggest financial commitments?',
  'Am I spending more than I earn?',
];

export const NemoChatScreen: React.FC = () => {
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const [conversations, setConversations] = useState<ConversationItem[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [loadingInit, setLoadingInit] = useState(true);
  const [historyModal, setHistoryModal] = useState(false);
  const [speakReplies, setSpeakReplies] = useState(false);

  const loadConversations = async (autoSelect = true) => {
    try {
      const res = await apiRequest<{ conversations: ConversationItem[] }>('/conversations');
      const list = res.conversations || [];
      setConversations(list);
      if (autoSelect) {
        if (list.length > 0) {
          await openConversation(list[0].id);
        } else {
          await createNewConversation();
        }
      }
    } finally {
      setLoadingInit(false);
    }
  };

  const openConversation = async (id: string) => {
    const res = await apiRequest<{ conversation: ConversationItem; messages: ChatMessage[] }>(
      `/conversations/${id}`
    );
    setActiveConvId(id);
    setMessages(res.messages || []);
    setHistoryModal(false);
  };

  const createNewConversation = async () => {
    const res = await apiRequest<{ conversation: ConversationItem; messages: ChatMessage[] }>(
      '/conversations',
      { method: 'POST', body: {} }
    );
    setActiveConvId(res.conversation.id);
    setMessages(res.messages || []);
    setHistoryModal(false);
    const listRes = await apiRequest<{ conversations: ConversationItem[] }>('/conversations');
    setConversations(listRes.conversations || []);
  };

  const deleteConversation = async (id: string) => {
    await apiRequest(`/conversations/${id}`, { method: 'DELETE' });
    const remaining = conversations.filter((c) => c.id !== id);
    setConversations(remaining);
    if (activeConvId === id) {
      if (remaining.length > 0) await openConversation(remaining[0].id);
      else await createNewConversation();
    }
  };

  useEffect(() => {
    loadConversations(true);
    return () => {
      if (Platform.OS !== 'web') Speech.stop();
    };
  }, []);

  useEffect(() => {
    setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 100);
  }, [messages.length, sending]);

  const sendMessage = async (textOverride?: string) => {
    const content = (textOverride ?? input).trim();
    if (!content || !activeConvId || sending) return;
    setInput('');
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});

    const optimisticUserMsg: ChatMessage = {
      id: `temp_${Date.now()}`,
      role: 'user',
      content,
    };
    setMessages((prev) => [...prev, optimisticUserMsg]);
    setSending(true);

    try {
      const res = await apiRequest<{ reply: ChatMessage; messages: ChatMessage[] }>(
        `/conversations/${activeConvId}/messages`,
        { method: 'POST', body: { content } }
      );
      setMessages(res.messages || []);
      if (speakReplies && Platform.OS !== 'web' && res.reply?.content) {
        Speech.stop();
        Speech.speak(res.reply.content, { rate: 1.0 });
      }
      const listRes = await apiRequest<{ conversations: ConversationItem[] }>('/conversations');
      setConversations(listRes.conversations || []);
    } catch (e: any) {
      setMessages((prev) => [
        ...prev,
        {
          id: `err_${Date.now()}`,
          role: 'assistant',
          content: e?.message || 'Sorry, I had trouble reaching the server. Please try again.',
          expression: 'concerned',
        },
      ]);
    } finally {
      setSending(false);
    }
  };

  const lastBot = [...messages].reverse().find((m) => m.role === 'assistant');
  const nemoExpression: NemoExpression = sending ? 'thinking' : lastBot?.expression || 'happy';
  const followUps = lastBot?.suggestions?.length ? lastBot.suggestions : STARTER_PROMPTS.slice(0, 3);

  return (
    <SafeAreaView style={styles.safe} edges={['top']}>
      {/* Header */}
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <NemoAvatar size={46} expression={nemoExpression} />
          <View>
            <Text style={styles.headerTitle}>Ask Nemo</Text>
            <Text style={styles.headerSub}>
              {sending ? 'Thinking with your numbers...' : 'Personal Finance Companion'}
            </Text>
          </View>
        </View>
        <View style={styles.headerActions}>
          <Pressable
            onPress={() => setSpeakReplies(!speakReplies)}
            style={[styles.iconBtn, speakReplies && { backgroundColor: COLORS.mint }]}
          >
            <Ionicons
              name={speakReplies ? 'volume-high' : 'volume-mute-outline'}
              size={18}
              color={COLORS.turquoiseDeep}
            />
          </Pressable>
          <Pressable onPress={() => setHistoryModal(true)} style={styles.pillBtn}>
            <Ionicons name="time-outline" size={16} color={COLORS.ink} />
            <Text style={styles.pillBtnText}>History</Text>
          </Pressable>
          <Pressable onPress={createNewConversation} style={styles.newBtn}>
            <Ionicons name="add" size={18} color={COLORS.ink} />
          </Pressable>
        </View>
      </View>

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={10}
      >
        {loadingInit ? (
          <View style={styles.centerLoad}>
            <ActivityIndicator size="large" color={COLORS.turquoise} />
          </View>
        ) : (
          <ScrollView
            ref={scrollRef}
            contentContainerStyle={styles.chatList}
            keyboardShouldPersistTaps="handled"
          >
            {messages.map((m) => {
              const isUser = m.role === 'user';
              return (
                <View
                  key={m.id}
                  style={[styles.msgRow, isUser ? styles.msgRowUser : styles.msgRowBot]}
                >
                  <View
                    style={[
                      styles.bubble,
                      isUser ? styles.userBubble : [styles.botBubble, SHADOWS.card],
                    ]}
                  >
                    <Text style={[styles.msgText, isUser && styles.userMsgText]}>{m.content}</Text>
                    {!isUser && (
                      <Text style={styles.caption}>Grounded in your Nemo financial profile</Text>
                    )}
                  </View>
                </View>
              );
            })}

            {sending && (
              <View style={[styles.msgRow, styles.msgRowBot]}>
                <View style={[styles.bubble, styles.botBubble, SHADOWS.card]}>
                  <Text style={styles.thinkingDots}>Nemo is checking your numbers...</Text>
                </View>
              </View>
            )}

            {/* Quick Prompts / Follow-up Suggestions */}
            <View style={styles.suggestionsWrap}>
              <Text style={styles.suggestLabel}>Suggested questions</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipsRow}>
                {(messages.length <= 2 ? STARTER_PROMPTS : followUps).map((q) => (
                  <Pressable key={q} onPress={() => sendMessage(q)} style={styles.promptChip}>
                    <Text style={styles.promptText}>{q}</Text>
                  </Pressable>
                ))}
              </ScrollView>
            </View>
          </ScrollView>
        )}

        {/* Composer */}
        <View style={styles.composer}>
          <TextInput
            value={input}
            onChangeText={setInput}
            placeholder="Ask Nemo about your spending, budget, or goals..."
            placeholderTextColor={COLORS.inkSoft}
            style={styles.input}
            onSubmitEditing={() => sendMessage()}
            returnKeyType="send"
          />
          <Pressable
            onPress={() => sendMessage()}
            disabled={!input.trim() || sending}
            style={[styles.sendBtn, (!input.trim() || sending) && { opacity: 0.45 }]}
          >
            <Ionicons name="arrow-up" size={20} color={COLORS.ink} />
          </Pressable>
        </View>
      </KeyboardAvoidingView>

      {/* Conversation History Modal */}
      <Modal visible={historyModal} animationType="slide" transparent>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalSheet}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Previous Conversations</Text>
              <Pressable onPress={() => setHistoryModal(false)}>
                <Ionicons name="close" size={24} color={COLORS.ink} />
              </Pressable>
            </View>

            <Pressable onPress={createNewConversation} style={styles.newConvRow}>
              <Ionicons name="add-circle" size={20} color={COLORS.turquoiseDeep} />
              <Text style={styles.newConvText}>Start a New Conversation</Text>
            </Pressable>

            <ScrollView style={{ maxHeight: 380 }} contentContainerStyle={{ gap: 10 }}>
              {conversations.map((c) => {
                const active = c.id === activeConvId;
                return (
                  <Pressable
                    key={c.id}
                    onPress={() => openConversation(c.id)}
                    style={[styles.convCard, active && styles.convCardActive]}
                  >
                    <View style={{ flex: 1 }}>
                      <Text style={styles.convTitle} numberOfLines={1}>
                        {c.title}
                      </Text>
                      <Text style={styles.convPreview} numberOfLines={1}>
                        {c.last_message || 'No messages yet'}
                      </Text>
                    </View>
                    <Pressable onPress={() => deleteConversation(c.id)} hitSlop={8}>
                      <Ionicons name="trash-outline" size={18} color={COLORS.inkSoft} />
                    </Pressable>
                  </Pressable>
                );
              })}
            </ScrollView>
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
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.line,
    backgroundColor: COLORS.paper,
  },
  headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  headerTitle: { fontSize: 18, fontWeight: '900', color: COLORS.ink },
  headerSub: { fontSize: 11.5, fontWeight: '700', color: COLORS.turquoiseDeep },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  iconBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.line,
    borderRadius: RADII.pill,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  pillBtnText: { fontSize: 12, fontWeight: '800', color: COLORS.ink },
  newBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: COLORS.turquoise,
    alignItems: 'center',
    justifyContent: 'center',
  },
  centerLoad: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  chatList: { padding: 16, gap: 12, paddingBottom: 20 },
  msgRow: { flexDirection: 'row' },
  msgRowUser: { justifyContent: 'flex-end' },
  msgRowBot: { justifyContent: 'flex-start' },
  bubble: { maxWidth: '86%', borderRadius: 20, padding: 14 },
  userBubble: { backgroundColor: COLORS.ink, borderBottomRightRadius: 6 },
  botBubble: {
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.line,
    borderBottomLeftRadius: 6,
  },
  msgText: { fontSize: 14.5, lineHeight: 20, color: COLORS.ink, fontWeight: '600' },
  userMsgText: { color: '#FFFFFF' },
  caption: { fontSize: 10.5, color: COLORS.inkSoft, marginTop: 6, fontWeight: '700' },
  thinkingDots: { fontSize: 13.5, fontWeight: '700', color: COLORS.turquoiseDeep },
  suggestionsWrap: { marginTop: 6, gap: 8 },
  suggestLabel: { fontSize: 11.5, fontWeight: '800', color: COLORS.inkMuted },
  chipsRow: { gap: 8 },
  promptChip: {
    backgroundColor: COLORS.mintSoft,
    borderWidth: 1,
    borderColor: COLORS.turquoise,
    borderRadius: RADII.pill,
    paddingHorizontal: 13,
    paddingVertical: 8,
  },
  promptText: { fontSize: 12.5, fontWeight: '800', color: COLORS.turquoiseDeep },
  composer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: COLORS.line,
    backgroundColor: COLORS.paper,
  },
  input: {
    flex: 1,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.line,
    borderRadius: RADII.pill,
    paddingHorizontal: 16,
    paddingVertical: 11,
    fontSize: 14.5,
    color: COLORS.ink,
  },
  sendBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: COLORS.turquoise,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(37,50,56,0.4)', justifyContent: 'flex-end' },
  modalSheet: {
    backgroundColor: COLORS.paper,
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    padding: 20,
    gap: 12,
  },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  modalTitle: { fontSize: 19, fontWeight: '900', color: COLORS.ink },
  newConvRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.mintSoft,
    padding: 13,
    borderRadius: 14,
  },
  newConvText: { fontSize: 14, fontWeight: '900', color: COLORS.turquoiseDeep },
  convCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.line,
    borderRadius: 14,
    padding: 13,
  },
  convCardActive: { borderColor: COLORS.turquoise, backgroundColor: COLORS.mintSoft },
  convTitle: { fontSize: 14.5, fontWeight: '800', color: COLORS.ink },
  convPreview: { fontSize: 12, color: COLORS.inkMuted, marginTop: 2 },
});
