import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, G } from 'react-native-svg';
import { COLORS, EXPENSE_CATEGORY_META } from '../theme/tokens';
import { CategoryBreakdownRow } from '../types/finance';

interface ExpenseDonutChartProps {
  categories: CategoryBreakdownRow[];
  total: number;
  size?: number;
}

export const ExpenseDonutChart: React.FC<ExpenseDonutChartProps> = ({
  categories,
  total,
  size = 156,
}) => {
  const active = categories.filter((c) => c.amount > 0);
  const strokeWidth = 18;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const center = size / 2;

  let cumulativePercent = 0;

  return (
    <View style={styles.row}>
      <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
        <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
          <Circle
            cx={center}
            cy={center}
            r={radius}
            stroke="#F1ECE4"
            strokeWidth={strokeWidth}
            fill="none"
          />
          <G rotation="-90" origin={`${center}, ${center}`}>
            {total > 0 &&
              active.map((cat) => {
                const pct = cat.amount / total;
                const dash = pct * circumference;
                const offset = cumulativePercent * circumference;
                cumulativePercent += pct;
                const meta = EXPENSE_CATEGORY_META[cat.category] || EXPENSE_CATEGORY_META.other;
                return (
                  <Circle
                    key={cat.category}
                    cx={center}
                    cy={center}
                    r={radius}
                    stroke={meta.color}
                    strokeWidth={strokeWidth}
                    strokeDasharray={`${Math.max(dash - 2, 1)} ${circumference}`}
                    strokeDashoffset={-offset}
                    strokeLinecap="round"
                    fill="none"
                  />
                );
              })}
          </G>
        </Svg>
        <View style={styles.centerOverlay}>
          <Text style={styles.centerLabel}>Total</Text>
          <Text style={styles.centerAmount}>${Math.round(total).toLocaleString()}</Text>
        </View>
      </View>

      <View style={styles.legend}>
        {active.slice(0, 5).map((cat) => {
          const meta = EXPENSE_CATEGORY_META[cat.category] || EXPENSE_CATEGORY_META.other;
          return (
            <View key={cat.category} style={styles.legendItem}>
              <View style={[styles.swatch, { backgroundColor: meta.color }]} />
              <Text style={styles.legendName} numberOfLines={1}>
                {cat.label}
              </Text>
              <Text style={styles.legendPct}>{cat.percentOfTotal}%</Text>
            </View>
          );
        })}
        {active.length === 0 && (
          <Text style={styles.emptyText}>No expenses added yet</Text>
        )}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
  },
  centerOverlay: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
  centerLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.inkMuted,
  },
  centerAmount: {
    fontSize: 17,
    fontWeight: '900',
    color: COLORS.ink,
  },
  legend: {
    flex: 1,
    gap: 8,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  swatch: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  legendName: {
    flex: 1,
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.ink,
  },
  legendPct: {
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.inkMuted,
  },
  emptyText: {
    fontSize: 13,
    color: COLORS.inkMuted,
  },
});
