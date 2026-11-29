import {
  getOrderFinancialBucket,
  isCancelledOrderStatus,
  sumOrderAmounts,
} from '@/lib/order-financials';
import type {
  ReportDateRange,
  ReportDiscount,
  ReportMenuItem,
  ReportMenuPricingHistory,
  ReportOrder,
  ReportOrderItem,
  ReportsData,
} from '@/lib/reports/data';

export type OrderStage =
  | 'new'
  | 'preparing'
  | 'ready'
  | 'delivered'
  | 'cancelled'
  | 'other';

export function normalizeText(value: string | null | undefined) {
  return String(value ?? '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

export function getOrderStage(status: string | null | undefined): OrderStage {
  const normalized = String(status || '')
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, '_');

  switch (normalized) {
    case 'new':
      return 'new';
    case 'preparing':
    case 'processing':
    case 'in_progress':
      return 'preparing';
    case 'ready':
    case 'ready_for_pickup':
      return 'ready';
    case 'delivered':
    case 'completed':
    case 'complete':
    case 'paid':
    case 'done':
    case 'fulfilled':
      return 'delivered';
    case 'cancelled':
    case 'canceled':
    case 'rejected':
    case 'declined':
    case 'voided':
      return 'cancelled';
    default:
      return 'other';
  }
}

export function getOrderStageLabel(stage: OrderStage) {
  switch (stage) {
    case 'new':
      return 'New';
    case 'preparing':
      return 'Preparing';
    case 'ready':
      return 'Ready';
    case 'delivered':
      return 'Delivered';
    case 'cancelled':
      return 'Cancelled';
    default:
      return 'Other';
  }
}

export function getOrderServiceLabel(order: ReportOrder) {
  const channel = String(order.channel || '').trim().toLowerCase();
  if (channel === 'delivery' || Boolean(order.customer_address?.trim())) {
    return 'Delivery';
  }
  const tableNumber = order.table_number?.trim();
  return tableNumber ? `Dine-in · Table ${tableNumber}` : 'Dine-in';
}

export function formatOrderNumber(orderNumber: number | null | undefined) {
  return orderNumber === null || orderNumber === undefined ? '—' : `#${orderNumber}`;
}

export function getHistoricalMenuItemName(value: string | null | undefined) {
  return normalizeText(value).split(/\s+\+\s+/, 1)[0];
}

export function stripSizeFromItemName(value: string) {
  return value.replace(/\s*\([^()]+\)\s*$/, '').trim();
}

export function resolveOrderItemToMenuItem(
  orderItem: Pick<ReportOrderItem, 'menu_item_id' | 'item_name'>,
  menuItems: ReportMenuItem[],
  menuItemById: Map<string, ReportMenuItem>,
  menuItemsByName: Map<string, ReportMenuItem[]>,
): ReportMenuItem | null {
  if (orderItem.menu_item_id) {
    const direct = menuItemById.get(orderItem.menu_item_id);
    if (direct) return direct;
  }

  const baseName = getHistoricalMenuItemName(orderItem.item_name);
  if (!baseName) return null;

  const exactMatches = menuItemsByName.get(baseName);
  if (exactMatches && exactMatches.length === 1) {
    return exactMatches[0];
  }

  const withoutSize = stripSizeFromItemName(baseName);
  if (withoutSize && withoutSize !== baseName) {
    const sizeStrippedMatches =
      menuItemsByName.get(withoutSize) ??
      menuItems.filter((item) => normalizeText(item.name) === withoutSize);
    if (sizeStrippedMatches.length === 1) {
      return sizeStrippedMatches[0];
    }
  }

  return null;
}

export function getDurationDays(range?: ReportDateRange, fallback = 30) {
  if (!range?.from || !range?.to) return fallback;
  const fromMs = new Date(range.from).getTime();
  const toMs = new Date(range.to).getTime();
  if (!Number.isFinite(fromMs) || !Number.isFinite(toMs) || toMs <= fromMs) {
    return fallback;
  }
  return Math.max(1, Math.round((toMs - fromMs) / 86400000));
}

function localDateKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(
    date.getDate(),
  ).padStart(2, '0')}`;
}

export type SalesBucketRow = {
  key: string;
  label: string;
  orders: number;
  pendingOrders: number;
  cancelledOrders: number;
  revenue: number;
  deliveryFees: number;
  foodSubtotal: number;
  averageOrder: number;
  share: number;
};

export type SalesChannelRow = {
  channel: string;
  deliveredOrders: number;
  pendingOrders: number;
  cancelledOrders: number;
  revenue: number;
  foodSubtotal: number;
  deliveryFees: number;
  averageOrder: number;
  share: number;
};

export function computeSalesAnalytics(data: ReportsData, range?: ReportDateRange) {
  const orders = data.orders;
  const deliveredOrders = orders.filter(
    (order) => getOrderFinancialBucket(order.status) === 'delivered',
  );
  const pendingOrders = orders.filter(
    (order) => getOrderFinancialBucket(order.status) === 'pending',
  );
  const cancelledOrders = orders.filter((order) =>
    isCancelledOrderStatus(order.status),
  );

  const deliveredRevenue = sumOrderAmounts(orders, 'delivered');
  const pendingRevenue = sumOrderAmounts(orders, 'pending');
  const cancelledAmount = cancelledOrders.reduce(
    (sum, order) => sum + Number(order.total || 0),
    0,
  );
  const deliveryFees = deliveredOrders.reduce(
    (sum, order) => sum + Math.max(0, Number(order.delivery_fee || 0)),
    0,
  );
  const foodSubtotal = Math.max(0, deliveredRevenue - deliveryFees);
  const averageOrder =
    deliveredOrders.length > 0 ? deliveredRevenue / deliveredOrders.length : 0;
  const totalOrders = orders.length;
  const completionRate =
    totalOrders > 0 ? deliveredOrders.length / totalOrders : 0;
  const cancellationRate =
    totalOrders > 0 ? cancelledOrders.length / totalOrders : 0;

  // Channel summary
  const channelMap = new Map<
    string,
    {
      deliveredOrders: number;
      pendingOrders: number;
      cancelledOrders: number;
      revenue: number;
      deliveryFees: number;
    }
  >();

  for (const order of orders) {
    const channel = order.channel?.trim() || 'Direct / Unknown';
    const current = channelMap.get(channel) ?? {
      deliveredOrders: 0,
      pendingOrders: 0,
      cancelledOrders: 0,
      revenue: 0,
      deliveryFees: 0,
    };

    const bucket = getOrderFinancialBucket(order.status);
    if (bucket === 'delivered') {
      current.deliveredOrders += 1;
      current.revenue += Number(order.total || 0);
      current.deliveryFees += Math.max(0, Number(order.delivery_fee || 0));
    } else if (bucket === 'pending') {
      current.pendingOrders += 1;
    } else {
      current.cancelledOrders += 1;
    }

    channelMap.set(channel, current);
  }

  const channels: SalesChannelRow[] = Array.from(channelMap.entries())
    .sort((a, b) => b[1].revenue - a[1].revenue)
    .map(([channel, stats]) => ({
      channel,
      deliveredOrders: stats.deliveredOrders,
      pendingOrders: stats.pendingOrders,
      cancelledOrders: stats.cancelledOrders,
      revenue: stats.revenue,
      foodSubtotal: Math.max(0, stats.revenue - stats.deliveryFees),
      deliveryFees: stats.deliveryFees,
      averageOrder:
        stats.deliveredOrders > 0 ? stats.revenue / stats.deliveredOrders : 0,
      share: deliveredRevenue > 0 ? stats.revenue / deliveredRevenue : 0,
    }));

  // Time-series breakdown over exact range
  const startDate = range?.from
    ? new Date(range.from)
    : (() => {
        const d = new Date();
        d.setHours(0, 0, 0, 0);
        d.setDate(d.getDate() - 29);
        return d;
      })();
  const endDate = range?.to
    ? new Date(range.to)
    : (() => {
        const d = new Date();
        d.setHours(0, 0, 0, 0);
        d.setDate(d.getDate() + 1);
        return d;
      })();

  const durationDays = Math.max(
    1,
    Math.ceil((endDate.getTime() - startDate.getTime()) / 86400000),
  );

  const buckets: SalesBucketRow[] = [];

  if (durationDays <= 35) {
    const cursor = new Date(startDate);
    cursor.setHours(0, 0, 0, 0);
    while (cursor < endDate) {
      const bStart = new Date(cursor);
      const bEnd = new Date(cursor);
      bEnd.setDate(bEnd.getDate() + 1);

      const inBucket = orders.filter((order) => {
        const t = new Date(order.created_at).getTime();
        return t >= bStart.getTime() && t < bEnd.getTime();
      });

      const del = inBucket.filter(
        (order) => getOrderFinancialBucket(order.status) === 'delivered',
      );
      const pend = inBucket.filter(
        (order) => getOrderFinancialBucket(order.status) === 'pending',
      );
      const canc = inBucket.filter((order) =>
        isCancelledOrderStatus(order.status),
      );
      const rev = del.reduce((sum, o) => sum + Number(o.total || 0), 0);
      const fees = del.reduce(
        (sum, o) => sum + Math.max(0, Number(o.delivery_fee || 0)),
        0,
      );

      buckets.push({
        key: localDateKey(bStart),
        label: bStart.toLocaleDateString('en-US', {
          month: 'short',
          day: 'numeric',
          year: 'numeric',
        }),
        orders: del.length,
        pendingOrders: pend.length,
        cancelledOrders: canc.length,
        revenue: rev,
        deliveryFees: fees,
        foodSubtotal: Math.max(0, rev - fees),
        averageOrder: del.length > 0 ? rev / del.length : 0,
        share: deliveredRevenue > 0 ? rev / deliveredRevenue : 0,
      });

      cursor.setDate(cursor.getDate() + 1);
    }
  } else if (durationDays <= 120) {
    const cursor = new Date(startDate);
    cursor.setHours(0, 0, 0, 0);
    while (cursor < endDate) {
      const bStart = new Date(cursor);
      const bEnd = new Date(cursor);
      bEnd.setDate(bEnd.getDate() + 7);
      const effectiveEnd = bEnd > endDate ? endDate : bEnd;

      const inBucket = orders.filter((order) => {
        const t = new Date(order.created_at).getTime();
        return t >= bStart.getTime() && t < effectiveEnd.getTime();
      });

      const del = inBucket.filter(
        (order) => getOrderFinancialBucket(order.status) === 'delivered',
      );
      const pend = inBucket.filter(
        (order) => getOrderFinancialBucket(order.status) === 'pending',
      );
      const canc = inBucket.filter((order) =>
        isCancelledOrderStatus(order.status),
      );
      const rev = del.reduce((sum, o) => sum + Number(o.total || 0), 0);
      const fees = del.reduce(
        (sum, o) => sum + Math.max(0, Number(o.delivery_fee || 0)),
        0,
      );

      buckets.push({
        key: localDateKey(bStart),
        label: `Week of ${bStart.toLocaleDateString('en-US', {
          month: 'short',
          day: 'numeric',
          year: 'numeric',
        })}`,
        orders: del.length,
        pendingOrders: pend.length,
        cancelledOrders: canc.length,
        revenue: rev,
        deliveryFees: fees,
        foodSubtotal: Math.max(0, rev - fees),
        averageOrder: del.length > 0 ? rev / del.length : 0,
        share: deliveredRevenue > 0 ? rev / deliveredRevenue : 0,
      });

      cursor.setDate(cursor.getDate() + 7);
    }
  } else {
    const cursor = new Date(startDate.getFullYear(), startDate.getMonth(), 1);
    while (cursor < endDate) {
      const bStart = new Date(cursor);
      const bEnd = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1);

      const inBucket = orders.filter((order) => {
        const t = new Date(order.created_at).getTime();
        return (
          t >= Math.max(bStart.getTime(), startDate.getTime()) &&
          t < Math.min(bEnd.getTime(), endDate.getTime())
        );
      });

      const del = inBucket.filter(
        (order) => getOrderFinancialBucket(order.status) === 'delivered',
      );
      const pend = inBucket.filter(
        (order) => getOrderFinancialBucket(order.status) === 'pending',
      );
      const canc = inBucket.filter((order) =>
        isCancelledOrderStatus(order.status),
      );
      const rev = del.reduce((sum, o) => sum + Number(o.total || 0), 0);
      const fees = del.reduce(
        (sum, o) => sum + Math.max(0, Number(o.delivery_fee || 0)),
        0,
      );

      buckets.push({
        key: `${bStart.getFullYear()}-${String(bStart.getMonth() + 1).padStart(2, '0')}`,
        label: bStart.toLocaleDateString('en-US', {
          month: 'short',
          year: 'numeric',
        }),
        orders: del.length,
        pendingOrders: pend.length,
        cancelledOrders: canc.length,
        revenue: rev,
        deliveryFees: fees,
        foodSubtotal: Math.max(0, rev - fees),
        averageOrder: del.length > 0 ? rev / del.length : 0,
        share: deliveredRevenue > 0 ? rev / deliveredRevenue : 0,
      });

      cursor.setMonth(cursor.getMonth() + 1);
    }
  }

  return {
    totalOrders,
    deliveredCount: deliveredOrders.length,
    pendingCount: pendingOrders.length,
    cancelledCount: cancelledOrders.length,
    deliveredRevenue,
    foodSubtotal,
    deliveryFees,
    pendingRevenue,
    cancelledAmount,
    averageOrder,
    completionRate,
    cancellationRate,
    channels,
    series: buckets,
  };
}

export function computeOrdersAnalytics(data: ReportsData) {
  const orders = data.orders;
  const stageCounts: Record<OrderStage, number> = {
    new: 0,
    preparing: 0,
    ready: 0,
    delivered: 0,
    cancelled: 0,
    other: 0,
  };
  const stageValues: Record<OrderStage, number> = {
    new: 0,
    preparing: 0,
    ready: 0,
    delivered: 0,
    cancelled: 0,
    other: 0,
  };

  for (const order of orders) {
    const stage = getOrderStage(order.status);
    stageCounts[stage] += 1;
    stageValues[stage] += Number(order.total || 0);
  }

  const totalOrders = orders.length;
  const deliveredRevenue = sumOrderAmounts(orders, 'delivered');
  const pendingRevenue = sumOrderAmounts(orders, 'pending');
  const pendingCount =
    stageCounts.new + stageCounts.preparing + stageCounts.ready;
  const completionRate =
    totalOrders > 0 ? stageCounts.delivered / totalOrders : 0;
  const cancellationRate =
    totalOrders > 0 ? stageCounts.cancelled / totalOrders : 0;
  const averageDeliveredOrder =
    stageCounts.delivered > 0 ? deliveredRevenue / stageCounts.delivered : 0;

  const stages = (
    ['new', 'preparing', 'ready', 'delivered', 'cancelled', 'other'] as OrderStage[]
  )
    .filter((stage) => stage !== 'other' || stageCounts.other > 0)
    .map((stage) => ({
      stage: getOrderStageLabel(stage),
      orders: stageCounts[stage],
      share: totalOrders > 0 ? stageCounts[stage] / totalOrders : 0,
      totalValue: stageValues[stage],
    }));

  const hourly = Array.from({ length: 24 }, (_, hour) => ({
    hour,
    label: `${hour % 12 || 12}:00 ${hour >= 12 ? 'PM' : 'AM'}`,
    orders: 0,
    deliveredOrders: 0,
    deliveredRevenue: 0,
  }));

  for (const order of orders) {
    const hour = new Date(order.created_at).getHours();
    if (hour >= 0 && hour < 24) {
      hourly[hour].orders += 1;
      if (getOrderFinancialBucket(order.status) === 'delivered') {
        hourly[hour].deliveredOrders += 1;
        hourly[hour].deliveredRevenue += Number(order.total || 0);
      }
    }
  }

  return {
    totalOrders,
    stageCounts,
    pendingCount,
    completionRate,
    cancellationRate,
    deliveredRevenue,
    pendingRevenue,
    averageDeliveredOrder,
    stages,
    hourly: hourly.filter((h) => h.orders > 0),
  };
}

export function computeMenuAnalytics(data: ReportsData) {
  const categoryMap = new Map(data.categories.map((c) => [c.id, c.name]));
  const menuItemById = new Map(data.menuItems.map((m) => [m.id, m]));
  const menuItemsByName = new Map<string, ReportMenuItem[]>();

  for (const item of data.menuItems) {
    const key = normalizeText(item.name);
    if (!key) continue;
    const list = menuItemsByName.get(key) ?? [];
    list.push(item);
    menuItemsByName.set(key, list);
  }

  // Track non-cancelled orders (consistent with Menu Performance page rule)
  const orderMap = new Map(data.orders.map((o) => [o.id, o]));
  const trackedOrders = data.orders.filter(
    (order) => !isCancelledOrderStatus(order.status),
  );
  const trackedOrderIds = new Set(trackedOrders.map((o) => o.id));

  const salesByMenuItem = new Map<
    string,
    {
      sold: number;
      deliveredSold: number;
      revenue: number;
      deliveredRevenue: number;
    }
  >();

  const unlistedSales = new Map<
    string,
    { name: string; sold: number; revenue: number }
  >();

  for (const orderItem of data.orderItems) {
    if (!trackedOrderIds.has(orderItem.order_id)) continue;

    const qty = Number(orderItem.quantity || 0);
    const unitPrice = Number(orderItem.unit_price || 0);
    if (!Number.isFinite(qty) || qty <= 0 || !Number.isFinite(unitPrice) || unitPrice < 0) {
      continue;
    }

    const lineTotal = qty * unitPrice;
    const parentOrder = orderMap.get(orderItem.order_id);
    const isDelivered =
      parentOrder && getOrderFinancialBucket(parentOrder.status) === 'delivered';

    const matched = resolveOrderItemToMenuItem(
      orderItem,
      data.menuItems,
      menuItemById,
      menuItemsByName,
    );

    if (matched) {
      const current = salesByMenuItem.get(matched.id) ?? {
        sold: 0,
        deliveredSold: 0,
        revenue: 0,
        deliveredRevenue: 0,
      };
      current.sold += qty;
      current.revenue += lineTotal;
      if (isDelivered) {
        current.deliveredSold += qty;
        current.deliveredRevenue += lineTotal;
      }
      salesByMenuItem.set(matched.id, current);
    } else {
      const label =
        stripSizeFromItemName(
          String(orderItem.item_name || 'Deleted Item').split(' + ')[0],
        ) || 'Deleted Item';
      const key = normalizeText(label);
      const current = unlistedSales.get(key) ?? { name: label, sold: 0, revenue: 0 };
      current.sold += qty;
      current.revenue += lineTotal;
      unlistedSales.set(key, current);
    }
  }

  const getPromoLabel = (item: ReportMenuItem) => {
    if (!item.discount_enabled) return 'None';
    const val = Number(item.discount_value || 0);
    if (!Number.isFinite(val) || val <= 0) return 'None';
    return item.discount_type === 'percentage' ? `${val}% off` : `${val} off`;
  };

  const baseMenuRows = data.menuItems.map((item) => {
    const stats = salesByMenuItem.get(item.id);
    return {
      id: item.id,
      name: item.name,
      category: item.category_id
        ? categoryMap.get(item.category_id) || 'Uncategorized'
        : 'Uncategorized',
      currentPrice: Number(item.price || 0),
      promotion: getPromoLabel(item),
      available: item.is_available ? 'Yes' : 'No',
      sold: stats?.sold ?? 0,
      deliveredSold: stats?.deliveredSold ?? 0,
      revenue: stats?.revenue ?? 0,
      deliveredRevenue: stats?.deliveredRevenue ?? 0,
      isUnlisted: false,
    };
  });

  const unlistedRows = Array.from(unlistedSales.entries()).map(([key, stats]) => ({
    id: `unlisted:${key}`,
    name: `${stats.name} (Removed)`,
    category: 'Deleted / Unlisted',
    currentPrice: 0,
    promotion: 'None',
    available: 'No',
    sold: stats.sold,
    deliveredSold: 0,
    revenue: stats.revenue,
    deliveredRevenue: 0,
    isUnlisted: true,
  }));

  const combinedRows = [...baseMenuRows, ...unlistedRows];
  const totalMenuRevenue = combinedRows.reduce((s, r) => s + r.revenue, 0);
  const totalUnitsSold = combinedRows.reduce((s, r) => s + r.sold, 0);

  const ranked = [...combinedRows]
    .filter((r) => r.sold > 0)
    .sort((a, b) => (b.revenue !== a.revenue ? b.revenue - a.revenue : b.sold - a.sold));
  const rankMap = new Map(ranked.map((r, i) => [r.id, i + 1]));

  const items = combinedRows
    .map((row) => ({
      rank: rankMap.get(row.id) ?? null,
      ...row,
      share: totalMenuRevenue > 0 ? row.revenue / totalMenuRevenue : 0,
    }))
    .sort((a, b) => (b.revenue !== a.revenue ? b.revenue - a.revenue : b.sold - a.sold));

  // Category performance
  const categoryStats = new Map<
    string,
    { itemCount: number; sold: number; revenue: number }
  >();

  for (const cat of data.categories) {
    categoryStats.set(cat.name, { itemCount: 0, sold: 0, revenue: 0 });
  }

  for (const row of items) {
    const existing = categoryStats.get(row.category) ?? {
      itemCount: 0,
      sold: 0,
      revenue: 0,
    };
    if (!row.isUnlisted) {
      existing.itemCount += 1;
    }
    existing.sold += row.sold;
    existing.revenue += row.revenue;
    categoryStats.set(row.category, existing);
  }

  const categories = Array.from(categoryStats.entries())
    .filter(([name, stats]) => name !== 'Deleted / Unlisted' || stats.sold > 0)
    .map(([category, stats]) => ({
      category,
      itemCount: stats.itemCount,
      sold: stats.sold,
      revenue: stats.revenue,
      share: totalMenuRevenue > 0 ? stats.revenue / totalMenuRevenue : 0,
    }))
    .sort((a, b) => b.revenue - a.revenue);

  const activeItemsCount = data.menuItems.filter((i) => i.is_available).length;
  const bestSeller = ranked[0]?.name || '—';
  const topCategory = categories[0]?.category || '—';

  return {
    totalCatalogItems: data.menuItems.length,
    activeItemsCount,
    trackedOrdersCount: trackedOrders.length,
    totalUnitsSold,
    totalMenuRevenue,
    bestSeller,
    topCategory,
    items,
    categories,
  };
}

function promotionIsValidAt(promotion: ReportDiscount, timestampMs: number) {
  if (!Number.isFinite(timestampMs)) return false;
  if (promotion.start_at) {
    const start = new Date(promotion.start_at).getTime();
    if (!Number.isNaN(start) && timestampMs < start) return false;
  }
  if (promotion.end_at) {
    const end = new Date(promotion.end_at).getTime();
    if (!Number.isNaN(end) && timestampMs >= end) return false;
  }
  return true;
}

function promotionMatchesOrderItem(
  promotion: ReportDiscount,
  menuItemId: string | null,
  categoryId: string | null,
) {
  if (promotion.menu_item_id) return promotion.menu_item_id === menuItemId;
  if (promotion.category_id) return promotion.category_id === categoryId;
  return true;
}

export function computePromotionsAnalytics(
  data: ReportsData,
  asOfTimestamp = Date.now(),
) {
  const categoryMap = new Map(data.categories.map((c) => [c.id, c.name]));
  const menuItemMap = new Map(data.menuItems.map((m) => [m.id, m]));
  const menuItemsByName = new Map<string, ReportMenuItem[]>();

  for (const item of data.menuItems) {
    const key = normalizeText(item.name);
    if (!key) continue;
    const list = menuItemsByName.get(key) ?? [];
    list.push(item);
    menuItemsByName.set(key, list);
  }

  const getStatusLabel = (promotion: ReportDiscount) => {
    if (!promotion.is_active) return 'Disabled';
    if (promotion.start_at && new Date(promotion.start_at).getTime() > asOfTimestamp) {
      return 'Scheduled';
    }
    if (promotion.end_at && new Date(promotion.end_at).getTime() <= asOfTimestamp) {
      return 'Expired';
    }
    return 'Active';
  };

  const getScopeInfo = (promotion: ReportDiscount) => {
    if (promotion.menu_item_id) {
      return {
        scope: 'Menu Item',
        target: menuItemMap.get(promotion.menu_item_id)?.name || promotion.name,
      };
    }
    if (promotion.category_id) {
      return {
        scope: 'Category',
        target: categoryMap.get(promotion.category_id) || 'Category',
      };
    }
    return { scope: 'Restaurant-wide', target: 'All menu items' };
  };

  const promotionsMap = new Map(
    data.discounts.map((promotion) => {
      const scopeInfo = getScopeInfo(promotion);
      return [
        promotion.id,
        {
          id: promotion.id,
          name: promotion.name,
          scope: scopeInfo.scope,
          target: scopeInfo.target,
          type:
            promotion.discount_type === 'percentage'
              ? `${promotion.discount_value}% off`
              : `${promotion.discount_value} off`,
          discountTypeRaw: promotion.discount_type,
          discountValueRaw: Number(promotion.discount_value || 0),
          status: getStatusLabel(promotion),
          startAt: promotion.start_at,
          endAt: promotion.end_at,
          usage: 0,
          unitsSold: 0,
          discount: 0,
          revenue: 0,
        },
      ];
    }),
  );

  // Exclude cancelled / rejected / declined / voided orders!
  const validOrders = data.orders.filter(
    (order) => !isCancelledOrderStatus(order.status),
  );
  const itemsByOrderId = new Map<string, ReportOrderItem[]>();
  for (const item of data.orderItems) {
    const list = itemsByOrderId.get(item.order_id) ?? [];
    list.push(item);
    itemsByOrderId.set(item.order_id, list);
  }

  const promotedOrderIds = new Set<string>();

  for (const order of validOrders) {
    const orderItems = itemsByOrderId.get(order.id) ?? [];
    if (orderItems.length === 0) continue;

    const orderMs = new Date(order.created_at).getTime();
    let orderUsedPromo = false;

    for (const item of orderItems) {
      const matchedMenuItem = resolveOrderItemToMenuItem(
        item,
        data.menuItems,
        menuItemMap,
        menuItemsByName,
      );
      const effectiveMenuItemId = item.menu_item_id || matchedMenuItem?.id || null;
      const categoryId = matchedMenuItem?.category_id ?? null;

      const matching = data.discounts
        .filter(
          (p) =>
            p.is_active &&
            Number(p.discount_value || 0) > 0 &&
            promotionIsValidAt(p, orderMs) &&
            promotionMatchesOrderItem(p, effectiveMenuItemId, categoryId),
        )
        .sort((a, b) => {
          const rank = (p: ReportDiscount) =>
            p.menu_item_id ? 3 : p.category_id ? 2 : 1;
          const diff = rank(b) - rank(a);
          if (diff !== 0) return diff;
          return (
            new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
          );
        });

      const promotion = matching[0];
      if (!promotion) continue;

      const row = promotionsMap.get(promotion.id);
      if (!row) continue;

      const quantity = Math.max(Number(item.quantity || 0), 0);
      const unitPrice = Math.max(Number(item.unit_price || 0), 0);
      if (quantity <= 0) continue;

      // order_items.unit_price is ALREADY net of discounts at checkout!
      const paidRevenue = unitPrice * quantity;
      const menuPrice = matchedMenuItem
        ? Math.max(Number(matchedMenuItem.price || 0), 0)
        : unitPrice;
      const hasExtras = String(item.item_name || '').includes(' + ');

      let discountAmount = 0;
      if (promotion.discount_type === 'percentage') {
        const rate = Math.min(Math.max(promotion.discount_value || 0, 0), 100) / 100;
        if (rate > 0) {
          if (
            !hasExtras &&
            menuPrice > 0 &&
            Math.abs(menuPrice * (1 - rate) - unitPrice) <= 0.05
          ) {
            discountAmount = Math.max(0, (menuPrice - unitPrice) * quantity);
          } else if (!hasExtras && rate < 1) {
            const impliedOriginal = unitPrice / (1 - rate);
            discountAmount = Math.max(0, (impliedOriginal - unitPrice) * quantity);
          } else if (menuPrice > 0) {
            discountAmount = menuPrice * rate * quantity;
          }
        }
      } else if (
        promotion.discount_type === 'fixed' ||
        promotion.discount_type === 'amount'
      ) {
        const rawFixed = Math.max(promotion.discount_value || 0, 0) * quantity;
        discountAmount =
          menuPrice > 0 && !hasExtras && menuPrice >= unitPrice
            ? Math.min(rawFixed, menuPrice * quantity)
            : rawFixed;
      }

      row.usage += 1;
      row.unitsSold += quantity;
      row.discount += discountAmount;
      row.revenue += paidRevenue;
      orderUsedPromo = true;
    }

    if (orderUsedPromo) {
      promotedOrderIds.add(order.id);
    }
  }

  const promotions = Array.from(promotionsMap.values()).sort((a, b) =>
    b.revenue !== a.revenue ? b.revenue - a.revenue : b.usage - a.usage,
  );

  const activePromotions = promotions.filter((p) => p.status === 'Active').length;
  const promotionOrders = promotedOrderIds.size;
  const discountGiven = promotions.reduce((sum, p) => sum + p.discount, 0);
  const promotedRevenue = promotions.reduce((sum, p) => sum + p.revenue, 0);
  const averageDiscount =
    promotionOrders > 0 ? discountGiven / promotionOrders : 0;
  const promotionUsageRate =
    validOrders.length > 0 ? promotionOrders / validOrders.length : 0;

  const weekdayCounts = new Map<number, number>();
  for (const order of validOrders) {
    if (!promotedOrderIds.has(order.id)) continue;
    const day = new Date(order.created_at).getDay();
    weekdayCounts.set(day, (weekdayCounts.get(day) || 0) + 1);
  }

  const trend = [
    { label: 'Mon', orders: weekdayCounts.get(1) || 0 },
    { label: 'Tue', orders: weekdayCounts.get(2) || 0 },
    { label: 'Wed', orders: weekdayCounts.get(3) || 0 },
    { label: 'Thu', orders: weekdayCounts.get(4) || 0 },
    { label: 'Fri', orders: weekdayCounts.get(5) || 0 },
    { label: 'Sat', orders: weekdayCounts.get(6) || 0 },
    { label: 'Sun', orders: weekdayCounts.get(0) || 0 },
  ];

  const bestPromotion = promotions[0] || null;
  const mostUsed =
    [...promotions].sort((a, b) => b.usage - a.usage)[0] || null;
  const largestDiscount =
    [...promotions].sort((a, b) => b.discount - a.discount)[0] || null;

  return {
    trackedOrders: validOrders.length,
    activePromotions,
    promotionOrders,
    discountGiven,
    promotedRevenue,
    averageDiscount,
    promotionUsageRate,
    promotions,
    trend,
    bestPromotion,
    mostUsed,
    largestDiscount,
  };
}

export function computePricingAnalytics(
  data: ReportsData,
  range?: ReportDateRange,
) {
  const fromMs = range?.from ? new Date(range.from).getTime() : 0;
  const toMs = range?.to ? new Date(range.to).getTime() : Number.MAX_SAFE_INTEGER;

  const inRange = (iso: string) => {
    const t = new Date(iso).getTime();
    return Number.isFinite(t) && t >= fromMs && t < toMs;
  };

  const categoryMap = new Map(data.categories.map((c) => [c.id, c.name]));
  const menuItemById = new Map(data.menuItems.map((m) => [m.id, m]));
  const menuByNameGroups = new Map<string, ReportMenuItem[]>();
  for (const item of data.menuItems) {
    const k = normalizeText(item.name);
    if (!k) continue;
    const list = menuByNameGroups.get(k) ?? [];
    list.push(item);
    menuByNameGroups.set(k, list);
  }
  const uniqueByName = new Map<string, ReportMenuItem>();
  for (const [k, list] of menuByNameGroups) {
    if (list.length === 1) uniqueByName.set(k, list[0]);
  }

  const resolveMenuItem = (rec: Pick<ReportMenuPricingHistory, 'menu_item_id' | 'item_name'>) => {
    if (rec.menu_item_id && menuItemById.has(rec.menu_item_id)) {
      return menuItemById.get(rec.menu_item_id)!;
    }
    return uniqueByName.get(normalizeText(rec.item_name)) || null;
  };

  const filteredItemHistory = data.menuPricingHistory.filter((r) => inRange(r.created_at));
  const filteredBulkHistory = data.restaurantPricingHistory.filter((r) =>
    inRange(r.created_at),
  );

  const changes = filteredItemHistory.map((record, index) => {
    const item = resolveMenuItem(record);
    const categoryId = item?.category_id || 'uncategorized';
    const categoryName = item?.category_id
      ? categoryMap.get(item.category_id) || 'Uncategorized'
      : 'Uncategorized';

    const oldPrice = record.old_price == null ? null : Number(record.old_price);
    const newPrice = record.new_price == null ? null : Number(record.new_price);

    let direction: 'increase' | 'decrease' | 'unchanged' = 'unchanged';
    if (record.direction === 'up' || record.direction === 'increase') {
      direction = 'increase';
    } else if (record.direction === 'down' || record.direction === 'decrease') {
      direction = 'decrease';
    } else if (oldPrice !== null && newPrice !== null) {
      if (newPrice > oldPrice) direction = 'increase';
      else if (newPrice < oldPrice) direction = 'decrease';
    }

    const percentage =
      oldPrice !== null && newPrice !== null && oldPrice !== 0
        ? ((newPrice - oldPrice) / Math.abs(oldPrice)) * 100
        : null;

    const priceDiff =
      oldPrice !== null && newPrice !== null ? newPrice - oldPrice : null;

    return {
      id: record.id || `${record.created_at}-${index}`,
      itemKey: item?.id || normalizeText(record.item_name),
      itemName: item?.name || record.item_name || 'Unknown menu item',
      categoryId,
      categoryName,
      changeType: record.change_type || 'price',
      direction,
      oldPrice,
      newPrice,
      priceDiff,
      percentage,
      summary: record.summary || record.change_type || 'Price updated',
      createdAt: record.created_at,
    };
  });

  const increases = changes.filter((c) => c.direction === 'increase');
  const decreases = changes.filter((c) => c.direction === 'decrease');
  const percentages = changes
    .map((c) => c.percentage)
    .filter((v): v is number => v !== null && Number.isFinite(v));

  const avgAdjustmentPct =
    percentages.length > 0
      ? percentages.reduce((s, v) => s + v, 0) / percentages.length
      : 0;

  const currentPrices = data.menuItems
    .map((i) => Number(i.price))
    .filter((p) => Number.isFinite(p) && p >= 0);
  const avgCurrentPrice =
    currentPrices.length > 0
      ? currentPrices.reduce((s, p) => s + p, 0) / currentPrices.length
      : 0;

  const uniqueItems = new Set(changes.map((c) => c.itemKey));

  const catHistory = new Map<
    string,
    { changes: number; increases: number; decreases: number }
  >();
  for (const ch of changes) {
    const entry = catHistory.get(ch.categoryId) ?? {
      changes: 0,
      increases: 0,
      decreases: 0,
    };
    entry.changes += 1;
    if (ch.direction === 'increase') entry.increases += 1;
    if (ch.direction === 'decrease') entry.decreases += 1;
    catHistory.set(ch.categoryId, entry);
  }

  const categoryPricing = data.categories.map((cat) => {
    const items = data.menuItems.filter((i) => i.category_id === cat.id);
    const prices = items
      .map((i) => Number(i.price))
      .filter((p) => Number.isFinite(p) && p >= 0);
    const h = catHistory.get(cat.id) ?? { changes: 0, increases: 0, decreases: 0 };
    return {
      category: cat.name,
      itemCount: items.length,
      averagePrice:
        prices.length > 0
          ? prices.reduce((s, p) => s + p, 0) / prices.length
          : 0,
      changes: h.changes,
      increases: h.increases,
      decreases: h.decreases,
    };
  });

  const uncategorized = data.menuItems.filter((i) => !i.category_id);
  if (uncategorized.length > 0) {
    const prices = uncategorized
      .map((i) => Number(i.price))
      .filter((p) => Number.isFinite(p) && p >= 0);
    const h = catHistory.get('uncategorized') ?? {
      changes: 0,
      increases: 0,
      decreases: 0,
    };
    categoryPricing.push({
      category: 'Uncategorized',
      itemCount: uncategorized.length,
      averagePrice:
        prices.length > 0
          ? prices.reduce((s, p) => s + p, 0) / prices.length
          : 0,
      changes: h.changes,
      increases: h.increases,
      decreases: h.decreases,
    });
  }

  return {
    totalChanges: changes.length,
    increasesCount: increases.length,
    decreasesCount: decreases.length,
    repricedItems: uniqueItems.size,
    avgAdjustmentPct,
    avgCurrentPrice,
    bulkAdjustmentsCount: filteredBulkHistory.length,
    changes,
    categoryPricing,
    bulkAdjustments: filteredBulkHistory,
  };
}

export function isAnonymousCustomerName(value: string | null | undefined) {
  const n = normalizeText(value);
  return (
    !n ||
    n === 'guest' ||
    n === 'unknown' ||
    n === 'anonymous' ||
    n === 'walk-in' ||
    n === 'walkin'
  );
}

export function computeCustomersAnalytics(data: ReportsData) {
  const trackedOrders = data.orders.filter(
    (order) => !isCancelledOrderStatus(order.status),
  );

  const customersMap = new Map<
    string,
    {
      name: string;
      phone: string;
      address: string;
      orders: number;
      deliveredOrders: number;
      spend: number;
      first: string;
      last: string;
    }
  >();

  let guestOrdersCount = 0;

  for (const order of trackedOrders) {
    if (isAnonymousCustomerName(order.customer_name)) {
      guestOrdersCount += 1;
      continue;
    }

    const name = order.customer_name!.trim();
    const phone = order.customer_phone?.trim() || '';
    const address = order.customer_address?.trim() || '';
    const normalizedPhone = phone.replace(/\D/g, '');
    const key = normalizedPhone
      ? `phone:${normalizedPhone}`
      : `name:${normalizeText(name)}`;

    const isDelivered = getOrderFinancialBucket(order.status) === 'delivered';
    const orderTotal = Number(order.total || 0);
    const existing = customersMap.get(key);

    if (existing) {
      existing.orders += 1;
      if (isDelivered) existing.deliveredOrders += 1;
      existing.spend += orderTotal;
      if (phone) existing.phone = phone;
      if (address) existing.address = address;
      if (order.created_at < existing.first) existing.first = order.created_at;
      if (order.created_at > existing.last) existing.last = order.created_at;
    } else {
      customersMap.set(key, {
        name,
        phone,
        address,
        orders: 1,
        deliveredOrders: isDelivered ? 1 : 0,
        spend: orderTotal,
        first: order.created_at,
        last: order.created_at,
      });
    }
  }

  const customers = Array.from(customersMap.values())
    .map((c) => ({
      ...c,
      averageOrder: c.orders > 0 ? c.spend / c.orders : 0,
      segment: c.orders >= 3 ? 'Frequent (3+)' : c.orders >= 2 ? 'Returning' : 'Single Order',
    }))
    .sort((a, b) => b.spend - a.spend);

  const totalCustomers = customers.length;
  const returningCustomers = customers.filter((c) => c.orders >= 2).length;
  const frequentCustomers = customers.filter((c) => c.orders >= 3).length;
  const singleOrderCustomers = totalCustomers - returningCustomers;
  const highValueThreshold = totalCustomers === 0 ? 0 : Math.max(1, Math.ceil(totalCustomers * 0.12));
  const repeatRate = totalCustomers > 0 ? returningCustomers / totalCustomers : 0;
  const identifiableSpend = customers.reduce((s, c) => s + c.spend, 0);
  const identifiableOrders = customers.reduce((s, c) => s + c.orders, 0);
  const avgOrdersPerCustomer =
    totalCustomers > 0 ? identifiableOrders / totalCustomers : 0;
  const avgSpendPerCustomer =
    totalCustomers > 0 ? identifiableSpend / totalCustomers : 0;

  const segments = [
    {
      segment: 'Single-Order Customers',
      customers: singleOrderCustomers,
      share: totalCustomers > 0 ? singleOrderCustomers / totalCustomers : 0,
      description: 'Customers with 1 tracked order in this period',
    },
    {
      segment: 'Returning Customers (2+)',
      customers: returningCustomers,
      share: repeatRate,
      description: 'Customers with 2 or more orders in this period',
    },
    {
      segment: 'Frequent Customers (3+)',
      customers: frequentCustomers,
      share: totalCustomers > 0 ? frequentCustomers / totalCustomers : 0,
      description: 'Loyal customers with 3 or more orders',
    },
    {
      segment: 'Top High-Value (Top 12%)',
      customers: highValueThreshold,
      share: totalCustomers > 0 ? highValueThreshold / totalCustomers : 0,
      description: 'Highest spending customers in this period',
    },
  ];

  return {
    trackedOrdersCount: trackedOrders.length,
    guestOrdersCount,
    totalCustomers,
    returningCustomers,
    frequentCustomers,
    repeatRate,
    avgOrdersPerCustomer,
    avgSpendPerCustomer,
    identifiableSpend,
    segments,
    customers,
  };
}

export function computeOperationsAnalytics(
  data: ReportsData,
  range?: ReportDateRange,
) {
  const orders = data.orders;
  const completedOrders = orders.filter(
    (o) => getOrderFinancialBucket(o.status) === 'delivered',
  );
  const pendingOrders = orders.filter(
    (o) => getOrderFinancialBucket(o.status) === 'pending',
  );
  const cancelledOrders = orders.filter((o) =>
    isCancelledOrderStatus(o.status),
  );

  const totalOrders = orders.length;
  const completionRate =
    totalOrders > 0 ? completedOrders.length / totalOrders : 0;
  const cancellationRate =
    totalOrders > 0 ? cancelledOrders.length / totalOrders : 0;
  const durationDays = getDurationDays(range, 30);
  const ordersPerDay = totalOrders > 0 ? totalOrders / durationDays : 0;

  // Status breakdown
  const statusMap = new Map<string, { orders: number; value: number }>();
  for (const order of orders) {
    const label = getOrderStageLabel(getOrderStage(order.status));
    const cur = statusMap.get(label) ?? { orders: 0, value: 0 };
    cur.orders += 1;
    cur.value += Number(order.total || 0);
    statusMap.set(label, cur);
  }
  const statusBreakdown = Array.from(statusMap.entries())
    .sort((a, b) => b[1].orders - a[1].orders)
    .map(([status, stats]) => ({
      status,
      orders: stats.orders,
      share: totalOrders > 0 ? stats.orders / totalOrders : 0,
      value: stats.value,
    }));

  // Hourly workload
  const hourly = Array.from({ length: 24 }, (_, hour) => ({
    hour,
    label: `${hour % 12 || 12} ${hour >= 12 ? 'PM' : 'AM'}`,
    orders: 0,
    completed: 0,
    cancelled: 0,
  }));
  for (const order of orders) {
    const h = new Date(order.created_at).getHours();
    if (h >= 0 && h < 24) {
      hourly[h].orders += 1;
      if (getOrderFinancialBucket(order.status) === 'delivered') {
        hourly[h].completed += 1;
      } else if (isCancelledOrderStatus(order.status)) {
        hourly[h].cancelled += 1;
      }
    }
  }
  const activeHours = hourly.filter((h) => h.orders > 0);
  const peakHour =
    activeHours.length > 0
      ? activeHours.reduce((best, cur) => (cur.orders > best.orders ? cur : best))
      : null;
  const lowestHour =
    activeHours.length > 0
      ? activeHours.reduce((best, cur) => (cur.orders < best.orders ? cur : best))
      : null;

  // Weekday breakdown
  const dayNames = [
    'Sunday',
    'Monday',
    'Tuesday',
    'Wednesday',
    'Thursday',
    'Friday',
    'Saturday',
  ];
  const weekdays = dayNames.map((name, idx) => ({
    dayIndex: idx,
    day: name,
    orders: 0,
    completed: 0,
    pending: 0,
    cancelled: 0,
  }));
  for (const order of orders) {
    const d = new Date(order.created_at).getDay();
    const row = weekdays[d];
    row.orders += 1;
    const bucket = getOrderFinancialBucket(order.status);
    if (bucket === 'delivered') row.completed += 1;
    else if (bucket === 'pending') row.pending += 1;
    else row.cancelled += 1;
  }
  const weekdayRows = weekdays.map((w) => {
    const rate = w.orders > 0 ? w.completed / w.orders : 0;
    return {
      ...w,
      completionRate: rate,
      health: w.orders === 0 ? 'No data' : rate >= 0.95 ? 'Healthy' : 'Monitor',
    };
  });

  return {
    totalOrders,
    completedOrders: completedOrders.length,
    pendingOrders: pendingOrders.length,
    cancelledOrders: cancelledOrders.length,
    completionRate,
    cancellationRate,
    ordersPerDay,
    peakHour,
    lowestHour,
    statusBreakdown,
    hourlyWorkload: activeHours.map((h) => ({
      ...h,
      share: totalOrders > 0 ? h.orders / totalOrders : 0,
    })),
    weekdayRows,
  };
}

export function computeBranchesAnalytics(data: ReportsData) {
  const totalDeliveredRevenue = sumOrderAmounts(data.orders, 'delivered');

  const buildBranchSummary = (
    id: string,
    name: string,
    code: string,
    isMain: boolean,
    statusLabel: string,
    orders: ReportOrder[],
  ) => {
    const delivered = orders.filter(
      (o) => getOrderFinancialBucket(o.status) === 'delivered',
    );
    const pending = orders.filter(
      (o) => getOrderFinancialBucket(o.status) === 'pending',
    );
    const cancelled = orders.filter(
      (o) => getOrderFinancialBucket(o.status) === 'excluded',
    );
    const deliveredRevenue = sumOrderAmounts(orders, 'delivered');
    const pendingRevenue = sumOrderAmounts(orders, 'pending');

    return {
      id,
      name,
      code,
      isMain,
      status: statusLabel,
      totalOrders: orders.length,
      delivered: delivered.length,
      pending: pending.length,
      cancelled: cancelled.length,
      deliveredRevenue,
      pendingRevenue,
      averageDeliveredOrder:
        delivered.length > 0 ? deliveredRevenue / delivered.length : 0,
      revenueShare:
        totalDeliveredRevenue > 0 ? deliveredRevenue / totalDeliveredRevenue : 0,
    };
  };

  const rows = data.branches.map((branch) =>
    buildBranchSummary(
      branch.id,
      branch.name,
      branch.code || '—',
      branch.is_main,
      branch.is_active ? 'Active' : 'Inactive',
      data.orders.filter((order) => order.branch_id === branch.id),
    ),
  );

  const unassignedOrders = data.orders.filter((order) => !order.branch_id);
  if (unassignedOrders.length > 0) {
    rows.push(
      buildBranchSummary(
        'unassigned',
        'Unassigned',
        '—',
        false,
        'Unassigned',
        unassignedOrders,
      ),
    );
  }

  rows.sort((a, b) => b.deliveredRevenue - a.deliveredRevenue);

  return {
    configuredBranches: data.branches.length,
    activeBranches: data.branches.filter((b) => b.is_active).length,
    totalOrders: data.orders.length,
    deliveredOrders: rows.reduce((s, r) => s + r.delivered, 0),
    pendingOrders: rows.reduce((s, r) => s + r.pending, 0),
    cancelledOrders: rows.reduce((s, r) => s + r.cancelled, 0),
    totalDeliveredRevenue,
    totalPendingRevenue: rows.reduce((s, r) => s + r.pendingRevenue, 0),
    branches: rows,
  };
}
