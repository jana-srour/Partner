import { supabase } from '@/lib/supabase';
import { getCurrentRestaurantBranchScope, isAllBranchOwner, UNASSIGNED_BRANCH_SCOPE_ID } from '@/lib/branch-scope';
import {
  getCurrentRestaurantDayBounds,
  normalizeRestaurantDayStart,
} from '@/lib/restaurant-day';

export type ReportDateRange = {
  from?: string;
  to?: string;
};

export type ReportRestaurant = {
  id: string;
  name: string;
  slug: string;
  currency: string;
  logo_url: string | null;
  restaurant_day_start?: string | null;
};

export type ReportCategory = {
  id: string;
  name: string;
  sort_order: number | null;
};

export type ReportMenuItem = {
  id: string;
  restaurant_id: string;
  category_id: string | null;
  name: string;
  description: string | null;
  price: number | null;
  image_url: string | null;
  is_available: boolean;
  sort_order: number | null;
  discount_type: string | null;
  discount_value: number | null;
  discount_enabled: boolean;
  discount_start_at: string | null;
  discount_end_at: string | null;
};

export type ReportOrder = {
  id: string;
  order_number: number | null;
  customer_name?: string | null;
  customer_phone?: string | null;
  customer_address?: string | null;
  table_number?: string | null;
  channel?: string | null;
  delivery_fee?: number | null;
  total: number | null;
  status: string;
  branch_id?: string | null;
  created_at: string;
};

export type ReportBranch = {
  id: string;
  name: string;
  code: string | null;
  is_main: boolean;
  is_active: boolean;
};

export type ReportOrderItem = {
  id: string;
  order_id: string;
  menu_item_id: string | null;
  item_name: string;
  quantity: number;
  unit_price: number;
  extras: unknown;
};

export type ReportDiscount = {
  id: string;
  restaurant_id: string;
  name: string;
  discount_type: string;
  discount_value: number;
  start_at: string | null;
  end_at: string | null;
  is_active: boolean;
  category_id: string | null;
  menu_item_id: string | null;
  created_at: string;
};

export type ReportPricingHistory = {
  id?: string;
  restaurant_id?: string;
  action?: string | null;
  adjustment_mode?: string | null;
  adjustment_value?: number | null;
  currency?: string | null;
  description?: string | null;
  created_at: string;
};

export type ReportMenuPricingHistory = {
  id?: string;
  restaurant_id?: string;
  menu_item_id?: string | null;
  item_name?: string | null;
  change_type?: string | null;
  direction?: string | null;
  old_price?: number | null;
  new_price?: number | null;
  old_discount_value?: number | null;
  new_discount_value?: number | null;
  discount_type?: string | null;
  summary?: string | null;
  created_at: string;
  details?: Record<string, unknown> | null;
};

export type ReportsData = {
  restaurant: ReportRestaurant;
  categories: ReportCategory[];
  menuItems: ReportMenuItem[];
  orders: ReportOrder[];
  branches: ReportBranch[];
  orderItems: ReportOrderItem[];
  discounts: ReportDiscount[];
  restaurantPricingHistory: ReportPricingHistory[];
  menuPricingHistory: ReportMenuPricingHistory[];
};

const CURRENCY_SYMBOL_MAP: Record<string, string> = {
  $: 'USD',
  'US$': 'USD',
  USD: 'USD',
  '€': 'EUR',
  EUR: 'EUR',
  '£': 'GBP',
  GBP: 'GBP',
  LBP: 'LBP',
  'ل.ل': 'LBP',
  'ل.ل.': 'LBP',
  LL: 'LBP',
  AED: 'AED',
  SAR: 'SAR',
  QAR: 'QAR',
  KWD: 'KWD',
  BHD: 'BHD',
  JOD: 'JOD',
  EGP: 'EGP',
  CAD: 'CAD',
  AUD: 'AUD',
  CHF: 'CHF',
  TRY: 'TRY',
  JPY: 'JPY',
};

const ZERO_DECIMAL_CURRENCIES = new Set(['LBP', 'JPY', 'KRW', 'VND', 'IQD']);
const THREE_DECIMAL_CURRENCIES = new Set(['KWD', 'BHD', 'JOD', 'OMR', 'TND']);

