import { CategoryKey } from '../theme/tokens';

export type NemoExpression =
  | 'happy'
  | 'thinking'
  | 'celebrating'
  | 'curious'
  | 'concerned'
  | 'listening';

export interface User {
  id: string;
  name: string;
  email: string;
}

export interface FinancialProfile {
  user_id: string;
  name: string;
  age_range: string;
  employment_status: string;
  occupation: string;
  income_amount: number;
  income_period: 'monthly' | 'annual';
  primary_income_source: string;
  additional_income_sources: string[];
  pay_frequency: 'weekly' | 'biweekly' | 'semimonthly' | 'monthly' | 'annual';
  monthly_income_estimate: number;
  expense_estimates: Partial<Record<CategoryKey, number>>;
  current_savings: number;
  existing_debt: number;
  monthly_debt_repayments: number;
  other_commitments: number;
  goals: string[];
  challenges: string[];
  completed_sections: string[];
  onboarding_completed: boolean;
  onboarding_mode: 'manual' | 'voice';
  statement_uploaded: boolean;
  monthly_budget_total: number;
}

export interface IncomeItem {
  id: string;
  amount: number;
  source: string;
  frequency: string;
  date: string;
  notes: string;
  is_actual: number;
}

export interface ExpenseItem {
  id: string;
  amount: number;
  category: CategoryKey;
  description: string;
  date: string;
  is_actual: number;
  is_recurring: number;
}

export interface CategoryBreakdownRow {
  category: CategoryKey;
  label: string;
  actual: number;
  estimate: number;
  amount: number;
  source: 'ACTUAL' | 'ESTIMATE' | 'NONE';
  budgetLimit: number;
  remainingBudget: number | null;
  percentOfTotal: number;
}

export interface SavingsGoal {
  id: string;
  title: string;
  target_amount: number;
  current_amount: number;
  target_date: string;
  icon: string;
  color: string;
  completed: number;
}

export interface FinancialInsight {
  id: string;
  type: 'info' | 'warning' | 'tip' | 'positive';
  title: string;
  body: string;
  expression: NemoExpression;
}

export interface DashboardSnapshot {
  user: User;
  profile: FinancialProfile | null;
  activeMonth: string;
  unreadNotifications?: number;
  summary: {
    totalMonthlyIncome: number;
    actualMonthlyIncome: number;
    estimatedMonthlyIncome: number;
    incomeSourceType: 'ACTUAL' | 'ESTIMATE' | 'NONE';
    totalMonthlyExpenses: number;
    actualMonthlyExpenses: number;
    estimatedMonthlyExpenses: number;
    expenseSourceType: 'ACTUAL' | 'ESTIMATE' | 'NONE';
    availableBalance: number;
    balanceSourceType: string;
    currentSavings: number;
    totalGoalSaved: number;
    totalSavings: number;
    existingDebt: number;
    monthlyDebtRepayments: number;
    otherCommitments: number;
    subscriptionsTotal: number;
    totalMonthlyBudget: number;
    budgetRemaining: number;
    recommendedSavings: number;
  };
  categoryBreakdown: CategoryBreakdownRow[];
  incomes: IncomeItem[];
  expenses: ExpenseItem[];
  recentTransactions: Array<any>;
  goals: SavingsGoal[];
  insights: FinancialInsight[];
  statements: Array<any>;
}

export interface StatementExtractedItem {
  id: string;
  date: string;
  description: string;
  amount: number;
  type: 'income' | 'expense';
  category: CategoryKey | 'income';
  isRecurring?: boolean;
  included: boolean;
}

export interface ConversationItem {
  id: string;
  title: string;
  last_message?: string;
  message_count?: number;
  updated_at?: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  expression?: NemoExpression;
  suggestions?: string[];
  created_at?: string;
}

export interface NotificationPreferences {
  budget_reminders: boolean;
  goal_reminders: boolean;
  spending_alerts: boolean;
  monthly_summary: boolean;
  reminder_hour: number;
  reminder_minute: number;
}

export interface AppNotification {
  id: string;
  type: string;
  title: string;
  body: string;
  target_screen: string;
  read: boolean;
  created_at: string;
}
