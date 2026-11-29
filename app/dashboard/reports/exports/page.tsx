'use client';

import {
  BarChart3,
  CalendarDays,
  CheckCircle2,
  Download,
  FileArchive,
  FileSpreadsheet,
  FileText,
  Filter,
  GitBranch,
  History,
  LockKeyhole,
  Package,
  ReceiptText,
  RefreshCw,
  ShoppingBag,
  TrendingUp,
  Users,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import * as XLSX from 'xlsx-js-style';
import { supabase } from '@/lib/supabase';
import {
  subscriptionAllows,
  type BillingPlan,
  type SubscriptionStatus,
} from '@/lib/billing/plans';
import { getOrderFinancialBucket } from '@/lib/order-financials';
import {
  formatReportMoney,
  getCurrencyDecimals,
  getExcelCurrencyFormat,
  getPeriodLabelText,
  getReportsDataForPeriod,
  normalizeCurrencyCode,
  type ReportDateRange,
  type ReportsData,
} from '@/lib/reports/data';
import {
  computeBranchesAnalytics,
  computeCustomersAnalytics,
  computeMenuAnalytics,
  computeOperationsAnalytics,
  computePricingAnalytics,
  computePromotionsAnalytics,
  computeSalesAnalytics,
  formatOrderNumber,
  getOrderServiceLabel,
  getOrderStage,
  getOrderStageLabel,
} from '@/lib/reports/analytics';
import {
  downloadCsv,
  printStructuredReportAsPdf,
  type ExportFormat,
  type PdfKpiCard,
  type PdfTableSection,
} from '@/lib/reports/export';

type ReportType =
  | 'sales'
  | 'orders'
  | 'menu'
  | 'promotions'
  | 'pricing'
  | 'customers'
  | 'operations'
  | 'branches';

type Period = '7d' | '30d' | '90d' | '12m' | 'custom';

type ColumnFormat = 'text' | 'currency' | 'integer' | 'decimal' | 'percent';

type ExportSheetSpec = {
  name: string;
  title: string;
  subtitle: string;
  headers: string[];
  columnFormats: ColumnFormat[];
  rows: (string | number)[][];
};

type ExportKpiSpec = {
  label: string;
  displayValue: string;
  rawValue: number | string;
  excelFormat?: string;
  detail?: string;
};

type ExportDataset = {
  reportKey: ReportType;
  reportTitle: string;
  restaurantName: string;
  periodLabel: string;
  currency: string;
  generatedAt: string;
  kpis: ExportKpiSpec[];
  sheets: ExportSheetSpec[];
  csvSheetIndex: number;
  notes: string[];
};

type ExportHistoryRow = {
  id: string;
  reportKey: ReportType;
  name: string;
  format: ExportFormat;
  period: Period;
  customFrom: string;
  customTo: string;
  periodLabel: string;
  date: string;
  status: string;
};

const reportTypes: {
  key: ReportType;
  label: string;
  description: string;
  icon: typeof BarChart3;
}[] = [
  {
    key: 'sales',
    label: 'Sales & Revenue',
    description: 'Delivered revenue, channels, and period trends',
    icon: BarChart3,
  },
  {
    key: 'orders',
    label: 'Orders',
    description: 'Stages, hourly volume, and order line items',
    icon: ShoppingBag,
  },
  {
    key: 'menu',
    label: 'Menu Performance',
    description: 'Dish rankings, categories, and item revenue',
    icon: Package,
  },
  {
    key: 'promotions',
    label: 'Promotions',
    description: 'Active offers, discount impact, and usage',
    icon: ReceiptText,
  },
  {
    key: 'pricing',
    label: 'Pricing',
    description: 'Price history, category pricing, and bulk updates',
    icon: FileText,
  },
  {
    key: 'customers',
    label: 'Customers',
    description: 'Customer retention, segments, and spend',
    icon: Users,
  },
  {
    key: 'operations',
    label: 'Operations',
    description: 'Completion rates, peak hours, and workload',
    icon: RefreshCw,
  },
  {
    key: 'branches',
    label: 'Branch Management',
    description: 'Branch revenue comparison and order activity',
    icon: GitBranch,
  },
];

function isValidReportType(value: string | null): value is ReportType {
  return Boolean(value && reportTypes.some((item) => item.key === value));
}

function getReportLabel(report: ReportType) {
  return reportTypes.find((item) => item.key === report)?.label || report;
}

function formatDateTime(value: unknown) {
  if (!value) return '—';
  const date = new Date(String(value));
  if (Number.isNaN(date.getTime())) return String(value);
  return date.toLocaleString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function formatDisplayCell(
  value: string | number,
  format: ColumnFormat,
  currency: string,
): string {
  if (format === 'text') {
    return String(value ?? '');
  }

  const num = Number(value);
  if (!Number.isFinite(num)) {
    return String(value ?? '');
  }

  switch (format) {
    case 'currency':
      return formatReportMoney(num, currency);
    case 'integer':
      return new Intl.NumberFormat('en-US', {
        maximumFractionDigits: 0,
      }).format(Math.round(num));
    case 'decimal':
      return new Intl.NumberFormat('en-US', {
        minimumFractionDigits: 1,
        maximumFractionDigits: 1,
      }).format(num);
    case 'percent':
      return `${(num * 100).toFixed(1)}%`;
  }
}

function formatCsvCell(
  value: string | number,
  format: ColumnFormat,
  currency: string,
): string | number {
  if (format === 'text') return String(value ?? '');
  const num = Number(value);
  if (!Number.isFinite(num)) return String(value ?? '');

  switch (format) {
    case 'currency': {
      const decimals = getCurrencyDecimals(currency);
      return Number(num.toFixed(decimals));
    }
    case 'integer':
      return Math.round(num);
    case 'decimal':
      return Number(num.toFixed(1));
    case 'percent':
      return `${(num * 100).toFixed(1)}%`;
  }
}

function buildExportDataset(
  report: ReportType,
  data: ReportsData,
  range: ReportDateRange,
  periodLabel: string,
): ExportDataset {
  const restaurantName = data.restaurant.name || 'Restaurant';
  const currency = normalizeCurrencyCode(data.restaurant.currency);
  const generatedAt = new Date().toLocaleString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
  const moneyFmt = getExcelCurrencyFormat(currency);
  const branchMap = new Map(data.branches.map((b) => [b.id, b.name]));
  const orderMap = new Map(data.orders.map((o) => [o.id, o]));
  const menuItemById = new Map(data.menuItems.map((m) => [m.id, m]));

  const buildOrderRows = (orders: ReportsData['orders']) =>
    orders.map((order) => [
      formatOrderNumber(order.order_number),
      order.customer_name?.trim() || 'Guest',
      getOrderStageLabel(getOrderStage(order.status)),
      order.status || '—',
      order.channel?.trim() || 'Direct',
      getOrderServiceLabel(order),
      order.branch_id ? branchMap.get(order.branch_id) || 'Unknown Branch' : 'Unassigned',
      Math.max(0, Number(order.delivery_fee || 0)),
      Number(order.total || 0),
      getOrderFinancialBucket(order.status).toUpperCase(),
      formatDateTime(order.created_at),
    ]);

  const orderHeaders = [
    'Order #',
    'Customer',
    'Stage',
    'Raw Status',
    'Channel',
    'Service / Table',
    'Branch',
    'Delivery Fee',
    'Order Total',
    'Revenue Bucket',
    'Created At',
  ];
  const orderFormats: ColumnFormat[] = [
    'text',
    'text',
    'text',
    'text',
    'text',
    'text',
    'text',
    'currency',
    'currency',
    'text',
    'text',
  ];

  const buildOrderItemRows = (items: ReportsData['orderItems']) =>
    items.map((item) => {
      const parentOrder = orderMap.get(item.order_id);
      const qty = Number(item.quantity || 0);
      const unitPrice = Number(item.unit_price || 0);
      return [
        formatOrderNumber(parentOrder?.order_number),
        parentOrder ? getOrderStageLabel(getOrderStage(parentOrder.status)) : '—',
        item.item_name || 'Item',
        item.menu_item_id
          ? menuItemById.get(item.menu_item_id)?.name || item.menu_item_id
          : 'Unlinked',
        qty,
        unitPrice,
        qty * unitPrice,
      ];
    });

  if (report === 'sales') {
    const sales = computeSalesAnalytics(data, range);
    return {
      reportKey: 'sales',
      reportTitle: 'Sales & Revenue Report',
      restaurantName,
      periodLabel,
      currency,
      generatedAt,
      kpis: [
        {
          label: 'Delivered Revenue',
          displayValue: formatReportMoney(sales.deliveredRevenue, currency),
          rawValue: sales.deliveredRevenue,
          excelFormat: moneyFmt,
          detail: `${sales.deliveredCount} delivered / completed orders`,
        },
        {
          label: 'Average Delivered Order',
          displayValue: formatReportMoney(sales.averageOrder, currency),
          rawValue: sales.averageOrder,
          excelFormat: moneyFmt,
          detail: `${(sales.completionRate * 100).toFixed(1)}% completion rate`,
        },
        {
          label: 'Food Subtotal vs Delivery Fees',
          displayValue: formatReportMoney(sales.foodSubtotal, currency),
          rawValue: sales.foodSubtotal,
          excelFormat: moneyFmt,
          detail: `Delivery fees collected: ${formatReportMoney(sales.deliveryFees, currency)}`,
        },
        {
          label: 'Pending Pipeline',
          displayValue: formatReportMoney(sales.pendingRevenue, currency),
          rawValue: sales.pendingRevenue,
          excelFormat: moneyFmt,
          detail: `${sales.pendingCount} pending · ${sales.cancelledCount} cancelled (${formatReportMoney(sales.cancelledAmount, currency)})`,
        },
      ],
      sheets: [
        {
          name: 'Period Trend',
          title: 'Revenue & Order Trend by Period',
          subtitle: 'Delivered revenue excludes pending and cancelled orders.',
          headers: [
            'Period',
            'Delivered Orders',
            'Pending Orders',
            'Cancelled Orders',
            'Delivered Revenue',
            'Food Subtotal',
            'Delivery Fees',
            'Avg Delivered Order',
            'Revenue Share',
          ],
          columnFormats: [
            'text',
            'integer',
            'integer',
            'integer',
            'currency',
            'currency',
            'currency',
            'currency',
            'percent',
          ],
          rows: sales.series.map((row) => [
            row.label,
            row.orders,
            row.pendingOrders,
            row.cancelledOrders,
            row.revenue,
            row.foodSubtotal,
            row.deliveryFees,
            row.averageOrder,
            row.share,
          ]),
        },
        {
          name: 'Sales by Channel',
          title: 'Revenue Breakdown by Order Channel',
          subtitle: 'Channel performance using recognized delivered revenue.',
          headers: [
            'Channel',
            'Delivered Orders',
            'Pending Orders',
            'Cancelled Orders',
            'Delivered Revenue',
            'Food Subtotal',
            'Delivery Fees',
            'Avg Delivered Order',
            'Revenue Share',
          ],
          columnFormats: [
            'text',
            'integer',
            'integer',
            'integer',
            'currency',
            'currency',
            'currency',
            'currency',
            'percent',
          ],
          rows: sales.channels.map((ch) => [
            ch.channel,
            ch.deliveredOrders,
            ch.pendingOrders,
            ch.cancelledOrders,
            ch.revenue,
            ch.foodSubtotal,
            ch.deliveryFees,
            ch.averageOrder,
            ch.share,
          ]),
        },
        {
          name: 'Orders',
          title: 'Orders Ledger',
          subtitle: `All ${data.orders.length} orders within ${periodLabel} with financial bucket classification.`,
          headers: orderHeaders,
          columnFormats: orderFormats,
          rows: buildOrderRows(data.orders),
        },
        {
          name: 'Order Items',
          title: 'Order Line Items',
          subtitle: 'Unit prices reflect already-discounted checkout prices.',
          headers: [
            'Order #',
            'Order Stage',
            'Item Sold',
            'Catalog Match',
            'Quantity',
            'Unit Price (Net)',
            'Line Total',
          ],
          columnFormats: ['text', 'text', 'text', 'text', 'integer', 'currency', 'currency'],
          rows: buildOrderItemRows(data.orderItems),
        },
      ],
      csvSheetIndex: 2,
      notes: [
        'Recognized Revenue includes only completed, delivered, or paid orders.',
        'Pending (new, preparing, ready) and excluded (cancelled, rejected, declined, voided) orders are tracked separately.',
        `All monetary values are formatted for ${currency}.`,
      ],
    };
  }

  if (report === 'orders') {
    const ordersAnalytics = computeOperationsAnalytics(data, range);
    const orderStats = computeOrdersAnalyticsSummary(data);
    return {
      reportKey: 'orders',
      reportTitle: 'Orders Report',
      restaurantName,
      periodLabel,
      currency,
      generatedAt,
      kpis: [
        {
          label: 'Total Orders',
          displayValue: String(orderStats.totalOrders),
          rawValue: orderStats.totalOrders,
          excelFormat: '#,##0',
          detail: `${ordersAnalytics.ordersPerDay.toFixed(1)} orders / day`,
        },
        {
          label: 'Delivered Orders',
          displayValue: String(orderStats.stageCounts.delivered),
          rawValue: orderStats.stageCounts.delivered,
          excelFormat: '#,##0',
          detail: `${(orderStats.completionRate * 100).toFixed(1)}% completion rate`,
        },
        {
          label: 'In-Progress Orders',
          displayValue: String(orderStats.pendingCount),
          rawValue: orderStats.pendingCount,
          excelFormat: '#,##0',
          detail: `Pending pipeline: ${formatReportMoney(orderStats.pendingRevenue, currency)}`,
        },
        {
          label: 'Average Delivered Order',
          displayValue: formatReportMoney(orderStats.averageDeliveredOrder, currency),
          rawValue: orderStats.averageDeliveredOrder,
          excelFormat: moneyFmt,
          detail: `${orderStats.stageCounts.cancelled} cancelled (${(orderStats.cancellationRate * 100).toFixed(1)}%)`,
        },
      ],
      sheets: [
        {
          name: 'Stage Breakdown',
          title: 'Orders by Fulfillment Stage',
          subtitle: 'Stage counts and gross order values across the selected period.',
          headers: ['Stage', 'Orders', 'Order Share', 'Total Order Value'],
          columnFormats: ['text', 'integer', 'percent', 'currency'],
          rows: orderStats.stages.map((s) => [s.stage, s.orders, s.share, s.totalValue]),
        },
        {
          name: 'Hourly Volume',
          title: 'Order Volume by Hour of Day',
          subtitle: 'Active hours with recorded orders.',
          headers: ['Hour', 'Total Orders', 'Delivered Orders', 'Delivered Revenue'],
          columnFormats: ['text', 'integer', 'integer', 'currency'],
          rows: orderStats.hourly.map((h) => [
            h.label,
            h.orders,
            h.deliveredOrders,
            h.deliveredRevenue,
          ]),
        },
        {
          name: 'Orders',
          title: 'Complete Orders Detail',
          subtitle: 'Every order captured in the selected date range.',
          headers: orderHeaders,
          columnFormats: orderFormats,
          rows: buildOrderRows(data.orders),
        },
        {
          name: 'Order Items',
          title: 'Order Line Items',
          subtitle: 'Item-level breakdown with net checkout unit prices.',
          headers: [
            'Order #',
            'Order Stage',
            'Item Sold',
            'Catalog Match',
            'Quantity',
            'Unit Price (Net)',
            'Line Total',
          ],
          columnFormats: ['text', 'text', 'text', 'text', 'integer', 'currency', 'currency'],
          rows: buildOrderItemRows(data.orderItems),
        },
      ],
      csvSheetIndex: 2,
      notes: [
        'Stages map raw order statuses into New, Preparing, Ready, Delivered, and Cancelled.',
        'Average Order Value is computed strictly over delivered/completed orders.',
      ],
    };
  }

  if (report === 'menu') {
    const menu = computeMenuAnalytics(data);
    const trackedOrderIds = new Set(
      data.orders
        .filter((o) => getOrderFinancialBucket(o.status) !== 'excluded')
        .map((o) => o.id),
    );
    const trackedItems = data.orderItems.filter((item) => trackedOrderIds.has(item.order_id));

    return {
      reportKey: 'menu',
      reportTitle: 'Menu Performance Report',
      restaurantName,
      periodLabel,
      currency,
      generatedAt,
      kpis: [
        {
          label: 'Tracked Menu Revenue',
          displayValue: formatReportMoney(menu.totalMenuRevenue, currency),
          rawValue: menu.totalMenuRevenue,
          excelFormat: moneyFmt,
          detail: `${menu.trackedOrdersCount} non-cancelled orders`,
        },
        {
          label: 'Units Sold',
          displayValue: String(menu.totalUnitsSold),
          rawValue: menu.totalUnitsSold,
          excelFormat: '#,##0',
          detail: `${menu.activeItemsCount} of ${menu.totalCatalogItems} catalog items active`,
        },
        {
          label: 'Top Performing Dish',
          displayValue: menu.bestSeller,
          rawValue: menu.bestSeller,
          detail: `Top category: ${menu.topCategory}`,
        },
        {
          label: 'Catalog Coverage',
          displayValue: `${menu.items.filter((i) => i.sold > 0).length} sold`,
          rawValue: menu.items.filter((i) => i.sold > 0).length,
          excelFormat: '#,##0',
          detail: `Out of ${menu.totalCatalogItems} menu items`,
        },
      ],
      sheets: [
        {
          name: 'Menu Item Performance',
          title: 'Menu Item Sales & Revenue Ranking',
          subtitle: 'Size variants and extras are attributed back to their base menu items; cancelled orders are excluded.',
          headers: [
            'Rank',
            'Menu Item',
            'Category',
            'Current Price',
            'Active Promotion',
            'Available',
            'Units Sold',
            'Delivered Units',
            'Tracked Revenue',
            'Delivered Revenue',
            'Revenue Share',
          ],
          columnFormats: [
            'text',
            'text',
            'text',
            'currency',
            'text',
            'text',
            'integer',
            'integer',
            'currency',
            'currency',
            'percent',
          ],
          rows: menu.items.map((item) => [
            item.rank ? `#${item.rank}` : '—',
            item.name,
            item.category,
            item.currentPrice,
            item.promotion === 'None' || item.promotion.endsWith('% off')
              ? item.promotion
              : `${formatReportMoney(Number(item.promotion.replace(/\s*off$/, '')), currency)} off`,
            item.available,
            item.sold,
            item.deliveredSold,
            item.revenue,
            item.deliveredRevenue,
            item.share,
          ]),
        },
        {
          name: 'Category Performance',
          title: 'Category Sales Breakdown',
          subtitle: 'Aggregated unit volume and revenue by menu category.',
          headers: [
            'Category',
            'Menu Items',
            'Units Sold',
            'Tracked Revenue',
            'Revenue Share',
          ],
          columnFormats: ['text', 'integer', 'integer', 'currency', 'percent'],
          rows: menu.categories.map((cat) => [
            cat.category,
            cat.itemCount,
            cat.sold,
            cat.revenue,
            cat.share,
          ]),
        },
        {
          name: 'Tracked Order Items',
          title: 'Tracked Menu Line Items',
          subtitle: 'All non-cancelled order line items included in menu calculations.',
          headers: [
            'Order #',
            'Order Stage',
            'Item Sold',
            'Catalog Match',
            'Quantity',
            'Unit Price (Net)',
            'Line Total',
          ],
          columnFormats: ['text', 'text', 'text', 'text', 'integer', 'currency', 'currency'],
          rows: buildOrderItemRows(trackedItems),
        },
      ],
      csvSheetIndex: 0,
      notes: [
        'Menu Performance excludes cancelled, rejected, declined, and voided orders.',
        'Sized order items (e.g., "Burger (Large)") are resolved back to their menu item when historical IDs are missing.',
        'Delivered Revenue reflects the subset of tracked menu sales whose parent order reached a delivered/completed stage.',
      ],
    };
  }

  if (report === 'promotions') {
    const promo = computePromotionsAnalytics(data);
    const totalPromotedTrendOrders = promo.trend.reduce((s, t) => s + t.orders, 0);
    return {
      reportKey: 'promotions',
      reportTitle: 'Promotions Impact Report',
      restaurantName,
      periodLabel,
      currency,
      generatedAt,
      kpis: [
        {
          label: 'Promoted Revenue',
          displayValue: formatReportMoney(promo.promotedRevenue, currency),
          rawValue: promo.promotedRevenue,
          excelFormat: moneyFmt,
          detail: 'Net checkout revenue on promoted items',
        },
        {
          label: 'Total Discount Given',
          displayValue: formatReportMoney(promo.discountGiven, currency),
          rawValue: promo.discountGiven,
          excelFormat: moneyFmt,
          detail: `Avg discount/order: ${formatReportMoney(promo.averageDiscount, currency)}`,
        },
        {
          label: 'Promoted Orders',
          displayValue: String(promo.promotionOrders),
          rawValue: promo.promotionOrders,
          excelFormat: '#,##0',
          detail: `${(promo.promotionUsageRate * 100).toFixed(1)}% of ${promo.trackedOrders} tracked orders`,
        },
        {
          label: 'Active Promotions',
          displayValue: String(promo.activePromotions),
          rawValue: promo.activePromotions,
          excelFormat: '#,##0',
          detail: `Top performer: ${promo.bestPromotion?.name || '—'}`,
        },
      ],
      sheets: [
        {
          name: 'Promotion Performance',
          title: 'Promotions & Discount Impact',
          subtitle: 'Net promoted revenue and implied discount value across non-cancelled orders.',
          headers: [
            'Promotion',
            'Scope',
            'Target',
            'Offer',
            'Status',
            'Start Date',
            'End Date',
            'Line Uses',
            'Units Sold',
            'Discount Given',
            'Promoted Revenue',
          ],
          columnFormats: [
            'text',
            'text',
            'text',
            'text',
            'text',
            'text',
            'text',
            'integer',
            'integer',
            'currency',
            'currency',
          ],
          rows: promo.promotions.map((row) => [
            row.name,
            row.scope,
            row.target,
            row.discountTypeRaw === 'percentage'
              ? `${row.discountValueRaw}% off`
              : `${formatReportMoney(row.discountValueRaw, currency)} off`,
            row.status,
            row.startAt ? formatDateTime(row.startAt) : 'Immediate',
            row.endAt ? formatDateTime(row.endAt) : 'No end date',
            row.usage,
            row.unitsSold,
            row.discount,
            row.revenue,
          ]),
        },
        {
          name: 'Weekday Trend',
          title: 'Promoted Orders by Weekday',
          subtitle: 'Distribution of orders using at least one valid promotion.',
          headers: ['Weekday', 'Promoted Orders', 'Share of Promoted Orders'],
          columnFormats: ['text', 'integer', 'percent'],
          rows: promo.trend.map((t) => [
            t.label,
            t.orders,
            totalPromotedTrendOrders > 0 ? t.orders / totalPromotedTrendOrders : 0,
          ]),
        },
      ],
      csvSheetIndex: 0,
      notes: [
        'Line unit prices stored on order_items are already net of discounts at checkout; revenue is never double-discounted.',
        'Cancelled, rejected, declined, and voided orders are excluded from promotion usage and discount totals.',
      ],
    };
  }

  if (report === 'pricing') {
    const pricing = computePricingAnalytics(data, range);
    return {
      reportKey: 'pricing',
      reportTitle: 'Pricing Audit Report',
      restaurantName,
      periodLabel,
      currency,
      generatedAt,
      kpis: [
        {
          label: 'Total Price Changes',
          displayValue: String(pricing.totalChanges),
          rawValue: pricing.totalChanges,
          excelFormat: '#,##0',
          detail: `${pricing.repricedItems} unique items repriced`,
        },
        {
          label: 'Increases vs Decreases',
          displayValue: `${pricing.increasesCount} up / ${pricing.decreasesCount} down`,
          rawValue: pricing.increasesCount,
          excelFormat: '#,##0',
          detail: `Avg adjustment: ${pricing.avgAdjustmentPct >= 0 ? '+' : ''}${pricing.avgAdjustmentPct.toFixed(1)}%`,
        },
        {
          label: 'Average Current Menu Price',
          displayValue: formatReportMoney(pricing.avgCurrentPrice, currency),
          rawValue: pricing.avgCurrentPrice,
          excelFormat: moneyFmt,
          detail: `Across ${data.menuItems.length} menu items`,
        },
        {
          label: 'Bulk Price Adjustments',
          displayValue: String(pricing.bulkAdjustmentsCount),
          rawValue: pricing.bulkAdjustmentsCount,
          excelFormat: '#,##0',
          detail: `Recorded in ${periodLabel}`,
        },
      ],
      sheets: [
        {
          name: 'Pricing Change History',
          title: 'Item-Level Price & Discount Audit Trail',
          subtitle: `Filtered strictly to changes recorded in ${periodLabel}.`,
          headers: [
            'Menu Item',
            'Category',
            'Change Type',
            'Direction',
            'Old Price',
            'New Price',
            'Price Difference',
            'Change %',
            'Summary',
            'Recorded At',
          ],
          columnFormats: [
            'text',
            'text',
            'text',
            'text',
            'currency',
            'currency',
            'currency',
            'percent',
            'text',
            'text',
          ],
          rows: pricing.changes.map((c) => [
            c.itemName,
            c.categoryName,
            c.changeType,
            c.direction,
            c.oldPrice ?? 0,
            c.newPrice ?? 0,
            c.priceDiff ?? 0,
            c.percentage !== null ? c.percentage / 100 : 0,
            c.summary,
            formatDateTime(c.createdAt),
          ]),
        },
        {
          name: 'Category Pricing',
          title: 'Category Price Architecture & Activity',
          subtitle: 'Current average prices and change frequency by menu category.',
          headers: [
            'Category',
            'Menu Items',
            'Average Current Price',
            'Total Changes',
            'Increases',
            'Decreases',
          ],
          columnFormats: ['text', 'integer', 'currency', 'integer', 'integer', 'integer'],
          rows: pricing.categoryPricing.map((cp) => [
            cp.category,
            cp.itemCount,
            cp.averagePrice,
            cp.changes,
            cp.increases,
            cp.decreases,
          ]),
        },
        {
          name: 'Bulk Adjustments',
          title: 'Restaurant-Wide Pricing Adjustments',
          subtitle: 'Bulk percentage or fixed catalog updates applied during the selected period.',
          headers: ['Action', 'Mode', 'Adjustment Value', 'Currency', 'Description', 'Applied At'],
          columnFormats: ['text', 'text', 'decimal', 'text', 'text', 'text'],
          rows: pricing.bulkAdjustments.map((b) => [
            b.action || 'Adjustment',
            b.adjustment_mode || '—',
            Number(b.adjustment_value || 0),
            b.currency || currency,
            b.description || '—',
            formatDateTime(b.created_at),
          ]),
        },
      ],
      csvSheetIndex: 0,
      notes: [
        'Pricing history records are filtered to the selected date range so period comparisons stay accurate.',
        'Category pricing resolves historical records by menu_item_id with safe unique-name fallback.',
      ],
    };
  }

  if (report === 'customers') {
    const cust = computeCustomersAnalytics(data);
    return {
      reportKey: 'customers',
      reportTitle: 'Customers & Retention Report',
      restaurantName,
      periodLabel,
      currency,
      generatedAt,
      kpis: [
        {
          label: 'Identified Customers',
          displayValue: String(cust.totalCustomers),
          rawValue: cust.totalCustomers,
          excelFormat: '#,##0',
          detail: `${cust.guestOrdersCount} anonymous/guest orders excluded from profiles`,
        },
        {
          label: 'Repeat Customer Rate',
          displayValue: `${(cust.repeatRate * 100).toFixed(1)}%`,
          rawValue: cust.repeatRate,
          excelFormat: '0.0%',
          detail: `${cust.returningCustomers} returning (2+) · ${cust.frequentCustomers} frequent (3+)`,
        },
        {
          label: 'Identified Customer Spend',
          displayValue: formatReportMoney(cust.identifiableSpend, currency),
          rawValue: cust.identifiableSpend,
          excelFormat: moneyFmt,
          detail: `Avg spend/customer: ${formatReportMoney(cust.avgSpendPerCustomer, currency)}`,
        },
        {
          label: 'Avg Orders / Customer',
          displayValue: cust.avgOrdersPerCustomer.toFixed(1),
          rawValue: cust.avgOrdersPerCustomer,
          excelFormat: '#,##0.0',
          detail: `Across ${cust.trackedOrdersCount} non-cancelled orders`,
        },
      ],
      sheets: [
        {
          name: 'Customer Segments',
          title: 'Retention & Value Segments',
          subtitle: 'Segmentation across identified non-cancelled customers.',
          headers: ['Segment', 'Customers', 'Share of Customers', 'Definition'],
          columnFormats: ['text', 'integer', 'percent', 'text'],
          rows: cust.segments.map((seg) => [
            seg.segment,
            seg.customers,
            seg.share,
            seg.description,
          ]),
        },
        {
          name: 'Customers Directory',
          title: 'Identified Customer Activity',
          subtitle: 'Deduplicated by normalized phone number or customer name; cancelled orders excluded.',
          headers: [
            'Customer',
            'Phone',
            'Address',
            'Segment',
            'Tracked Orders',
            'Delivered Orders',
            'Total Spend',
            'Average Order',
            'First Order',
            'Last Order',
          ],
          columnFormats: [
            'text',
            'text',
            'text',
            'text',
            'integer',
            'integer',
            'currency',
            'currency',
            'text',
            'text',
          ],
          rows: cust.customers.map((c) => [
            c.name,
            c.phone || '—',
            c.address || '—',
            c.segment,
            c.orders,
            c.deliveredOrders,
            c.spend,
            c.averageOrder,
            formatDateTime(c.first),
            formatDateTime(c.last),
          ]),
        },
      ],
      csvSheetIndex: 1,
      notes: [
        'Cancelled, rejected, declined, and voided orders are excluded from customer spend and frequency counts.',
        'Anonymous labels (Guest, Walk-in, Unknown) are counted separately so repeat-rate metrics remain accurate.',
      ],
    };
  }

  if (report === 'operations') {
    const ops = computeOperationsAnalytics(data, range);
    return {
      reportKey: 'operations',
      reportTitle: 'Operations & Fulfillment Report',
      restaurantName,
      periodLabel,
      currency,
      generatedAt,
      kpis: [
        {
          label: 'Total Orders Handled',
          displayValue: String(ops.totalOrders),
          rawValue: ops.totalOrders,
          excelFormat: '#,##0',
          detail: `${ops.ordersPerDay.toFixed(1)} orders / day`,
        },
        {
          label: 'Completion Rate',
          displayValue: `${(ops.completionRate * 100).toFixed(1)}%`,
          rawValue: ops.completionRate,
          excelFormat: '0.0%',
          detail: `${ops.completedOrders} completed · ${ops.pendingOrders} pending`,
        },
        {
          label: 'Cancellation Rate',
          displayValue: `${(ops.cancellationRate * 100).toFixed(1)}%`,
          rawValue: ops.cancellationRate,
          excelFormat: '0.0%',
          detail: `${ops.cancelledOrders} cancelled or declined orders`,
        },
        {
          label: 'Peak Hour Workload',
          displayValue: ops.peakHour ? ops.peakHour.label : 'No activity',
          rawValue: ops.peakHour?.orders ?? 0,
          excelFormat: '#,##0',
          detail: ops.peakHour
            ? `${ops.peakHour.orders} orders at peak hour`
            : 'No orders in range',
        },
      ],
      sheets: [
        {
          name: 'Status Breakdown',
          title: 'Order Pipeline Stage Distribution',
          subtitle: 'Orders grouped by operational fulfillment stage.',
          headers: ['Stage', 'Orders', 'Share of Orders', 'Total Value'],
          columnFormats: ['text', 'integer', 'percent', 'currency'],
          rows: ops.statusBreakdown.map((s) => [s.status, s.orders, s.share, s.value]),
        },
        {
          name: 'Hourly Workload',
          title: 'Kitchen & Service Workload by Hour',
          subtitle: 'Active hours ordered chronologically.',
          headers: ['Hour', 'Total Orders', 'Completed', 'Cancelled', 'Share of Volume'],
          columnFormats: ['text', 'integer', 'integer', 'integer', 'percent'],
          rows: ops.hourlyWorkload.map((h) => [
            h.label,
            h.orders,
            h.completed,
            h.cancelled,
            h.share,
          ]),
        },
        {
          name: 'Weekday Operations',
          title: 'Day-of-Week Fulfillment Health',
          subtitle: 'Completion benchmarks by weekday (>=95% marked Healthy).',
          headers: [
            'Weekday',
            'Total Orders',
            'Completed',
            'Pending',
            'Cancelled',
            'Completion Rate',
            'Operational Health',
          ],
          columnFormats: ['text', 'integer', 'integer', 'integer', 'integer', 'percent', 'text'],
          rows: ops.weekdayRows.map((w) => [
            w.day,
            w.orders,
            w.completed,
            w.pending,
            w.cancelled,
            w.completionRate,
            w.health,
          ]),
        },
        {
          name: 'Orders',
          title: 'Operational Order Log',
          subtitle: 'Detailed order timestamps, stages, and branches.',
          headers: orderHeaders,
          columnFormats: orderFormats,
          rows: buildOrderRows(data.orders),
        },
      ],
      csvSheetIndex: 2,
      notes: [
        'Orders per day uses the exact span duration of the selected reporting period.',
        'Operational health flags days below a 95% completion benchmark as Monitor.',
      ],
    };
  }

  // branches
  const branches = computeBranchesAnalytics(data);
  return {
    reportKey: 'branches',
    reportTitle: 'Branch Performance Report',
    restaurantName,
    periodLabel,
    currency,
    generatedAt,
    kpis: [
      {
        label: 'Total Delivered Revenue',
        displayValue: formatReportMoney(branches.totalDeliveredRevenue, currency),
        rawValue: branches.totalDeliveredRevenue,
        excelFormat: moneyFmt,
        detail: `${branches.deliveredOrders} delivered orders across branches`,
      },
      {
        label: 'Total Orders',
        displayValue: String(branches.totalOrders),
        rawValue: branches.totalOrders,
        excelFormat: '#,##0',
        detail: `${branches.pendingOrders} pending · ${branches.cancelledOrders} cancelled`,
      },
      {
        label: 'Pending Branch Pipeline',
        displayValue: formatReportMoney(branches.totalPendingRevenue, currency),
        rawValue: branches.totalPendingRevenue,
        excelFormat: moneyFmt,
        detail: 'Orders currently active in progress',
      },
      {
        label: 'Configured Branches',
        displayValue: `${branches.activeBranches} active / ${branches.configuredBranches}`,
        rawValue: branches.activeBranches,
        excelFormat: '#,##0',
        detail: branches.branches.some((b) => b.id === 'unassigned')
          ? 'Includes Unassigned orders row'
          : 'All orders assigned to branches',
      },
    ],
    sheets: [
      {
        name: 'Branch Performance',
        title: 'Branch Comparison & Revenue Share',
        subtitle: 'Includes active, inactive, and any unassigned orders in the selected period.',
        headers: [
          'Branch',
          'Code',
          'Main Branch',
          'Status',
          'Total Orders',
          'Delivered',
          'Pending',
          'Cancelled',
          'Delivered Revenue',
          'Pending Revenue',
          'Avg Delivered Order',
          'Revenue Share',
        ],
        columnFormats: [
          'text',
          'text',
          'text',
          'text',
          'integer',
          'integer',
          'integer',
          'integer',
          'currency',
          'currency',
          'currency',
          'percent',
        ],
        rows: branches.branches.map((b) => [
          b.name,
          b.code,
          b.isMain ? 'Yes' : 'No',
          b.status,
          b.totalOrders,
          b.delivered,
          b.pending,
          b.cancelled,
          b.deliveredRevenue,
          b.pendingRevenue,
          b.averageDeliveredOrder,
          b.revenueShare,
        ]),
      },
      {
        name: 'Branch Orders',
        title: 'Orders by Branch',
        subtitle: 'Transaction detail with branch assignment and revenue bucket.',
        headers: orderHeaders,
        columnFormats: orderFormats,
        rows: buildOrderRows(data.orders),
      },
    ],
    csvSheetIndex: 0,
    notes: [
      'Delivered Revenue includes only completed, delivered, or paid orders per branch.',
      'Orders without a branch_id are grouped under Unassigned so branch totals reconcile 100% with restaurant totals.',
    ],
  };
}

function computeOrdersAnalyticsSummary(data: ReportsData) {
  const orders = data.orders;
  const stageCounts = {
    new: 0,
    preparing: 0,
    ready: 0,
    delivered: 0,
    cancelled: 0,
    other: 0,
  };
  const stageValues = {
    new: 0,
    preparing: 0,
    ready: 0,
    delivered: 0,
    cancelled: 0,
    other: 0,
  };

  let deliveredRevenue = 0;
  let pendingRevenue = 0;

  for (const order of orders) {
    const stage = getOrderStage(order.status);
    const total = Number(order.total || 0);
    stageCounts[stage] += 1;
    stageValues[stage] += total;

    const bucket = getOrderFinancialBucket(order.status);
    if (bucket === 'delivered') deliveredRevenue += total;
    else if (bucket === 'pending') pendingRevenue += total;
  }

  const totalOrders = orders.length;
  const pendingCount = stageCounts.new + stageCounts.preparing + stageCounts.ready;
  const completionRate = totalOrders > 0 ? stageCounts.delivered / totalOrders : 0;
  const cancellationRate = totalOrders > 0 ? stageCounts.cancelled / totalOrders : 0;
  const averageDeliveredOrder =
    stageCounts.delivered > 0 ? deliveredRevenue / stageCounts.delivered : 0;

  const stages = (['new', 'preparing', 'ready', 'delivered', 'cancelled', 'other'] as const)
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

/* -------------------------------------------------------------------------- */
/*                             EXCEL STYLING                                  */
/* -------------------------------------------------------------------------- */

const EXCEL_COLORS = {
  navy: '172033',
  headerBlue: '1F3356',
  accent: '3B5BDB',
  purple: '5F3DC4',
  white: 'FFFFFF',
  black: '0F172A',
  muted: '475569',
  border: 'CBD5E1',
  soft: 'EEF2FF',
  light: 'F8FAFC',
};

const thinBorder = {
  top: { style: 'thin', color: { rgb: EXCEL_COLORS.border } },
  bottom: { style: 'thin', color: { rgb: EXCEL_COLORS.border } },
  left: { style: 'thin', color: { rgb: EXCEL_COLORS.border } },
  right: { style: 'thin', color: { rgb: EXCEL_COLORS.border } },
};

function sanitizeSheetName(raw: string, usedNames: Set<string>): string {
  const cleaned = raw.replace(/[[\]:*?/\\]/g, ' ').trim() || 'Sheet';
  let candidate = cleaned.slice(0, 31);
  let suffix = 2;
  while (usedNames.has(candidate.toLowerCase())) {
    const tag = ` ${suffix}`;
    candidate = `${cleaned.slice(0, Math.max(1, 31 - tag.length))}${tag}`;
    suffix += 1;
  }
  usedNames.add(candidate.toLowerCase());
  return candidate;
}

function getColumnExcelNumFmt(format: ColumnFormat, currency: string): string | undefined {
  switch (format) {
    case 'currency':
      return getExcelCurrencyFormat(currency);
    case 'integer':
      return '#,##0';
    case 'decimal':
      return '#,##0.0';
    case 'percent':
      return '0.0%';
    default:
      return undefined;
  }
}

function setCellStyle(
  sheet: XLSX.WorkSheet,
  address: string,
  style: Record<string, unknown>,
) {
  if (!sheet[address]) {
    sheet[address] = { t: 's', v: '' };
  }
  sheet[address].s = style;
}

function styleBanner(
  sheet: XLSX.WorkSheet,
  title: string,
  subtitle: string,
  lastColumn: number,
) {
  const safeLastCol = Math.max(1, lastColumn);

  sheet['A1'] = {
    t: 's',
    v: title,
    s: {
      font: { bold: true, color: { rgb: EXCEL_COLORS.white }, sz: 16 },
      fill: { fgColor: { rgb: EXCEL_COLORS.navy } },
      alignment: { vertical: 'center', horizontal: 'left' },
    },
  };

  sheet['A2'] = {
    t: 's',
    v: subtitle,
    s: {
      font: { bold: true, color: { rgb: EXCEL_COLORS.white }, sz: 10 },
      fill: { fgColor: { rgb: EXCEL_COLORS.accent } },
      alignment: { vertical: 'center', horizontal: 'left' },
    },
  };

  for (let c = 1; c <= safeLastCol; c += 1) {
    setCellStyle(sheet, XLSX.utils.encode_cell({ r: 0, c }), {
      fill: { fgColor: { rgb: EXCEL_COLORS.navy } },
    });
    setCellStyle(sheet, XLSX.utils.encode_cell({ r: 1, c }), {
      fill: { fgColor: { rgb: EXCEL_COLORS.accent } },
    });
  }

  sheet['!merges'] = [
    ...(sheet['!merges'] || []),
    { s: { r: 0, c: 0 }, e: { r: 0, c: safeLastCol } },
    { s: { r: 1, c: 0 }, e: { r: 1, c: safeLastCol } },
  ];
}

function configureSheetPrint(sheet: XLSX.WorkSheet, landscape = true) {
  sheet['!printOptions'] = { gridLines: false, headings: false };
  sheet['!pageSetup'] = {
    orientation: landscape ? 'landscape' : 'portrait',
    fitToWidth: 1,
    fitToHeight: 0,
    paperSize: 9,
  };
  sheet['!margins'] = {
    left: 0.3,
    right: 0.3,
    top: 0.45,
    bottom: 0.45,
    header: 0.2,
    footer: 0.2,
  };
}

function buildExecutiveSummarySheet(
  dataset: ExportDataset,
  sheetNames: string[],
): XLSX.WorkSheet {
  const lastCol = 5;
  const rows: (string | number)[][] = [
    [`PARTNER ANALYTICS — ${dataset.restaurantName.toUpperCase()}`],
    [`${dataset.reportTitle} · ${dataset.periodLabel}`],
    [],
    ['REPORT METADATA'],
    ['Restaurant', dataset.restaurantName, 'Period', dataset.periodLabel, 'Currency', dataset.currency],
    ['Report Type', dataset.reportTitle, 'Generated At', dataset.generatedAt, 'Worksheets', sheetNames.length + 1],
    [],
    ['KEY PERFORMANCE INDICATORS'],
  ];

  // KPI rows (2 KPIs per row pair, each spanning 3 columns)
  for (let i = 0; i < dataset.kpis.length; i += 2) {
    const left = dataset.kpis[i];
    const right = dataset.kpis[i + 1];
    rows.push([
      left.label,
      '',
      '',
      right ? right.label : '',
      '',
      '',
    ]);
    rows.push([
      typeof left.rawValue === 'number' ? left.rawValue : left.displayValue,
      '',
      '',
      right ? (typeof right.rawValue === 'number' ? right.rawValue : right.displayValue) : '',
      '',
      '',
    ]);
    rows.push([
      left.detail || '',
      '',
      '',
      right?.detail || '',
      '',
      '',
    ]);
    rows.push([]);
  }

  const indexTitleRow = rows.length;
  rows.push(['INCLUDED WORKSHEETS']);
  rows.push(['Worksheet', 'Records', 'Description', '', '', '']);

  dataset.sheets.forEach((spec, idx) => {
    rows.push([sheetNames[idx], spec.rows.length, spec.subtitle, '', '', '']);
  });

  rows.push([]);
  const notesTitleRow = rows.length;
  rows.push(['BUSINESS RULES & METHODOLOGY NOTES']);
  for (const note of dataset.notes) {
    rows.push([`• ${note}`]);
  }

  const sheet = XLSX.utils.aoa_to_sheet(rows);
  styleBanner(
    sheet,
    `PARTNER ANALYTICS — ${dataset.restaurantName.toUpperCase()}`,
    `${dataset.reportTitle} · ${dataset.periodLabel}`,
    lastCol,
  );

  const merges = [...(sheet['!merges'] || [])];
  const rowHeights: { hpt: number }[] = Array.from({ length: rows.length }, (_, r) => ({
    hpt: r === 0 ? 32 : r === 1 ? 22 : 20,
  }));

  // Section header helper
  const styleSectionRow = (rowIdx: number, color: string) => {
    for (let c = 0; c <= lastCol; c += 1) {
      setCellStyle(sheet, XLSX.utils.encode_cell({ r: rowIdx, c }), {
        font: { bold: true, color: { rgb: EXCEL_COLORS.white }, sz: 10 },
        fill: { fgColor: { rgb: color } },
        alignment: { vertical: 'center', horizontal: 'left' },
      });
    }
    merges.push({ s: { r: rowIdx, c: 0 }, e: { r: rowIdx, c: lastCol } });
    rowHeights[rowIdx] = { hpt: 22 };
  };

  styleSectionRow(3, EXCEL_COLORS.headerBlue);
  for (let r = 4; r <= 5; r += 1) {
    for (let c = 0; c <= lastCol; c += 1) {
      const isLabel = c % 2 === 0;
      setCellStyle(sheet, XLSX.utils.encode_cell({ r, c }), {
        font: {
          bold: isLabel,
          color: { rgb: isLabel ? EXCEL_COLORS.muted : EXCEL_COLORS.black },
          sz: 10,
        },
        fill: { fgColor: { rgb: isLabel ? EXCEL_COLORS.light : EXCEL_COLORS.white } },
        border: thinBorder,
        alignment: { vertical: 'center', horizontal: 'left' },
      });
    }
  }

  styleSectionRow(7, EXCEL_COLORS.purple);
  const kpiPairRows = Math.ceil(dataset.kpis.length / 2);
  for (let pair = 0; pair < kpiPairRows; pair += 1) {
    const labelRow = 8 + pair * 4;
    const valueRow = labelRow + 1;
    const detailRow = labelRow + 2;
    rowHeights[labelRow] = { hpt: 20 };
    rowHeights[valueRow] = { hpt: 28 };
    rowHeights[detailRow] = { hpt: 18 };

    for (let side = 0; side < 2; side += 1) {
      const kpi = dataset.kpis[pair * 2 + side];
      const startCol = side * 3;
      const endCol = startCol + 2;

      merges.push(
        { s: { r: labelRow, c: startCol }, e: { r: labelRow, c: endCol } },
        { s: { r: valueRow, c: startCol }, e: { r: valueRow, c: endCol } },
        { s: { r: detailRow, c: startCol }, e: { r: detailRow, c: endCol } },
      );

      for (let c = startCol; c <= endCol; c += 1) {
        setCellStyle(sheet, XLSX.utils.encode_cell({ r: labelRow, c }), {
          font: { bold: true, color: { rgb: EXCEL_COLORS.muted }, sz: 9 },
          fill: { fgColor: { rgb: EXCEL_COLORS.light } },
          border: thinBorder,
          alignment: { vertical: 'center', horizontal: 'left' },
        });
        setCellStyle(sheet, XLSX.utils.encode_cell({ r: valueRow, c }), {
          font: { bold: true, color: { rgb: EXCEL_COLORS.navy }, sz: 15 },
          fill: { fgColor: { rgb: EXCEL_COLORS.soft } },
          border: thinBorder,
          alignment: { vertical: 'center', horizontal: 'left' },
        });
        setCellStyle(sheet, XLSX.utils.encode_cell({ r: detailRow, c }), {
          font: { color: { rgb: EXCEL_COLORS.muted }, sz: 9 },
          fill: { fgColor: { rgb: EXCEL_COLORS.white } },
          border: thinBorder,
          alignment: { vertical: 'center', horizontal: 'left' },
        });
      }

      if (kpi && typeof kpi.rawValue === 'number' && kpi.excelFormat) {
        const valAddr = XLSX.utils.encode_cell({ r: valueRow, c: startCol });
        if (sheet[valAddr]) {
          sheet[valAddr].t = 'n';
          sheet[valAddr].v = kpi.rawValue;
          sheet[valAddr].z = kpi.excelFormat;
        }
      }
    }
  }

  styleSectionRow(indexTitleRow, EXCEL_COLORS.headerBlue);
  const indexHeaderRow = indexTitleRow + 1;
  merges.push({ s: { r: indexHeaderRow, c: 2 }, e: { r: indexHeaderRow, c: lastCol } });
  for (let c = 0; c <= lastCol; c += 1) {
    setCellStyle(sheet, XLSX.utils.encode_cell({ r: indexHeaderRow, c }), {
      font: { bold: true, color: { rgb: EXCEL_COLORS.white }, sz: 9.5 },
      fill: { fgColor: { rgb: EXCEL_COLORS.navy } },
      border: thinBorder,
      alignment: { vertical: 'center', horizontal: c === 1 ? 'right' : 'left' },
    });
  }

  dataset.sheets.forEach((_, idx) => {
    const r = indexHeaderRow + 1 + idx;
    merges.push({ s: { r, c: 2 }, e: { r, c: lastCol } });
    for (let c = 0; c <= lastCol; c += 1) {
      setCellStyle(sheet, XLSX.utils.encode_cell({ r, c }), {
        font: {
          bold: c === 0,
          color: { rgb: EXCEL_COLORS.black },
          sz: 9.5,
        },
        fill: { fgColor: { rgb: idx % 2 === 0 ? EXCEL_COLORS.white : EXCEL_COLORS.light } },
        border: thinBorder,
        alignment: { vertical: 'center', horizontal: c === 1 ? 'right' : 'left' },
      });
    }
  });

  styleSectionRow(notesTitleRow, EXCEL_COLORS.navy);
  dataset.notes.forEach((_, idx) => {
    const r = notesTitleRow + 1 + idx;
    merges.push({ s: { r, c: 0 }, e: { r, c: lastCol } });
    rowHeights[r] = { hpt: 22 };
    for (let c = 0; c <= lastCol; c += 1) {
      setCellStyle(sheet, XLSX.utils.encode_cell({ r, c }), {
        font: { color: { rgb: EXCEL_COLORS.muted }, sz: 9.5 },
        fill: { fgColor: { rgb: EXCEL_COLORS.light } },
        border: thinBorder,
        alignment: { vertical: 'center', horizontal: 'left', wrapText: true },
      });
    }
  });

  sheet['!merges'] = merges;
  sheet['!rows'] = rowHeights;
  sheet['!cols'] = [
    { wch: 24 },
    { wch: 24 },
    { wch: 22 },
    { wch: 24 },
    { wch: 18 },
    { wch: 24 },
  ];
  configureSheetPrint(sheet, true);
  return sheet;
}

function buildDataWorksheet(
  spec: ExportSheetSpec,
  dataset: ExportDataset,
): XLSX.WorkSheet {
  const lastCol = Math.max(1, spec.headers.length - 1);
  const aoa: (string | number)[][] = [
    [`${dataset.restaurantName} · ${spec.title}`],
    [`${dataset.reportTitle} | ${dataset.periodLabel} | Currency: ${dataset.currency}`],
    [spec.subtitle],
    spec.headers,
    ...(spec.rows.length > 0
      ? spec.rows
      : [['No matching records found for the selected reporting period.']]),
  ];

  const sheet = XLSX.utils.aoa_to_sheet(aoa);
  styleBanner(
    sheet,
    `${dataset.restaurantName} · ${spec.title}`,
    `${dataset.reportTitle} · ${dataset.periodLabel} · Currency: ${dataset.currency}`,
    lastCol,
  );

  const merges = [...(sheet['!merges'] || [])];
  merges.push({ s: { r: 2, c: 0 }, e: { r: 2, c: lastCol } });
  for (let c = 0; c <= lastCol; c += 1) {
    setCellStyle(sheet, XLSX.utils.encode_cell({ r: 2, c }), {
      font: { italic: true, color: { rgb: EXCEL_COLORS.muted }, sz: 9.5 },
      fill: { fgColor: { rgb: EXCEL_COLORS.light } },
      alignment: { vertical: 'center', horizontal: 'left' },
    });
  }

  // Table header row (row index 3)
  const headerRowIdx = 3;
  for (let c = 0; c < spec.headers.length; c += 1) {
    const isNumeric = spec.columnFormats[c] && spec.columnFormats[c] !== 'text';
    setCellStyle(sheet, XLSX.utils.encode_cell({ r: headerRowIdx, c }), {
      font: { bold: true, color: { rgb: EXCEL_COLORS.white }, sz: 10 },
      fill: { fgColor: { rgb: EXCEL_COLORS.headerBlue } },
      border: thinBorder,
      alignment: {
        vertical: 'center',
        horizontal: isNumeric ? 'right' : 'left',
        wrapText: true,
      },
    });
  }

  if (spec.rows.length === 0) {
    const emptyRowIdx = 4;
    merges.push({ s: { r: emptyRowIdx, c: 0 }, e: { r: emptyRowIdx, c: lastCol } });
    for (let c = 0; c <= lastCol; c += 1) {
      setCellStyle(sheet, XLSX.utils.encode_cell({ r: emptyRowIdx, c }), {
        font: { italic: true, color: { rgb: EXCEL_COLORS.muted }, sz: 10 },
        fill: { fgColor: { rgb: EXCEL_COLORS.white } },
        border: thinBorder,
        alignment: { vertical: 'center', horizontal: 'center' },
      });
    }
  } else {
    for (let rIdx = 0; rIdx < spec.rows.length; rIdx += 1) {
      const sheetRow = 4 + rIdx;
      const rowData = spec.rows[rIdx];
      const fillRgb = rIdx % 2 === 0 ? EXCEL_COLORS.white : EXCEL_COLORS.light;

      for (let c = 0; c < spec.headers.length; c += 1) {
        const addr = XLSX.utils.encode_cell({ r: sheetRow, c });
        const fmt = spec.columnFormats[c] || 'text';
        const isNumeric = fmt !== 'text';
        const rawVal = rowData[c];

        setCellStyle(sheet, addr, {
          font: { color: { rgb: EXCEL_COLORS.black }, sz: 10 },
          fill: { fgColor: { rgb: fillRgb } },
          border: thinBorder,
          alignment: {
            vertical: 'center',
            horizontal: isNumeric ? 'right' : 'left',
          },
        });

        const numFmt = getColumnExcelNumFmt(fmt, dataset.currency);
        if (isNumeric && typeof rawVal === 'number' && Number.isFinite(rawVal)) {
          sheet[addr].t = 'n';
          sheet[addr].v = rawVal;
          if (numFmt) {
            sheet[addr].z = numFmt;
          }
        }
      }
    }
  }

  // Size columns cleanly from both headers and formatted display values (prevents #### in LBP!)
  sheet['!cols'] = spec.headers.map((header, c) => {
    const fmt = spec.columnFormats[c] || 'text';
    let maxLen = Math.max(12, header.length + 3);
    for (const row of spec.rows.slice(0, 1000)) {
      const formatted = formatDisplayCell(row[c] ?? '', fmt, dataset.currency);
      maxLen = Math.max(maxLen, formatted.length + 3);
    }
    return { wch: Math.min(maxLen, 44) };
  });

  sheet['!rows'] = Array.from({ length: aoa.length }, (_, r) => ({
    hpt: r === 0 ? 30 : r === 1 ? 20 : r === 2 ? 20 : r === 3 ? 24 : 20,
  }));

  sheet['!views'] = [{ state: 'frozen', ySplit: 4 }];
  sheet['!merges'] = merges;
  configureSheetPrint(sheet, true);
  return sheet;
}

function buildProfessionalWorkbook(dataset: ExportDataset): XLSX.WorkBook {
  const workbook = XLSX.utils.book_new();
  const usedNames = new Set<string>(['executive summary']);
  const sanitizedSheetNames = dataset.sheets.map((spec) =>
    sanitizeSheetName(spec.name, usedNames),
  );

  const summarySheet = buildExecutiveSummarySheet(dataset, sanitizedSheetNames);
  XLSX.utils.book_append_sheet(workbook, summarySheet, 'Executive Summary');

  dataset.sheets.forEach((spec, idx) => {
    const worksheet = buildDataWorksheet(spec, dataset);
    XLSX.utils.book_append_sheet(workbook, worksheet, sanitizedSheetNames[idx]);
  });

  workbook.Props = {
    Title: `${dataset.reportTitle} — ${dataset.restaurantName}`,
    Subject: `PARTNER ${dataset.reportTitle} (${dataset.periodLabel})`,
    Author: 'PARTNER',
    Company: dataset.restaurantName,
    CreatedDate: new Date(),
    Keywords: 'PARTNER, restaurant analytics, reports, export',
  };

  return workbook;
}

function buildPdfPayload(dataset: ExportDataset): {
  kpis: PdfKpiCard[];
  sections: PdfTableSection[];
} {
  const kpis: PdfKpiCard[] = dataset.kpis.map((k) => ({
    label: k.label,
    value: k.displayValue,
    detail: k.detail,
  }));

  const sections: PdfTableSection[] = dataset.sheets.map((spec) => {
    const rightAlignColumns = spec.columnFormats
      .map((fmt, idx) => (fmt !== 'text' ? idx : -1))
      .filter((idx) => idx >= 0);

    return {
      title: spec.title,
      subtitle: spec.subtitle,
      headers: spec.headers,
      rightAlignColumns,
      rows: spec.rows.map((row) =>
        row.map((val, colIdx) =>
          formatDisplayCell(
            val,
            spec.columnFormats[colIdx] || 'text',
            dataset.currency,
          ),
        ),
      ),
    };
  });

  return { kpis, sections };
}

/* -------------------------------------------------------------------------- */
/*                              MAIN COMPONENT                                */
/* -------------------------------------------------------------------------- */

export default function ReportsExportsPage() {
  const [selectedReport, setSelectedReport] = useState<ReportType>('sales');
  const [branchFeatureAllowed, setBranchFeatureAllowed] = useState(false);
  const [period, setPeriod] = useState<Period>('30d');
  const [format, setFormat] = useState<ExportFormat>('xlsx');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState('');
  const [exportHistory, setExportHistory] = useState<ExportHistoryRow[]>([]);
  const [showAllHistory, setShowAllHistory] = useState(false);

  useEffect(() => {
    let active = true;
    const loadBranchAccess = async () => {
      const { data: authData } = await supabase.auth.getUser();
      const user = authData.user;
      if (!user) return;

      const { data: membership } = await supabase
        .from('restaurant_members')
        .select('restaurant_id')
        .eq('user_id', user.id)
        .limit(1)
        .maybeSingle();

      const { data: subscription } = membership?.restaurant_id
        ? await supabase
            .from('restaurant_subscriptions')
            .select('plan_code, status, trial_ends_at')
            .eq('restaurant_id', membership.restaurant_id)
            .maybeSingle()
        : { data: null };

      const allowed = subscriptionAllows(
        subscription as {
          plan_code: BillingPlan;
          status: SubscriptionStatus;
          trial_ends_at: string;
        } | null,
        'branches',
      );
      if (active) {
        setBranchFeatureAllowed(allowed);
        const requested = new URLSearchParams(window.location.search).get('report');
        if (isValidReportType(requested) && (requested !== 'branches' || allowed)) {
          setSelectedReport(requested);
        }
      }
    };

    void loadBranchAccess();
    return () => {
      active = false;
    };
  }, []);

  const runExport = useCallback(
    async (params: {
      reportKey: ReportType;
      exportFormat: ExportFormat;
      exportPeriod: Period;
      from: string;
      to: string;
      recordHistory?: boolean;
    }) => {
      if (params.reportKey === 'branches' && !branchFeatureAllowed) {
        setError('Branch Management exports require the Enterprise plan.');
        return;
      }

      try {
        setGenerating(true);
        setError('');

        if (params.exportPeriod === 'custom' && (!params.from || !params.to)) {
          throw new Error('Choose both start and end dates for a custom export.');
        }

        const { data, range } = await getReportsDataForPeriod(
          params.exportPeriod,
          params.from,
          params.to,
        );

        if (!data) {
          throw new Error('No restaurant data is available for export.');
        }

        const periodLabel = getPeriodLabelText(
          params.exportPeriod,
          params.from,
          params.to,
        );
        const dataset = buildExportDataset(
          params.reportKey,
          data,
          range,
          periodLabel,
        );

        const today = new Date().toISOString().slice(0, 10);
        const filename = `partner-${params.reportKey}-${today}`;

        if (params.exportFormat === 'csv') {
          const primarySheet =
            dataset.sheets[dataset.csvSheetIndex] || dataset.sheets[0];
          const csvRows = primarySheet.rows.map((row) =>
            row.map((val, colIdx) =>
              formatCsvCell(
                val,
                primarySheet.columnFormats[colIdx] || 'text',
                dataset.currency,
              ),
            ),
          );
          downloadCsv(`${filename}.csv`, primarySheet.headers, csvRows);
        } else if (params.exportFormat === 'pdf') {
          const { kpis, sections } = buildPdfPayload(dataset);
          printStructuredReportAsPdf({
            restaurantName: dataset.restaurantName,
            reportTitle: dataset.reportTitle,
            periodLabel: dataset.periodLabel,
            currency: dataset.currency,
            generatedAt: dataset.generatedAt,
            kpis,
            sections,
            notes: dataset.notes,
          });
        } else {
          const workbook = buildProfessionalWorkbook(dataset);
          XLSX.writeFile(workbook, `${filename}.xlsx`, {
            bookType: 'xlsx',
            cellStyles: true,
            compression: true,
          });
        }

        if (params.recordHistory !== false) {
          setExportHistory((current) => [
            {
              id: `${params.reportKey}-${params.exportFormat}-${Date.now()}`,
              reportKey: params.reportKey,
              name: getReportLabel(params.reportKey),
              format: params.exportFormat,
              period: params.exportPeriod,
              customFrom: params.from,
              customTo: params.to,
              periodLabel,
              date: new Date().toLocaleString(),
              status: 'Ready',
            },
            ...current,
          ]);
        }
      } catch (err) {
        setError(
          err instanceof Error ? err.message : 'Could not generate export.',
        );
      } finally {
        setGenerating(false);
      }
    },
    [branchFeatureAllowed],
  );

  const generateExport = useCallback(
    async (nextReport: ReportType = selectedReport) => {
      await runExport({
        reportKey: nextReport,
        exportFormat: format,
        exportPeriod: period,
        from: customFrom,
        to: customTo,
        recordHistory: true,
      });
    },
    [customFrom, customTo, format, period, runExport, selectedReport],
  );

  const visibleHistory = showAllHistory
    ? exportHistory
    : exportHistory.slice(0, 5);

  return (
    <div
      className="min-h-full px-4 pb-8 sm:px-6 sm:pb-10 lg:px-8 lg:pb-12"
      style={{
        color: 'var(--portal-text)',
        background: 'var(--portal-background)',
      }}
    >
      <div className="mx-auto max-w-7xl space-y-6">
        {/* Header */}
        <div>
          <div
            className="mb-2 flex items-center gap-2 text-[10px] font-black uppercase tracking-[0.2em]"
            style={{ color: 'var(--portal-accent)' }}
          >
            <Download size={13} />
            Reports / Export Center
          </div>

          <h1 className="text-3xl font-black tracking-tight sm:text-4xl">
            Export Center
          </h1>

          <p
            className="mt-2 max-w-2xl text-sm leading-6"
            style={{ color: 'var(--portal-text-muted)' }}
          >
            Generate accurate, multi-section restaurant reports in Excel, CSV,
            or PDF format aligned with PARTNER financial and operational rules.
          </p>
        </div>

        {/* Export Builder */}
        <section
          className="overflow-hidden rounded-2xl border"
          style={{
            borderColor: 'var(--portal-border)',
            background: 'var(--portal-surface)',
          }}
        >
          <div
            className="border-b px-5 py-5"
            style={{ borderColor: 'var(--portal-border)' }}
          >
            <div className="flex items-center gap-2">
              <FileArchive size={17} style={{ color: 'var(--portal-accent)' }} />
              <h2 className="text-sm font-black">Create New Export</h2>
            </div>

            <p
              className="mt-1 text-xs"
              style={{ color: 'var(--portal-text-muted)' }}
            >
              Build a tailored export using your selected restaurant period and
              canonical report calculations.
            </p>
          </div>

          <div className="grid gap-6 p-5 lg:grid-cols-3">
            {/* Report */}
            <div className="min-w-0 lg:col-span-2">
              <label
                className="mb-3 block text-[10px] font-black uppercase tracking-[0.15em]"
                style={{ color: 'var(--portal-text-muted)' }}
              >
                Report Type
              </label>

              <div className="grid gap-2 sm:grid-cols-2">
                {reportTypes.map((report) => {
                  const selected = selectedReport === report.key;

                  return (
                    <button
                      key={report.key}
                      type="button"
                      onClick={() => setSelectedReport(report.key)}
                      disabled={report.key === 'branches' && !branchFeatureAllowed}
                      className="flex min-w-0 items-center gap-3 rounded-xl border p-3 text-left transition disabled:cursor-not-allowed disabled:opacity-60"
                      style={{
                        borderColor: selected
                          ? 'var(--portal-accent)'
                          : 'var(--portal-border)',
                        background: selected
                          ? 'var(--portal-accent-soft)'
                          : 'var(--portal-background)',
                      }}
                    >
                      <div
                        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg"
                        style={{
                          color: 'var(--portal-accent)',
                          background: selected
                            ? 'var(--portal-background)'
                            : 'var(--portal-surface)',
                        }}
                      >
                        <report.icon size={16} />
                      </div>

                      <div className="min-w-0 flex-1">
                        <p className="text-xs font-black">
                          {report.label}
                          {report.key === 'branches' && !branchFeatureAllowed
                            ? ' · Enterprise'
                            : ''}
                        </p>

                        <p
                          className="mt-0.5 truncate text-[10px]"
                          style={{ color: 'var(--portal-text-muted)' }}
                        >
                          {report.description}
                        </p>
                      </div>

                      {report.key === 'branches' && !branchFeatureAllowed ? (
                        <LockKeyhole
                          size={15}
                          className="ml-auto shrink-0"
                          style={{ color: 'var(--portal-text-muted)' }}
                        />
                      ) : (
                        selected && (
                          <CheckCircle2
                            size={15}
                            className="ml-auto shrink-0"
                            style={{ color: 'var(--portal-accent)' }}
                          />
                        )
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Period */}
            <div className="min-w-0">
              <label
                className="mb-3 block text-[10px] font-black uppercase tracking-[0.15em]"
                style={{ color: 'var(--portal-text-muted)' }}
              >
                Date Range
              </label>

              <div className="space-y-2">
                {(
                  [
                    { key: '7d', label: 'Last 7 days' },
                    { key: '30d', label: 'Last 30 days' },
                    { key: '90d', label: 'Last 90 days' },
                    { key: '12m', label: 'Last 12 months' },
                    { key: 'custom', label: 'Custom range' },
                  ] as const
                ).map((item) => {
                  const selected = period === item.key;

                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => setPeriod(item.key)}
                      className="flex w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-left transition"
                      style={{
                        borderColor: selected
                          ? 'var(--portal-accent)'
                          : 'var(--portal-border)',
                        background: selected
                          ? 'var(--portal-accent-soft)'
                          : 'var(--portal-background)',
                      }}
                    >
                      <CalendarDays
                        size={14}
                        style={{
                          color: selected
                            ? 'var(--portal-accent)'
                            : 'var(--portal-text-muted)',
                        }}
                      />

                      <span className="text-xs font-bold">{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Custom dates */}
          {period === 'custom' && (
            <div
              className="border-t px-5 py-5"
              style={{ borderColor: 'var(--portal-border)' }}
            >
              <div className="grid gap-4 sm:grid-cols-2">
                <DateField
                  label="Start Date"
                  value={customFrom}
                  onChange={setCustomFrom}
                />

                <DateField
                  label="End Date"
                  value={customTo}
                  onChange={setCustomTo}
                />
              </div>
            </div>
          )}

          {/* Format */}
          <div
            className="border-t px-5 py-5"
            style={{ borderColor: 'var(--portal-border)' }}
          >
            <label
              className="mb-3 block text-[10px] font-black uppercase tracking-[0.15em]"
              style={{ color: 'var(--portal-text-muted)' }}
            >
              File Format
            </label>

            <div className="grid gap-3 sm:grid-cols-3">
              <FormatButton
                selected={format === 'csv'}
                onClick={() => setFormat('csv')}
                icon={FileText}
                label="CSV"
                description="Normalized table for BI & analysis"
              />

              <FormatButton
                selected={format === 'xlsx'}
                onClick={() => setFormat('xlsx')}
                icon={FileSpreadsheet}
                label="Excel (.xlsx)"
                description="Multi-sheet styled workbook"
              />

              <FormatButton
                selected={format === 'pdf'}
                onClick={() => setFormat('pdf')}
                icon={FileArchive}
                label="PDF"
                description="Executive multi-section report"
              />
            </div>
          </div>

          {/* Export action */}
          <div
            className="flex flex-col gap-4 border-t px-5 py-5 sm:flex-row sm:items-center sm:justify-between"
            style={{ borderColor: 'var(--portal-border)' }}
          >
            <div className="flex min-w-0 items-start gap-3">
              <Filter
                size={15}
                className="mt-0.5 shrink-0"
                style={{ color: 'var(--portal-accent)' }}
              />

              <div className="min-w-0">
                <p className="text-xs font-black">Ready to export</p>

                <p
                  className="mt-1 break-words text-[10px]"
                  style={{ color: 'var(--portal-text-muted)' }}
                >
                  {getReportLabel(selectedReport)} ·{' '}
                  {getPeriodLabelText(period, customFrom, customTo)} ·{' '}
                  {format.toUpperCase()}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => void generateExport()}
              disabled={generating}
              className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl px-5 py-3 text-xs font-black text-white transition disabled:cursor-not-allowed disabled:opacity-60"
              style={{
                background: 'var(--portal-accent)',
              }}
            >
              {generating ? (
                <RefreshCw className="animate-spin" size={14} />
              ) : (
                <Download size={14} />
              )}

              {generating
                ? 'Generating…'
                : `Generate ${format.toUpperCase()} Export`}
            </button>
          </div>

          {error && (
            <p className="border-t px-5 py-3 text-xs font-bold text-red-500">
              {error}
            </p>
          )}
        </section>

        {/* Quick exports */}
        <section>
          <div className="mb-4">
            <div className="flex items-center gap-2">
              <ZapIcon />
              <h2 className="text-sm font-black">Quick Exports</h2>
            </div>

            <p
              className="mt-1 text-xs"
              style={{ color: 'var(--portal-text-muted)' }}
            >
              Download any report directly using your selected date range and
              format.
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <QuickExport
              icon={BarChart3}
              title="Sales & Revenue"
              description="Delivered revenue, channels, & trend"
              onClick={() => void generateExport('sales')}
            />
            <QuickExport
              icon={ShoppingBag}
              title="Orders"
              description="Stages, hourly flow, & order lines"
              onClick={() => void generateExport('orders')}
            />
            <QuickExport
              icon={Package}
              title="Menu Performance"
              description="Dish rankings & category sales"
              onClick={() => void generateExport('menu')}
            />
            <QuickExport
              icon={Users}
              title="Customers"
              description="Retention segments & top spenders"
              onClick={() => void generateExport('customers')}
            />
            <QuickExport
              icon={ReceiptText}
              title="Promotions"
              description="Discount impact & weekday usage"
              onClick={() => void generateExport('promotions')}
            />
            <QuickExport
              icon={FileText}
              title="Pricing"
              description="Price changes, categories, & bulk edits"
              onClick={() => void generateExport('pricing')}
            />
            <QuickExport
              icon={RefreshCw}
              title="Operations"
              description="Completion health & peak workload"
              onClick={() => void generateExport('operations')}
            />
            <QuickExport
              icon={GitBranch}
              title="Branches"
              description={
                branchFeatureAllowed
                  ? 'Branch comparison & order detail'
                  : 'Enterprise plan required'
              }
              disabled={!branchFeatureAllowed}
              onClick={() => void generateExport('branches')}
            />
          </div>
        </section>

        {/* Export history */}
        <section
          className="overflow-hidden rounded-2xl border"
          style={{
            borderColor: 'var(--portal-border)',
            background: 'var(--portal-surface)',
          }}
        >
          <div
            className="flex flex-col gap-3 border-b px-5 py-5 sm:flex-row sm:items-center sm:justify-between"
            style={{ borderColor: 'var(--portal-border)' }}
          >
            <div>
              <div className="flex items-center gap-2">
                <History size={17} style={{ color: 'var(--portal-accent)' }} />
                <h2 className="text-sm font-black">Export History</h2>
              </div>

              <p
                className="mt-1 text-xs"
                style={{ color: 'var(--portal-text-muted)' }}
              >
                Reports generated during this session. Click Download to replay.
              </p>
            </div>

            {exportHistory.length > 5 && (
              <button
                type="button"
                onClick={() => setShowAllHistory((prev) => !prev)}
                className="inline-flex items-center gap-2 self-start rounded-lg border px-3 py-2 text-[11px] font-black transition sm:self-auto"
                style={{
                  borderColor: 'var(--portal-border)',
                  color: 'var(--portal-text-muted)',
                }}
              >
                <History size={13} />
                {showAllHistory
                  ? 'Show Recent'
                  : `View All (${exportHistory.length})`}
              </button>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-left">
              <thead>
                <tr
                  className="border-b text-[10px] font-black uppercase tracking-[0.15em]"
                  style={{
                    borderColor: 'var(--portal-border)',
                    color: 'var(--portal-text-muted)',
                  }}
                >
                  <th className="px-5 py-4">Report</th>
                  <th className="px-5 py-4">Format</th>
                  <th className="px-5 py-4">Period</th>
                  <th className="px-5 py-4">Created</th>
                  <th className="px-5 py-4">Status</th>
                  <th className="px-5 py-4 text-right">Download</th>
                </tr>
              </thead>

              <tbody>
                {visibleHistory.length === 0 ? (
                  <tr>
                    <td
                      colSpan={6}
                      className="px-5 py-8 text-center text-xs"
                      style={{ color: 'var(--portal-text-muted)' }}
                    >
                      No exports generated in this session.
                    </td>
                  </tr>
                ) : (
                  visibleHistory.map((item) => (
                    <tr
                      key={item.id}
                      className="border-b last:border-b-0"
                      style={{ borderColor: 'var(--portal-border)' }}
                    >
                      <td className="px-5 py-4">
                        <div className="flex items-center gap-3">
                          <div
                            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg"
                            style={{
                              color: 'var(--portal-accent)',
                              background: 'var(--portal-accent-soft)',
                            }}
                          >
                            <FileArchive size={15} />
                          </div>

                          <span className="text-xs font-black">{item.name}</span>
                        </div>
                      </td>

                      <td className="px-5 py-4">
                        <span
                          className="rounded-md border px-2 py-1 text-[9px] font-black"
                          style={{
                            borderColor: 'var(--portal-border)',
                            color: 'var(--portal-text-muted)',
                          }}
                        >
                          {item.format.toUpperCase()}
                        </span>
                      </td>

                      <td
                        className="px-5 py-4 text-xs"
                        style={{ color: 'var(--portal-text-muted)' }}
                      >
                        {item.periodLabel}
                      </td>

                      <td
                        className="px-5 py-4 text-xs"
                        style={{ color: 'var(--portal-text-muted)' }}
                      >
                        {item.date}
                      </td>

                      <td className="px-5 py-4">
                        <span
                          className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[10px] font-black"
                          style={{
                            color: 'var(--portal-accent)',
                            background: 'var(--portal-accent-soft)',
                          }}
                        >
                          <CheckCircle2 size={11} />
                          {item.status}
                        </span>
                      </td>

                      <td className="px-5 py-4 text-right">
                        <button
                          type="button"
                          onClick={() =>
                            void runExport({
                              reportKey: item.reportKey,
                              exportFormat: item.format,
                              exportPeriod: item.period,
                              from: item.customFrom,
                              to: item.customTo,
                              recordHistory: false,
                            })
                          }
                          disabled={generating}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border transition disabled:opacity-50"
                          style={{
                            borderColor: 'var(--portal-border)',
                            color: 'var(--portal-text-muted)',
                          }}
                          title="Download export again"
                        >
                          <Download size={14} />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* Format information */}
        <div className="grid gap-4 md:grid-cols-3">
          <InfoCard
            icon={FileText}
            title="CSV"
            description="Clean UTF-8 dataset with BOM support for Arabic and international characters, normalized headers, and tabular records."
          />

          <InfoCard
            icon={FileSpreadsheet}
            title="Excel (.xlsx)"
            description="Multi-sheet workbook featuring a branded Executive Summary tab and dedicated styled worksheets with currency-aware number formats."
          />

          <InfoCard
            icon={FileArchive}
            title="PDF"
            description="Landscape presentation report with KPI cards, multi-section analytics tables, and business rule methodology notes."
          />
        </div>

        {/* Status */}
        <div
          className="flex items-start gap-3 rounded-xl border px-4 py-3 text-[11px] leading-5"
          style={{
            borderColor: 'var(--portal-border)',
            background: 'var(--portal-surface)',
            color: 'var(--portal-text-muted)',
          }}
        >
          <TrendingUp
            size={14}
            className="mt-0.5 shrink-0"
            style={{ color: 'var(--portal-accent)' }}
          />

          <div>
            <span
              className="font-black"
              style={{ color: 'var(--portal-text)' }}
            >
              Business-rule accuracy:
            </span>{' '}
            Excel workbooks include an Executive Summary sheet plus dedicated
            tabs for every analytical table; PDF exports render executive KPI
            cards and every section; CSV exports the primary normalized table
            for spreadsheet and BI workflows.
          </div>
        </div>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*                               UI COMPONENTS                                */
/* -------------------------------------------------------------------------- */

function FormatButton({
  selected,
  onClick,
  icon: Icon,
  label,
  description,
}: {
  selected: boolean;
  onClick: () => void;
  icon: typeof FileText;
  label: string;
  description: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex min-w-0 items-center gap-3 rounded-xl border p-4 text-left transition"
      style={{
        borderColor: selected ? 'var(--portal-accent)' : 'var(--portal-border)',
        background: selected
          ? 'var(--portal-accent-soft)'
          : 'var(--portal-background)',
      }}
    >
      <div
        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
        style={{
          color: 'var(--portal-accent)',
          background: 'var(--portal-surface)',
        }}
      >
        <Icon size={18} />
      </div>

      <div className="min-w-0 flex-1">
        <p className="text-xs font-black">{label}</p>

        <p
          className="mt-1 text-[10px]"
          style={{ color: 'var(--portal-text-muted)' }}
        >
          {description}
        </p>
      </div>

      {selected && (
        <CheckCircle2
          size={15}
          className="ml-auto shrink-0"
          style={{ color: 'var(--portal-accent)' }}
        />
      )}
    </button>
  );
}

function DateField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div>
      <label
        className="mb-2 block text-[10px] font-black uppercase tracking-[0.14em]"
        style={{ color: 'var(--portal-text-muted)' }}
      >
        {label}
      </label>

      <div
        className="flex items-center gap-2 rounded-xl border px-3 py-3"
        style={{
          borderColor: 'var(--portal-border)',
          background: 'var(--portal-background)',
        }}
      >
        <CalendarDays
          size={14}
          style={{ color: 'var(--portal-text-muted)' }}
        />

        <input
          type="date"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className="w-full bg-transparent text-xs outline-none"
          aria-label={label}
        />
      </div>
    </div>
  );
}

function QuickExport({
  icon: Icon,
  title,
  description,
  onClick,
  disabled = false,
}: {
  icon: typeof BarChart3;
  title: string;
  description: string;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="group min-w-0 rounded-2xl border p-5 text-left transition disabled:cursor-not-allowed disabled:opacity-55"
      style={{
        borderColor: 'var(--portal-border)',
        background: 'var(--portal-surface)',
      }}
    >
      <div className="flex items-center justify-between gap-4">
        <div
          className="flex h-10 w-10 items-center justify-center rounded-xl"
          style={{
            color: 'var(--portal-accent)',
            background: 'var(--portal-accent-soft)',
          }}
        >
          <Icon size={18} />
        </div>

        {disabled ? (
          <LockKeyhole size={14} style={{ color: 'var(--portal-text-muted)' }} />
        ) : (
          <Download size={14} style={{ color: 'var(--portal-text-muted)' }} />
        )}
      </div>

      <p className="mt-5 text-xs font-black">{title}</p>

      <p
        className="mt-1 text-[10px] leading-5"
        style={{ color: 'var(--portal-text-muted)' }}
      >
        {description}
      </p>
    </button>
  );
}

function InfoCard({
  icon: Icon,
  title,
  description,
}: {
  icon: typeof FileText;
  title: string;
  description: string;
}) {
  return (
    <div
      className="rounded-2xl border p-5"
      style={{
        borderColor: 'var(--portal-border)',
        background: 'var(--portal-surface)',
      }}
    >
      <div
        className="flex h-9 w-9 items-center justify-center rounded-xl"
        style={{
          color: 'var(--portal-accent)',
          background: 'var(--portal-accent-soft)',
        }}
      >
        <Icon size={16} />
      </div>

      <p className="mt-4 text-xs font-black">{title}</p>

      <p
        className="mt-1 text-[10px] leading-5"
        style={{ color: 'var(--portal-text-muted)' }}
      >
        {description}
      </p>
    </div>
  );
}

function ZapIcon() {
  return (
    <div
      className="flex h-7 w-7 items-center justify-center rounded-lg"
      style={{
        color: 'var(--portal-accent)',
        background: 'var(--portal-accent-soft)',
      }}
    >
      <TrendingUp size={14} />
    </div>
  );
}