export function normalizeCurrencyCode(
  currency: string | null | undefined,
): string {
  const raw = String(currency || '').trim().toUpperCase();
  if (!raw) return 'USD';
  if (CURRENCY_SYMBOL_MAP[raw]) return CURRENCY_SYMBOL_MAP[raw];
  if (/^[A-Z]{3}$/.test(raw)) return raw;
  return 'USD';
}

export function getCurrencyDecimals(currency: string | null | undefined): number {
  const code = normalizeCurrencyCode(currency);
  if (ZERO_DECIMAL_CURRENCIES.has(code)) return 0;
  if (THREE_DECIMAL_CURRENCIES.has(code)) return 3;
  return 2;
}

export function formatReportMoney(
  value: number | null | undefined,
  currency: string | null | undefined,
): string {
  const amount = Number(value || 0);
  const safeAmount = Number.isFinite(amount) ? amount : 0;
  const code = normalizeCurrencyCode(currency);
  const decimals = getCurrencyDecimals(code);

  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: code,
      minimumFractionDigits: decimals === 0 ? 0 : 2,
      maximumFractionDigits: decimals,
    }).format(safeAmount);
  } catch {
    return `${currency || code} ${safeAmount.toFixed(decimals)}`;
  }
}

export function getExcelCurrencyFormat(currency: string | null | undefined): string {
  const code = normalizeCurrencyCode(currency);
  const decimals = getCurrencyDecimals(code);
  const prefix = code === 'USD' ? '$' : code === 'EUR' ? '€' : code === 'GBP' ? '£' : `${code} `;
  if (decimals === 0) return `"${prefix}"#,##0`;
  if (decimals === 3) return `"${prefix}"#,##0.000`;
  return `"${prefix}"#,##0.00`;
}

export function getReportPeriodRange(
  period: '7d' | '30d' | '90d' | '12m',
  anchor = new Date(),
  dayStart = '00:00',
): ReportDateRange {
  const currentDay = getCurrentRestaurantDayBounds(
    anchor,
    normalizeRestaurantDayStart(dayStart),
  );
  const start = new Date(currentDay.start);
  const end = new Date(currentDay.end);

  if (period === '7d') {
    start.setTime(start.getTime() - 6 * 24 * 60 * 60 * 1000);
  } else if (period === '30d') {
    start.setTime(start.getTime() - 29 * 24 * 60 * 60 * 1000);
  } else if (period === '90d') {
    start.setTime(start.getTime() - 89 * 24 * 60 * 60 * 1000);
  } else {
    // Cover 12 full calendar/business months ending at the current business day end
    start.setDate(1);
    start.setMonth(start.getMonth() - 11);
  }

  return {
    from: start.toISOString(),
    to: end.toISOString(),
  };
}

export function getCustomDateRange(
  customFrom: string,
  customTo: string,
): ReportDateRange {
  const from = new Date(`${customFrom}T00:00:00`);
  const to = new Date(`${customTo}T00:00:00`);
  to.setDate(to.getDate() + 1);
  return {
    from: from.toISOString(),
    to: to.toISOString(),
  };
}

export function getPeriodLabelText(
  period: '7d' | '30d' | '90d' | '12m' | 'custom',
  customFrom?: string,
  customTo?: string,
): string {
  switch (period) {
    case '7d':
      return 'Last 7 days';
    case '30d':
      return 'Last 30 days';
    case '90d':
      return 'Last 90 days';
    case '12m':
      return 'Last 12 months';
    case 'custom':
      return customFrom && customTo ? `${customFrom} to ${customTo}` : 'Custom range';
  }
}

export async function getCurrentRestaurantId(): Promise<string | null> {
  const scope = await getCurrentRestaurantBranchScope();
  return scope?.restaurantId ?? null;
}

function applyDateRange<
  T extends {
    gte: (column: string, value: string) => T;
    lt: (column: string, value: string) => T;
  },
>(query: T, range?: ReportDateRange): T {
  let result = query;

  if (range?.from) {
    result = result.gte('created_at', range.from);
  }

  if (range?.to) {
    result = result.lt('created_at', range.to);
  }

  return result;
}

