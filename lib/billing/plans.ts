export type BillingPlan = 'starter' | 'pro' | 'enterprise';

export const TRIAL_DAYS = 15;

export type BillingFeature =
  | 'dashboard'
  | 'menu'
  | 'public_menu'
  | 'menu_studio'
  | 'qr'
  | 'orders'
  | 'whatsapp'
  | 'printers'
  | 'reports'
  | 'pricing'
  | 'team'
  | 'settings'
  | 'inventory'
  | 'branches';

export const billingFeatureLabels: Record<BillingFeature, string> = {
  dashboard: 'Dashboard & Live Performance Overview',

  menu: 'Menu Management (Categories, Dishes, Sizes & Extras)',

  public_menu: 'Live Public Menu & Digital Catalog',

  menu_studio: 'Public Menu Studio (Drag & Drop Storefront Designer)',

  qr: 'Custom Branded QR Studio & High-Res Export',

  orders:
    'Order Management & Kitchen Prep Dashboard',

  whatsapp:
    'WhatsApp Ordering & Order Notifications',

  printers:
    'Printers & Receipt Designer — Wi-Fi, USB/Cable & Bluetooth',

  reports:
    'Reports, Analytics & Export Center',

  pricing:
    'Dynamic Pricing, Combo Builder & Time-Based Promotions',

  team:
    'Team Management & Staff Permissions',

  settings:
    'Workspace Settings, Profile & Theme Appearance',

  inventory:
    'Inventory Management (Coming Soon)',

  branches:
    'Branch Management & Multi-Location Reports',
};

export type SubscriptionStatus =
  | 'trialing'
  | 'active'
  | 'past_due'
  | 'canceled'
  | 'expired';

export const billingPlans: Record<
  BillingPlan,
  {
    name: string;
    monthlyPrice: number;
    yearlyPrice: number;
    effectiveMonthlyRate: string;
    discount: string;
    description: string;
    features: BillingFeature[];

    /**
     * Maximum total restaurant members allowed by the plan.
     *
     * Includes the restaurant owner.
     *
     * null = unlimited
     */
    teamMemberLimit: number | null;
  }
> = {
  starter: {
    name: 'Starter',
    monthlyPrice: 19,
    yearlyPrice: 180,
    effectiveMonthlyRate: '$15',
    discount: '2 months free',

    description:
      'A lightweight digital menu for cafes and restaurants — with Menu Management, Live Public Menu, QR Studio, Workspace Settings, and Team Management for the owner + 1 person.',

    features: [
      'menu',
      'public_menu',
      'qr',
      'team',
      'settings',
    ],

    // Owner + 1 additional person only (2 total accounts).
    teamMemberLimit: 2,
  },

  pro: {
    name: 'Pro',
    monthlyPrice: 39,
    yearlyPrice: 360,
    effectiveMonthlyRate: '$30',
    discount: '2 months free',

    description:
      'Everything you need to run daily restaurant operations — including Dashboard, Order Management, Printers & Receipt Designer, Reports, Public Menu Studio, and Team Management for the owner + 4 members.',

    features: [
      'menu',
      'public_menu',
      'qr',
      'team',
      'dashboard',
      'orders',
      'whatsapp',
      'printers',
      'reports',
      'menu_studio',
      'settings',
    ],

    // Owner + 4 additional persons only (5 total accounts).
    teamMemberLimit: 5,
  },

  enterprise: {
    name: 'Enterprise',
    monthlyPrice: 79,
    yearlyPrice: 720,
    effectiveMonthlyRate: '$60',
    discount: '2+ months free',

    description:
      'Everything in Pro plus centralized Branch Management, branch-aware menus and orders, unlimited team members, Dynamic Pricing & Promotions, Inventory, and multi-location reporting.',

    features: [
      'menu',
      'public_menu',
      'qr',
      'team',
      'dashboard',
      'orders',
      'whatsapp',
      'printers',
      'reports',
      'menu_studio',
      'pricing',
      'branches',
      'inventory',
      'settings',
    ],

    // null means unlimited team members.
    teamMemberLimit: null,
  },
};

export function planIncludes(
  plan: BillingPlan,
  feature: BillingFeature
): boolean {
  return billingPlans[plan].features.includes(feature);
}

export function getTeamMemberLimit(
  plan: BillingPlan
): number | null {
  return billingPlans[plan].teamMemberLimit;
}

export function formatTeamMemberAllowance(
  limit: number | null
): string {
  if (limit === null) {
    return 'Unlimited team & workspace accounts';
  }
  const additional = Math.max(0, limit - 1);
  return `Owner + ${additional} ${additional === 1 ? 'person' : 'persons'} only (${limit} workspace accounts max)`;
}

export function teamLimitReached(
  plan: BillingPlan,
  currentMemberCount: number
): boolean {
  const limit = billingPlans[plan].teamMemberLimit;

  // Enterprise / unlimited
  if (limit === null) {
    return false;
  }

  return currentMemberCount >= limit;
}

export function canAddTeamMember(
  plan: BillingPlan,
  currentMemberCount: number
): boolean {
  const limit = billingPlans[plan].teamMemberLimit;

  // Enterprise / unlimited
  if (limit === null) {
    return true;
  }

  return currentMemberCount < limit;
}

export function subscriptionAllows(
  subscription: {
    plan_code: BillingPlan;
    status: SubscriptionStatus;
    trial_ends_at: string;
  } | null,
  feature: BillingFeature
): boolean {
  if (!subscription) {
    return false;
  }

  // During the trial, the restaurant has full feature access.
  if (subscription.status === 'trialing') {
    const trialActive =
      new Date(subscription.trial_ends_at).getTime() > Date.now();

    return trialActive;
  }

  return (
    subscription.status === 'active' &&
    planIncludes(subscription.plan_code, feature)
  );
}