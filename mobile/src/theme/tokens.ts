export const COLORS = {
  paper: '#FFFCF8',
  backdrop: '#F6F1EA',
  card: '#FFFFFF',
  ink: '#253238',
  inkMuted: '#637077',
  inkSoft: '#8A9499',
  line: '#E5DFD5',
  turquoise: '#00C9B7',
  turquoiseDeep: '#00786C',
  mint: '#D9FAF2',
  mintSoft: '#E6FAF7',
  lavender: '#B69CFF',
  lavenderSoft: '#F3EFFF',
  coral: '#FF829E',
  coralSoft: '#FFF0F3',
  danger: '#E14D6C',
  yellow: '#FFD966',
  yellowSoft: '#FFF9E6',
  warningText: '#8F6400',
  success: '#16A374',
};

export const RADII = {
  sm: 12,
  md: 18,
  lg: 24,
  xl: 30,
  pill: 999,
};

export const SHADOWS = {
  card: {
    shadowColor: '#253238',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.06,
    shadowRadius: 14,
    elevation: 3,
  },
  soft: {
    shadowColor: '#00C9B7',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.16,
    shadowRadius: 18,
    elevation: 4,
  },
};

export type CategoryKey =
  | 'housing'
  | 'groceries'
  | 'transportation'
  | 'utilities'
  | 'shopping'
  | 'entertainment'
  | 'subscriptions'
  | 'healthcare'
  | 'other';

export const EXPENSE_CATEGORY_META: Record<
  CategoryKey,
  { label: string; icon: string; color: string; bg: string }
> = {
  housing: { label: 'Rent & Housing', icon: 'home-outline', color: '#00786C', bg: '#E6FAF7' },
  groceries: { label: 'Groceries', icon: 'cart-outline', color: '#16A374', bg: '#E8FBF2' },
  transportation: { label: 'Transportation', icon: 'car-outline', color: '#5E4B9E', bg: '#F3EFFF' },
  utilities: { label: 'Utilities & Bills', icon: 'flash-outline', color: '#8F6400', bg: '#FFF9E6' },
  shopping: { label: 'Shopping', icon: 'bag-handle-outline', color: '#C94466', bg: '#FFF0F3' },
  entertainment: { label: 'Entertainment', icon: 'film-outline', color: '#7B61FF', bg: '#F3EFFF' },
  subscriptions: { label: 'Subscriptions', icon: 'repeat-outline', color: '#008C80', bg: '#D9FAF2' },
  healthcare: { label: 'Healthcare', icon: 'medkit-outline', color: '#D6456B', bg: '#FFF0F3' },
  other: { label: 'Other', icon: 'ellipsis-horizontal-circle-outline', color: '#637077', bg: '#F2EFEA' },
};

export const CATEGORY_LIST: CategoryKey[] = [
  'housing',
  'groceries',
  'transportation',
  'utilities',
  'shopping',
  'entertainment',
  'subscriptions',
  'healthcare',
  'other',
];