async function fetchAllOrders(
  restaurantId: string,
  scope: Awaited<ReturnType<typeof getCurrentRestaurantBranchScope>>,
  range?: ReportDateRange,
): Promise<ReportOrder[]> {
  const pageSize = 1000;
  const rows: ReportOrder[] = [];
  let offset = 0;

  while (true) {
    let query = supabase
      .from('orders')
      .select(`
        id,
        order_number,
        customer_name,
        customer_phone,
        customer_address,
        table_number,
        channel,
        delivery_fee,
        total,
        status,
        branch_id,
        created_at
      `)
      .eq('restaurant_id', restaurantId)
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .range(offset, offset + pageSize - 1);

    if (scope && !isAllBranchOwner(scope)) {
      query = query.eq(
        'branch_id',
        scope.branchId || UNASSIGNED_BRANCH_SCOPE_ID,
      );
    }

    query = applyDateRange(query, range);

    const { data, error } = await query;

    if (error) {
      throw new Error(error.message || 'Could not load report orders.');
    }

    const batch = (data || []) as ReportOrder[];
    rows.push(...batch);

    if (batch.length < pageSize) {
      break;
    }

    offset += pageSize;
  }

  return rows;
}

async function fetchAllMenuPricingHistory(
  restaurantId: string,
): Promise<ReportMenuPricingHistory[]> {
  const pageSize = 1000;
  const rows: ReportMenuPricingHistory[] = [];
  let offset = 0;

  while (true) {
    const { data, error } = await supabase
      .from('menu_item_pricing_history')
      .select(`
        id,
        restaurant_id,
        menu_item_id,
        item_name,
        change_type,
        direction,
        old_price,
        new_price,
        old_discount_value,
        new_discount_value,
        discount_type,
        summary,
        created_at,
        details
      `)
      .eq('restaurant_id', restaurantId)
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      .range(offset, offset + pageSize - 1);

    if (error) {
      throw new Error(error.message || 'Could not load menu pricing history.');
    }

    const batch = (data || []) as ReportMenuPricingHistory[];
    rows.push(...batch);

    if (batch.length < pageSize) {
      break;
    }

    offset += pageSize;
  }

  return rows;
}

async function fetchOrderItemsChunked(
  orderIds: string[],
): Promise<ReportOrderItem[]> {
  if (orderIds.length === 0) return [];

  const chunkSize = 150;
  const allItems: ReportOrderItem[] = [];

  for (let i = 0; i < orderIds.length; i += chunkSize) {
    const chunk = orderIds.slice(i, i + chunkSize);
    let offset = 0;
    const pageSize = 1000;

    while (true) {
      const { data, error } = await supabase
        .from('order_items')
        .select(`
          id,
          order_id,
          menu_item_id,
          item_name,
          quantity,
          unit_price,
          extras
        `)
        .in('order_id', chunk)
        .range(offset, offset + pageSize - 1);

      if (error) {
        throw new Error(error.message || 'Could not load report order items.');
      }

      const batch = (data || []) as ReportOrderItem[];
      allItems.push(...batch);

      if (batch.length < pageSize) {
        break;
      }

      offset += pageSize;
    }
  }

  return allItems;
}

