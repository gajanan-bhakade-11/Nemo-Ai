import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { COLORS } from '../theme/tokens';

interface DataBadgeProps {
  type: 'ACTUAL' | 'ESTIMATE' | 'CALCULATED' | 'NONE' | string;
  label?: string;
}

export const DataBadge: React.FC<DataBadgeProps> = ({ type, label }) => {
  const isActual = type === 'ACTUAL' || type.includes('ACTUAL DATA');
  const isNone = type === 'NONE' || type === 'NOT SET';

  const bg = isActual ? COLORS.mint : isNone ? '#F1EEE8' : COLORS.yellowSoft;
  const textColor = isActual ? COLORS.turquoiseDeep : isNone ? COLORS.inkMuted : COLORS.warningText;
  const text =
    label ||
    (type === 'ACTUAL'
      ? 'ACTUAL · RECORDED'
      : type === 'ESTIMATE'
      ? 'ESTIMATE · ENTERED BY YOU'
      : type);

  return (
    <View style={[styles.badge, { backgroundColor: bg }]}>
      <View style={[styles.dot, { backgroundColor: textColor }]} />
      <Text style={[styles.text, { color: textColor }]}>{text}</Text>
    </View>
  );
};

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    gap: 5,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  text: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
});