export async function getReportsData(
  range?: ReportDateRange,
): Promise<ReportsData | null> {
  const scope = await getCurrentRestaurantBranchScope();
  const restaurantId = scope?.restaurantId;

  if (!restaurantId) {
    return null;
  }

  let branchesQuery = supabase
    .from('restaurant_branches')
    .select('id, name, code, is_main, is_active')
    .eq('restaurant_id', restaurantId)
    .order('is_main', { ascending: false })
    .order('name', { ascending: true });

  if (scope && !isAllBranchOwner(scope)) {
    branchesQuery = branchesQuery.eq(
      'id',
      scope.branchId || UNASSIGNED_BRANCH_SCOPE_ID,
    );
  }

  const [
    restaurantResult,
    categoriesResult,
    menuItemsResult,
    orders,
    branchesResult,
    discountsResult,
    restaurantPricingHistoryResult,
    menuPricingHistory,
  ] = await Promise.all([
    supabase
      .from('restaurants')
      .select('id, name, slug, currency, logo_url, restaurant_day_start')
      .eq('id', restaurantId)
      .single(),

    supabase
      .from('categories')
      .select('id, name, sort_order')
      .eq('restaurant_id', restaurantId)
      .order('sort_order', { ascending: true }),

    supabase
      .from('menu_items')
      .select(`
        id,
        restaurant_id,
        category_id,
        name,
        description,
        price,
        image_url,
        is_available,
        sort_order,
        discount_type,
        discount_value,
        discount_enabled,
        discount_start_at,
        discount_end_at
      `)
      .eq('restaurant_id', restaurantId)
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: false }),

    fetchAllOrders(restaurantId, scope, range),

    branchesQuery,

    supabase
      .from('discounts')
      .select(`
        id,
        restaurant_id,
        name,
        discount_type,
        discount_value,
        start_at,
        end_at,
        is_active,
        category_id,
        menu_item_id,
        created_at
      `)
      .eq('restaurant_id', restaurantId)
      .order('created_at', { ascending: false }),

    supabase
      .from('restaurant_price_adjustment_history')
      .select(`
        id,
        restaurant_id,
        action,
        adjustment_mode,
        adjustment_value,
        currency,
        description,
        created_at
      `)
      .eq('restaurant_id', restaurantId)
      .order('created_at', { ascending: false }),

    fetchAllMenuPricingHistory(restaurantId),
  ]);

  const firstError =
    restaurantResult.error ||
    categoriesResult.error ||
    menuItemsResult.error ||
    branchesResult.error ||
    discountsResult.error ||
    restaurantPricingHistoryResult.error;

  if (firstError) {
    console.error('Reports data loading failed:', firstError);
    throw new Error(firstError.message || 'Could not load reports data.');
  }

  if (!restaurantResult.data) {
    return null;
  }

  /*
   * Menu Management stores item promotions directly on menu_items.
   * Keep the optional discounts table for installations that use it, but
   * always expose active/enabled menu-item promotions to reports as well.
   */
  const menuPromotions: ReportDiscount[] = (
    (menuItemsResult.data || []) as ReportMenuItem[]
  )
    .filter(
      (item) =>
        item.discount_enabled &&
        item.discount_type &&
        Number(item.discount_value || 0) > 0,
    )
    .map((item) => ({
      id: `menu-item-promotion:${item.id}`,
      restaurant_id: item.restaurant_id,
      name: item.name,
      discount_type: item.discount_type!,
      discount_value: Number(item.discount_value || 0),
      start_at: item.discount_start_at,
      end_at: item.discount_end_at,
      is_active: true,
      category_id: item.category_id,
      menu_item_id: item.id,
      created_at: item.discount_start_at || new Date().toISOString(),
    }));

  const storedDiscounts = (discountsResult.data || []) as ReportDiscount[];

  const discounts = [
    ...storedDiscounts,
    ...menuPromotions.filter(
      (menuPromotion) =>
        !storedDiscounts.some(
          (storedDiscount) =>
            storedDiscount.menu_item_id === menuPromotion.menu_item_id,
        ),
    ),
  ];

  const orderItems = await fetchOrderItemsChunked(
    orders.map((order) => order.id),
  );

  return {
    restaurant: restaurantResult.data as ReportRestaurant,
    categories: (categoriesResult.data || []) as ReportCategory[],
    menuItems: (menuItemsResult.data || []) as ReportMenuItem[],
    orders,
    branches: (branchesResult.data || []) as ReportBranch[],
    orderItems,
    discounts,
    restaurantPricingHistory: (restaurantPricingHistoryResult.data ||
      []) as ReportPricingHistory[],
    menuPricingHistory,
  };
}

export async function getReportsDataForPeriod(
  period: '7d' | '30d' | '90d' | '12m' | 'custom',
  customFrom?: string,
  customTo?: string,
): Promise<{ data: ReportsData | null; range: ReportDateRange }> {
  const scope = await getCurrentRestaurantBranchScope();
  const restaurantId = scope?.restaurantId;

  if (!restaurantId) {
    return { data: null, range: {} };
  }

  let range: ReportDateRange;
  if (period === 'custom') {
    if (!customFrom || !customTo) {
      throw new Error('Choose both start and end dates for a custom range.');
    }
    range = getCustomDateRange(customFrom, customTo);
    if (new Date(range.from!).getTime() >= new Date(range.to!).getTime()) {
      throw new Error('The end date must be on or after the start date.');
    }
  } else {
    const { data: restaurantMeta } = await supabase
      .from('restaurants')
      .select('restaurant_day_start')
      .eq('id', restaurantId)
      .single();

    range = getReportPeriodRange(
      period,
      new Date(),
      restaurantMeta?.restaurant_day_start || '00:00',
    );
  }

  const data = await getReportsData(range);
  return { data, range };
}