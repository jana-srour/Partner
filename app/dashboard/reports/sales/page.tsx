'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  CalendarDays,
  CheckCircle2,
  Clock3,
  Maximize2,
  Minimize2,
  ShoppingBag,
  Trophy,
  X,
  XCircle,
} from 'lucide-react';

import {
  formatReportMoney,
  getCurrencyDecimals,
  getPeriodLabelText,
  getReportsDataForPeriod,
  normalizeCurrencyCode,
  type ReportDateRange,
  type ReportOrder,
  type ReportsData,
} from '@/lib/reports/data';
import ReportDateRangePicker from '@/components/report-date-range-picker';
import { getOrderFinancialBucket, isCancelledOrderStatus, sumOrderAmounts } from '@/lib/order-financials';

/* -------------------------------------------------------------------------- */
/* Types                                                                      */
/* -------------------------------------------------------------------------- */

type Period = '7 days' | '30 days' | '90 days' | '12 months' | 'custom';

type RevenuePoint = {
  key: string;
  label: string;
  tooltipLabel: string;
  value: number;
  orders: number;
  showLabel: boolean;
};

/* -------------------------------------------------------------------------- */
/* Constants                                                                  */
/* -------------------------------------------------------------------------- */

const PERIODS: Period[] = [
  '7 days',
  '30 days',
  '90 days',
  '12 months',
];

/* -------------------------------------------------------------------------- */
/* Helpers                                                                    */
/* -------------------------------------------------------------------------- */

function toReportPeriodKey(
  period: Period,
): '7d' | '30d' | '90d' | '12m' | 'custom' {
  switch (period) {
    case '7 days':
      return '7d';
    case '30 days':
      return '30d';
    case '90 days':
      return '90d';
    case '12 months':
      return '12m';
    default:
      return 'custom';
  }
}

function isCompletedOrder(order: ReportOrder) {
  return getOrderFinancialBucket(order.status) === 'delivered';
}

function startOfDay(date: Date) {
  const result = new Date(date);

  result.setHours(0, 0, 0, 0);

  return result;
}

function startOfMonth(date: Date) {
  return new Date(
    date.getFullYear(),
    date.getMonth(),
    1
  );
}

function localDateKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(
    2,
    '0'
  )}-${String(date.getDate()).padStart(2, '0')}`;
}

function formatMoney(
  value: number,
  currency: string
) {
  return formatReportMoney(value, currency);
}

function formatCompactMoney(
  value: number,
  currency: string
) {
  const code = normalizeCurrencyCode(currency);
  const decimals = getCurrencyDecimals(code);
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: code,
      notation: 'compact',
      maximumFractionDigits: decimals === 0 ? 1 : 1,
    }).format(value);
  } catch {
    return `${value.toFixed(0)} ${code}`.trim();
  }
}

function formatNumber(value: number) {
  return new Intl.NumberFormat().format(value);
}

function formatShortDate(date: Date) {
  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
  }).format(date);
}

function formatDayLabel(date: Date) {
  return new Intl.DateTimeFormat(undefined, {
    weekday: 'short',
  }).format(date);
}

function formatMonthLabel(date: Date) {
  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
  }).format(date);
}

function getRevenue(
  orders: ReportOrder[]
) {
  return sumOrderAmounts(orders, 'delivered');
}

function getPendingRevenue(orders: ReportOrder[]) {
  return sumOrderAmounts(orders, 'pending');
}

/* -------------------------------------------------------------------------- */
/* Chart builders                                                             */
/* -------------------------------------------------------------------------- */

function buildRevenueChartData(
  orders: ReportOrder[],
  range: ReportDateRange,
  period: Period,
): RevenuePoint[] {
  const completed = orders.filter(isCompletedOrder);
  const endDate = range.to ? new Date(range.to) : new Date();
  const startDate = range.from
    ? new Date(range.from)
    : (() => {
        const d = startOfDay(endDate);
        d.setDate(d.getDate() - (period === '7 days' ? 6 : 29));
        return d;
      })();

  const durationDays = Math.max(
    1,
    Math.ceil((endDate.getTime() - startDate.getTime()) / 86400000),
  );

  const points: RevenuePoint[] = [];

  if (durationDays <= 35) {
    const cursor = new Date(startDate);
    while (cursor < endDate) {
      const bucketStart = new Date(cursor);
      const bucketEnd = new Date(cursor);
      bucketEnd.setDate(bucketEnd.getDate() + 1);
      const effectiveEnd = bucketEnd > endDate ? endDate : bucketEnd;

      const matchingOrders = completed.filter((order) => {
        const orderTime = new Date(order.created_at).getTime();
        return (
          orderTime >= bucketStart.getTime() &&
          orderTime < effectiveEnd.getTime()
        );
      });

      const value = matchingOrders.reduce(
        (sum, order) => sum + Number(order.total || 0),
        0,
      );

      points.push({
        key: localDateKey(bucketStart),
        label:
          durationDays <= 7
            ? formatDayLabel(bucketStart)
            : formatShortDate(bucketStart),
        tooltipLabel: new Intl.DateTimeFormat(undefined, {
          weekday: 'long',
          month: 'long',
          day: 'numeric',
          year: 'numeric',
        }).format(bucketStart),
        value,
        orders: matchingOrders.length,
        showLabel: durationDays <= 30,
      });

      cursor.setDate(cursor.getDate() + 1);
    }

    return points;
  }

  if (durationDays <= 120) {
    const cursor = new Date(startDate);
    while (cursor < endDate) {
      const weekStart = new Date(cursor);
      const weekEnd = new Date(weekStart);
      weekEnd.setDate(weekEnd.getDate() + 7);
      const effectiveEnd = weekEnd > endDate ? endDate : weekEnd;

      const matchingOrders = completed.filter((order) => {
        const orderTime = new Date(order.created_at).getTime();
        return (
          orderTime >= weekStart.getTime() &&
          orderTime < effectiveEnd.getTime()
        );
      });

      const value = matchingOrders.reduce(
        (sum, order) => sum + Number(order.total || 0),
        0,
      );

      points.push({
        key: localDateKey(weekStart),
        label: formatShortDate(weekStart),
        tooltipLabel: `Week of ${new Intl.DateTimeFormat(undefined, {
          month: 'long',
          day: 'numeric',
          year: 'numeric',
        }).format(weekStart)}`,
        value,
        orders: matchingOrders.length,
        showLabel: true,
      });

      cursor.setDate(cursor.getDate() + 7);
    }

    return points;
  }

  const cursor = startOfMonth(startDate);
  while (cursor < endDate) {
    const monthStart = new Date(cursor);
    const monthEnd = startOfMonth(
      new Date(monthStart.getFullYear(), monthStart.getMonth() + 1, 1),
    );
    const sliceStart =
      monthStart < startDate ? startDate.getTime() : monthStart.getTime();
    const sliceEnd = monthEnd > endDate ? endDate.getTime() : monthEnd.getTime();

    const matchingOrders = completed.filter((order) => {
      const orderTime = new Date(order.created_at).getTime();
      return orderTime >= sliceStart && orderTime < sliceEnd;
    });

    const value = matchingOrders.reduce(
      (sum, order) => sum + Number(order.total || 0),
      0,
    );

    points.push({
      key: `${monthStart.getFullYear()}-${String(monthStart.getMonth() + 1).padStart(2, '0')}`,
      label: formatMonthLabel(monthStart),
      tooltipLabel: new Intl.DateTimeFormat(undefined, {
        month: 'long',
        year: 'numeric',
      }).format(monthStart),
      value,
      orders: matchingOrders.length,
      showLabel: true,
    });

    cursor.setMonth(cursor.getMonth() + 1);
  }

  return points;
}

/* -------------------------------------------------------------------------- */
/* Page                                                                       */
/* -------------------------------------------------------------------------- */

export default function SalesReportPage() {
  const [period, setPeriod] =
    useState<Period>('30 days');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');

  const [data, setData] =
    useState<ReportsData | null>(null);
  const [loadedRange, setLoadedRange] =
    useState<ReportDateRange>({});

  const [loading, setLoading] =
    useState(true);

  const [error, setError] =
    useState<string | null>(null);

  const [expanded, setExpanded] =
    useState(false);

  const [reloadKey, setReloadKey] =
    useState(0);

  /* ------------------------------------------------------------------------ */
  /* Load data                                                                */
  /* ------------------------------------------------------------------------ */

  useEffect(() => {
    let active = true;

    async function load() {
      if (period === 'custom' && (!customFrom || !customTo)) {
        return;
      }

      try {
        setLoading(true);
        setError(null);

        const { data: result, range } =
          await getReportsDataForPeriod(
            toReportPeriodKey(period),
            customFrom,
            customTo,
          );

        if (!active) {
          return;
        }

        setData(result);
        setLoadedRange(range);
      } catch (err) {
        console.error(
          'Sales report loading failed:',
          err
        );

        if (!active) {
          return;
        }

        setError(
          err instanceof Error
            ? err.message
            : 'Could not load sales report.'
        );
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    load();

    return () => {
      active = false;
    };
  }, [period, reloadKey, customFrom, customTo]);

  /* ------------------------------------------------------------------------ */
  /* Escape fullscreen                                                        */
  /* ------------------------------------------------------------------------ */

  useEffect(() => {
    if (!expanded) {
      document.body.style.overflow = '';
      return;
    }

    document.body.style.overflow =
      'hidden';

    const handleKeyDown = (
      event: KeyboardEvent
    ) => {
      if (event.key === 'Escape') {
        setExpanded(false);
      }
    };

    window.addEventListener(
      'keydown',
      handleKeyDown
    );

    return () => {
      document.body.style.overflow =
        '';

      window.removeEventListener(
        'keydown',
        handleKeyDown
      );
    };
  }, [expanded]);

  /* ------------------------------------------------------------------------ */
  /* Derived metrics                                                          */
  /* ------------------------------------------------------------------------ */

  const completedOrders = useMemo(
    () =>
      data?.orders.filter(
        isCompletedOrder
      ) || [],
    [data]
  );

  const cancelledOrders = useMemo(
    () =>
      data?.orders.filter((order) =>
        isCancelledOrderStatus(order.status)
      ) || [],
    [data]
  );

  const totalRevenue = useMemo(
    () =>
      getRevenue(
        completedOrders
      ),
    [completedOrders]
  );

  const pendingRevenue = useMemo(
    () => getPendingRevenue(data?.orders || []),
    [data]
  );

  const totalOrders =
    completedOrders.length;

  const averageOrder =
    totalOrders > 0
      ? totalRevenue /
        totalOrders
      : 0;

  /* ------------------------------------------------------------------------ */
  /* Chart data                                                               */
  /* ------------------------------------------------------------------------ */

  const chartData = useMemo(() => {
    if (!data) {
      return [];
    }

    return buildRevenueChartData(data.orders, loadedRange, period);
  }, [data, loadedRange, period]);

  const periodLabel = getPeriodLabelText(
    toReportPeriodKey(period),
    customFrom,
    customTo,
  );

  /* ------------------------------------------------------------------------ */
  /* Chart calculations                                                       */
  /* ------------------------------------------------------------------------ */

  const maxRevenue = useMemo(() => {
    const max = Math.max(
      ...chartData.map(
        (point) => point.value
      ),
      0
    );

    return max > 0 ? max : 1;
  }, [chartData]);

  const peakPoint = useMemo(() => {
    if (
      chartData.length === 0
    ) {
      return null;
    }

    return chartData.reduce(
      (best, current) =>
        current.value >
        best.value
          ? current
          : best,
      chartData[0]
    );
  }, [chartData]);

  /* ------------------------------------------------------------------------ */
  /* Performance table                                                        */
  /* ------------------------------------------------------------------------ */

  const performanceRows =
    useMemo(() => {
      if (
        chartData.length === 0
      ) {
        return [];
      }

      return [...chartData]
        .sort(
          (a, b) =>
            b.value - a.value
        )
        .slice(0, 5)
        .map((point) => ({
          ...point,

          average:
            point.orders > 0
              ? point.value /
                point.orders
              : 0,

          share:
            totalRevenue > 0
              ? (point.value /
                  totalRevenue) *
                100
              : 0,
        }));
    }, [chartData, totalRevenue]);

  /* ------------------------------------------------------------------------ */
  /* Render chart                                                             */
  /* ------------------------------------------------------------------------ */

  function renderChart(
    fullscreen = false
  ) {
    const chartHeight =
      fullscreen
        ? 'h-full min-h-0'
        : 'h-[300px] sm:h-[340px]';

    return (
      <div
        className={`relative ${chartHeight} w-full min-w-0 overflow-visible`}
      >
        {/* ------------------------------------------------------------------ */}
        {/* Y axis + grid                                                      */}
        {/* ------------------------------------------------------------------ */}

        <div className="pointer-events-none absolute inset-0">
          {[1, 0.75, 0.5, 0.25, 0].map(
            (ratio) => (
              <div
                key={ratio}
                className="absolute left-0 right-0 flex items-center"
                style={{
                  top: `${
                    (1 - ratio) *
                    100
                  }%`,
                }}
              >
                <div className="w-[68px] shrink-0 pr-3 text-right text-[10px] font-semibold tabular-nums text-[var(--portal-text-muted)]">
                  {formatCompactMoney(
                    maxRevenue *
                      ratio,
                    data?.restaurant
                      .currency ||
                      'USD'
                  )}
                </div>

                <div className="h-px flex-1 bg-[var(--portal-border)] opacity-60" />
              </div>
            )
          )}
        </div>

        {/* ------------------------------------------------------------------ */}
        {/* Bars                                                               */}
        {/* ------------------------------------------------------------------ */}

        <div className="absolute inset-y-0 left-[68px] right-0 overflow-visible pb-8 pt-3">
          <div
            className="grid h-full w-full items-end gap-1 sm:gap-2"
            style={{
              gridTemplateColumns: `repeat(${Math.max(
                chartData.length,
                1
              )}, minmax(0, 1fr))`,
            }}
          >
            {chartData.map(
              (
                point,
                index
              ) => {
                const height =
                  point.value === 0
                    ? 3
                    : Math.max(
                        5,
                        (point.value /
                          maxRevenue) *
                          100
                      );

                const isFirst =
                  index === 0;

                const isLast =
                  index ===
                  chartData.length -
                    1;

                const revenueShare =
                  totalRevenue >
                  0
                    ? (point.value /
                        totalRevenue) *
                      100
                    : 0;

                const averageForPoint =
                  point.orders >
                  0
                    ? point.value /
                      point.orders
                    : 0;

                return (
                  <div
                    key={
                      point.key
                    }
                    className="group relative flex h-full min-w-0 items-end justify-center overflow-visible outline-none"
                    tabIndex={
                      fullscreen
                        ? -1
                        : 0
                    }
                  >
                    {/* ---------------------------------------------------- */}
                    {/* Hover tooltip                                          */}
                    {/* ---------------------------------------------------- */}

                    {!fullscreen && (
                      <div
                        className={[
                          'pointer-events-none absolute bottom-full z-[60] mb-3 w-[235px] rounded-2xl border border-[var(--portal-border)] bg-[var(--portal-surface)] p-3 text-left shadow-2xl opacity-0 transition-all duration-150',
                          'translate-y-1 group-hover:translate-y-0 group-hover:opacity-100',
                          'group-focus:translate-y-0 group-focus:opacity-100',

                          isFirst
                            ? 'left-0'
                            : isLast
                            ? 'right-0'
                            : 'left-1/2 -translate-x-1/2',
                        ]
                          .filter(
                            Boolean
                          )
                          .join(
                            ' '
                          )}
                      >
                        <div className="mb-2 text-[10px] font-bold uppercase tracking-[0.14em] text-[var(--portal-text-muted)]">
                          {
                            point.tooltipLabel
                          }
                        </div>

                        <div className="mb-3 text-lg font-black tabular-nums text-[var(--portal-text)]">
                          {formatMoney(
                            point.value,
                            data?.restaurant
                              .currency ||
                              'USD'
                          )}
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                          <div className="rounded-xl border border-[var(--portal-border)] bg-[var(--portal-background)] p-2">
                            <div className="text-[9px] font-bold uppercase tracking-wider text-[var(--portal-text-muted)]">
                              Orders
                            </div>

                            <div className="mt-1 text-sm font-bold tabular-nums text-[var(--portal-text)]">
                              {formatNumber(
                                point.orders
                              )}
                            </div>
                          </div>

                          <div className="rounded-xl border border-[var(--portal-border)] bg-[var(--portal-background)] p-2">
                            <div className="text-[9px] font-bold uppercase tracking-wider text-[var(--portal-text-muted)]">
                              Avg order
                            </div>

                            <div className="mt-1 text-sm font-bold tabular-nums text-[var(--portal-text)]">
                              {formatMoney(
                                averageForPoint,
                                data?.restaurant
                                  .currency ||
                                  'USD'
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="mt-2 flex items-center justify-between border-t border-[var(--portal-border)] pt-2 text-[10px]">
                          <span className="text-[var(--portal-text-muted)]">
                            Revenue share
                          </span>

                          <span className="font-bold tabular-nums text-[var(--portal-text)]">
                            {revenueShare.toFixed(
                              1
                            )}
                            %
                          </span>
                        </div>
                      </div>
                    )}

                    {/* ---------------------------------------------------- */}
                    {/* Bar                                                    */}
                    {/* ---------------------------------------------------- */}

                    <div
                      className="relative w-full max-w-[42px] overflow-visible rounded-t-xl border border-[var(--portal-accent)]/30 bg-[var(--portal-accent)]/20 transition-all duration-200 group-hover:bg-[var(--portal-accent)]/60 group-hover:shadow-[0_0_28px_var(--portal-accent-soft)] group-focus:bg-[var(--portal-accent)]/60"
                      style={{
                        height: `${height}%`,
                      }}
                    >
                      <div className="absolute inset-x-0 bottom-0 h-full rounded-t-xl bg-[var(--portal-accent)] opacity-60" />

                      <div className="absolute inset-x-0 top-0 h-1 rounded-full bg-[var(--portal-accent)] opacity-90" />
                    </div>

                    {/* ---------------------------------------------------- */}
                    {/* X axis label                                           */}
                    {/* ---------------------------------------------------- */}

                    <div className="absolute left-1/2 top-full mt-2 w-[55px] -translate-x-1/2 truncate text-center text-[9px] font-semibold text-[var(--portal-text-muted)]">
                      {
                        point.label
                      }
                    </div>
                  </div>
                );
              }
            )}
          </div>
        </div>
      </div>
    );
  }

  /* ------------------------------------------------------------------------ */
  /* Loading                                                                  */
  /* ------------------------------------------------------------------------ */

  if (loading) {
    return (
      <div
        className="space-y-6 px-4 pb-8 sm:px-6 sm:pb-10 lg:px-8 lg:pb-12"
        style={{
          color:
            'var(--portal-text)',
        }}
      >
        <div className="animate-pulse space-y-3">
          <div className="h-3 w-24 rounded bg-[var(--portal-border)]" />

          <div className="h-8 w-64 rounded bg-[var(--portal-border)]" />

          <div className="h-4 w-96 max-w-full rounded bg-[var(--portal-border)]" />
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({
            length: 4,
          }).map((_, index) => (
            <div
              key={index}
              className="h-28 animate-pulse rounded-2xl border border-[var(--portal-border)] bg-[var(--portal-surface)]"
            />
          ))}
        </div>

        <div className="h-[430px] animate-pulse rounded-2xl border border-[var(--portal-border)] bg-[var(--portal-surface)]" />
      </div>
    );
  }

  /* ------------------------------------------------------------------------ */
  /* Error                                                                    */
  /* ------------------------------------------------------------------------ */

  if (error) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center p-6">
        <div className="max-w-md rounded-2xl border border-red-500/20 bg-[var(--portal-surface)] p-6 text-center">
          <XCircle className="mx-auto mb-3 h-8 w-8 text-red-400" />

          <h2 className="text-lg font-black text-[var(--portal-text)]">
            Unable to load sales
          </h2>

          <p className="mt-2 text-sm text-[var(--portal-text-muted)]">
            {error}
          </p>

          <button
            type="button"
            onClick={() =>
              setReloadKey(
                (value) =>
                  value + 1
              )
            }
            className="mt-5 rounded-xl border border-[var(--portal-border)] px-4 py-2 text-xs font-bold text-[var(--portal-text)] transition hover:border-[var(--portal-accent)]"
          >
            Try again
          </button>
        </div>
      </div>
    );
  }

  /* ------------------------------------------------------------------------ */
  /* Empty state                                                              */
  /* ------------------------------------------------------------------------ */

  if (!data) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center p-6">
        <div className="text-center">
          <BarChart3 className="mx-auto mb-3 h-10 w-10 text-[var(--portal-text-muted)]" />

          <h2 className="text-lg font-black text-[var(--portal-text)]">
            No restaurant found
          </h2>
        </div>
      </div>
    );
  }

  /* ------------------------------------------------------------------------ */
  /* Main page                                                                */
  /* ------------------------------------------------------------------------ */

  return (
    <>
      <main
        className="min-w-0 space-y-6 px-4 pb-8 sm:px-6 sm:pb-10 lg:px-8 lg:pb-12"
        style={{
          color:
            'var(--portal-text)',
        }}
      >
        {/* ------------------------------------------------------------------ */}
        {/* Header                                                             */}
        {/* ------------------------------------------------------------------ */}

        <section className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
          <div>
            <div className="mb-2 flex items-center gap-2 text-[10px] font-black uppercase tracking-[0.2em] text-[var(--portal-accent)]">
              <Activity className="h-3.5 w-3.5" />

              Sales intelligence
            </div>

            <h1 className="text-2xl font-black tracking-tight sm:text-3xl">
              Sales & Revenue
            </h1>

            <p className="mt-2 max-w-2xl text-sm text-[var(--portal-text-muted)]">
              Track revenue performance,
              order volume, average
              order value and sales
              momentum.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 rounded-xl border border-[var(--portal-border)] bg-[var(--portal-surface)] p-1">
              <CalendarDays className="ml-2 h-4 w-4 text-[var(--portal-text-muted)]" />

              {PERIODS.map(
                (option) => (
                  <button
                    key={
                      option
                    }
                    type="button"
                    onClick={() =>
                      setPeriod(
                        option
                      )
                    }
                    className={`rounded-lg px-3 py-2 text-[11px] font-bold transition ${
                      period ===
                      option
                        ? 'bg-[var(--portal-accent)] text-white shadow-lg'
                        : 'text-[var(--portal-text-muted)] hover:bg-[var(--portal-background)] hover:text-[var(--portal-text)]'
                    }`}
                  >
                    {
                      option
                    }
                  </button>
                )
              )}
            </div>
            <ReportDateRangePicker
              period={period}
              onPeriodChange={(value) => setPeriod(value as Period)}
              from={customFrom}
              to={customTo}
              onFromChange={setCustomFrom}
              onToChange={setCustomTo}
            />

          </div>
        </section>

        {/* ------------------------------------------------------------------ */}
        {/* KPI cards                                                          */}
        {/* ------------------------------------------------------------------ */}

        <section className="grid min-w-0 grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
          {/* Revenue */}
          <div className="min-w-0 overflow-hidden rounded-2xl border border-[var(--portal-border)] bg-[var(--portal-surface)] p-5">
            <div className="flex items-center justify-between">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--portal-accent-soft)] text-[var(--portal-accent)]">
                <BarChart3 className="h-4 w-4" />
              </div>
            </div>

            <div className="mt-4 text-[10px] font-bold uppercase tracking-[0.15em] text-[var(--portal-text-muted)]">
              Revenue
            </div>

            <div className="mt-1 max-w-full text-[clamp(1rem,1.55vw,1.375rem)] font-black leading-tight break-words [overflow-wrap:anywhere] tabular-nums">
              {formatMoney(
                totalRevenue,
                data.restaurant
                  .currency
              )}
            </div>

            <div className="mt-1 text-[10px] text-[var(--portal-text-muted)]">
              {periodLabel}
            </div>
          </div>

          {/* Orders */}
          <div className="min-w-0 overflow-hidden rounded-2xl border border-[var(--portal-border)] bg-[var(--portal-surface)] p-5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--portal-accent-soft)] text-[var(--portal-accent)]">
              <ShoppingBag className="h-4 w-4" />
            </div>

            <div className="mt-4 text-[10px] font-bold uppercase tracking-[0.15em] text-[var(--portal-text-muted)]">
              Orders
            </div>

            <div className="mt-1 max-w-full text-[clamp(1rem,1.55vw,1.375rem)] font-black leading-tight break-words [overflow-wrap:anywhere] tabular-nums">
              {formatNumber(
                totalOrders
              )}
            </div>

            <div className="mt-1 text-[10px] text-[var(--portal-text-muted)]">
              Delivered orders
            </div>
          </div>

          {/* Pending value */}
          <div className="min-w-0 overflow-hidden rounded-2xl border border-[var(--portal-border)] bg-[var(--portal-surface)] p-5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--portal-accent-soft)] text-[var(--portal-accent)]">
              <Clock3 className="h-4 w-4" />
            </div>

            <div className="mt-4 text-[10px] font-bold uppercase tracking-[0.15em] text-[var(--portal-text-muted)]">
              Awaiting payment
            </div>

            <div className="mt-1 max-w-full text-[clamp(1rem,1.55vw,1.375rem)] font-black leading-tight break-words [overflow-wrap:anywhere] tabular-nums">
              {formatMoney(pendingRevenue, data.restaurant.currency)}
            </div>

            <div className="mt-1 text-[10px] text-[var(--portal-text-muted)]">
              New, preparing and ready orders
            </div>
          </div>

          {/* Average order */}
          <div className="min-w-0 overflow-hidden rounded-2xl border border-[var(--portal-border)] bg-[var(--portal-surface)] p-5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--portal-accent-soft)] text-[var(--portal-accent)]">
              <Activity className="h-4 w-4" />
            </div>

            <div className="mt-4 text-[10px] font-bold uppercase tracking-[0.15em] text-[var(--portal-text-muted)]">
              Average order
            </div>

            <div className="mt-1 max-w-full text-[clamp(1rem,1.55vw,1.375rem)] font-black leading-tight break-words [overflow-wrap:anywhere] tabular-nums">
              {formatMoney(
                averageOrder,
                data.restaurant
                  .currency
              )}
            </div>

            <div className="mt-1 text-[10px] text-[var(--portal-text-muted)]">
              Revenue ÷ completed
              orders
            </div>
          </div>

          {/* Cancelled */}
          <div className="min-w-0 overflow-hidden rounded-2xl border border-[var(--portal-border)] bg-[var(--portal-surface)] p-5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-red-500/10 text-red-400">
                <XCircle className="h-4 w-4" />
              </div>

              {totalOrders >
                0 && (
                <span className="text-[10px] font-bold tabular-nums text-[var(--portal-text-muted)]">
                  {(
                    (cancelledOrders.length /
                      (totalOrders +
                        cancelledOrders.length)) *
                    100
                  ).toFixed(
                    1
                  )}
                  %
                </span>
              )}
            </div>

            <div className="mt-4 text-[10px] font-bold uppercase tracking-[0.15em] text-[var(--portal-text-muted)]">
              Cancelled / rejected
            </div>

            <div className="mt-1 max-w-full text-[clamp(1rem,1.55vw,1.375rem)] font-black leading-tight break-words [overflow-wrap:anywhere] tabular-nums">
              {formatNumber(
                cancelledOrders.length
              )}
            </div>

            <div className="mt-1 text-[10px] text-[var(--portal-text-muted)]">
              Excluded from
              revenue
            </div>
          </div>
        </section>

        {/* ------------------------------------------------------------------ */}
        {/* Revenue chart                                                      */}
        {/* ------------------------------------------------------------------ */}

        <section className="min-w-0 overflow-visible rounded-2xl border border-[var(--portal-border)] bg-[var(--portal-surface)]">
          <div className="flex flex-col gap-3 border-b border-[var(--portal-border)] p-5 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-black">
                  Revenue performance
                </h2>

                <span className="rounded-full border border-[var(--portal-border)] px-2 py-1 text-[9px] font-bold uppercase tracking-wider text-[var(--portal-text-muted)]">
                  {
                    period
                  }
                </span>
              </div>

              <p className="mt-1 text-[11px] text-[var(--portal-text-muted)]">
                Hover any bar for
                exact revenue, orders
                and average order
                value.
              </p>
            </div>

            <button
              type="button"
              onClick={() =>
                setExpanded(
                  true
                )
              }
              className="inline-flex w-fit items-center gap-2 rounded-xl border border-[var(--portal-border)] bg-[var(--portal-background)] px-3 py-2 text-[11px] font-bold text-[var(--portal-text-muted)] transition hover:border-[var(--portal-accent)] hover:text-[var(--portal-text)]"
            >
              <Maximize2 className="h-3.5 w-3.5" />

              Expand chart
            </button>
          </div>

          <div className="min-w-0 overflow-visible p-5 pb-12">
            {chartData.length >
            0 ? (
              renderChart(
                false
              )
            ) : (
              <div className="flex h-[300px] items-center justify-center text-sm text-[var(--portal-text-muted)]">
                No sales data for
                this period.
              </div>
            )}
          </div>

          {/* Chart summary */}
          <div className="grid border-t border-[var(--portal-border)] sm:grid-cols-3">
            <div className="min-w-0 overflow-hidden border-b border-[var(--portal-border)] p-4 sm:border-b-0 sm:border-r">
              <div className="text-[9px] font-bold uppercase tracking-[0.15em] text-[var(--portal-text-muted)]">
                Peak period
              </div>

              <div className="mt-1 text-sm font-black break-words">
                {peakPoint
                  ? peakPoint.label
                  : '—'}
              </div>

              {peakPoint && (
                <div className="mt-0.5 text-[10px] break-words [overflow-wrap:anywhere] tabular-nums text-[var(--portal-text-muted)]">
                  {formatMoney(
                    peakPoint.value,
                    data.restaurant
                      .currency
                  )}
                </div>
              )}
            </div>

            <div className="min-w-0 overflow-hidden border-b border-[var(--portal-border)] p-4 sm:border-b-0 sm:border-r">
              <div className="text-[9px] font-bold uppercase tracking-[0.15em] text-[var(--portal-text-muted)]">
                Total revenue
              </div>

              <div className="mt-1 max-w-full text-sm font-black leading-tight break-words [overflow-wrap:anywhere] tabular-nums">
                {formatMoney(
                  totalRevenue,
                  data.restaurant
                    .currency
                )}
              </div>

              <div className="mt-0.5 text-[10px] text-[var(--portal-text-muted)]">
                {periodLabel}
              </div>
            </div>

            <div className="min-w-0 overflow-hidden p-4">
              <div className="text-[9px] font-bold uppercase tracking-[0.15em] text-[var(--portal-text-muted)]">
                Average order
              </div>

              <div className="mt-1 max-w-full text-sm font-black leading-tight break-words [overflow-wrap:anywhere] tabular-nums">
                {formatMoney(
                  averageOrder,
                  data.restaurant
                    .currency
                )}
              </div>

              <div className="mt-0.5 text-[10px] text-[var(--portal-text-muted)]">
                Across{' '}
                {formatNumber(
                  totalOrders
                )}{' '}
                orders
              </div>
            </div>
          </div>
        </section>

        {/* ------------------------------------------------------------------ */}
        {/* Performance breakdown table                                       */}
        {/* ------------------------------------------------------------------ */}

        <section className="min-w-0 overflow-hidden rounded-2xl border border-[var(--portal-border)] bg-[var(--portal-surface)]">
          <div className="flex flex-col gap-3 border-b border-[var(--portal-border)] p-5 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="flex items-center gap-2">
                <Trophy className="h-4 w-4 text-[var(--portal-accent)]" />

                <h2 className="text-sm font-black">
                  Top-performing periods
                </h2>
              </div>

              <p className="mt-1 text-[11px] text-[var(--portal-text-muted)]">
                Highest-revenue periods in
                the selected reporting
                range.
              </p>
            </div>

            <div className="rounded-full border border-[var(--portal-border)] px-2.5 py-1 text-[9px] font-bold uppercase tracking-wider text-[var(--portal-text-muted)]">
              Top 5
            </div>
          </div>

          {/* Desktop table */}
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full min-w-[700px] border-collapse">
              <thead>
                <tr className="border-b border-[var(--portal-border)]">
                  <th className="px-5 py-3 text-left text-[9px] font-bold uppercase tracking-[0.15em] text-[var(--portal-text-muted)]">
                    Period
                  </th>

                  <th className="px-5 py-3 text-right text-[9px] font-bold uppercase tracking-[0.15em] text-[var(--portal-text-muted)]">
                    Revenue
                  </th>

                  <th className="px-5 py-3 text-right text-[9px] font-bold uppercase tracking-[0.15em] text-[var(--portal-text-muted)]">
                    Orders
                  </th>

                  <th className="px-5 py-3 text-right text-[9px] font-bold uppercase tracking-[0.15em] text-[var(--portal-text-muted)]">
                    Avg order
                  </th>

                  <th className="px-5 py-3 text-right text-[9px] font-bold uppercase tracking-[0.15em] text-[var(--portal-text-muted)]">
                    Revenue share
                  </th>
                </tr>
              </thead>

              <tbody>
                {performanceRows.map(
                  (
                    row,
                    index
                  ) => (
                    <tr
                      key={
                        row.key
                      }
                      className="border-b border-[var(--portal-border)] last:border-b-0 transition hover:bg-[var(--portal-background)]"
                    >
                      <td className="px-5 py-4">
                        <div className="flex items-center gap-3">
                          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-[var(--portal-accent-soft)] text-[10px] font-black text-[var(--portal-accent)]">
                            {index +
                              1}
                          </div>

                          <div>
                            <div className="text-xs font-bold text-[var(--portal-text)]">
                              {
                                row.label
                              }
                            </div>

                            <div className="mt-0.5 text-[9px] text-[var(--portal-text-muted)]">
                              {
                                row.tooltipLabel
                              }
                            </div>
                          </div>
                        </div>
                      </td>

                      <td className="px-5 py-4 text-right">
                        <div className="text-xs font-black tabular-nums">
                          {formatMoney(
                            row.value,
                            data.restaurant
                              .currency
                          )}
                        </div>
                      </td>

                      <td className="px-5 py-4 text-right">
                        <div className="text-xs font-bold tabular-nums">
                          {formatNumber(
                            row.orders
                          )}
                        </div>
                      </td>

                      <td className="px-5 py-4 text-right">
                        <div className="text-xs font-bold tabular-nums">
                          {formatMoney(
                            row.average,
                            data.restaurant
                              .currency
                          )}
                        </div>
                      </td>

                      <td className="px-5 py-4 text-right">
                        <div className="text-xs font-bold tabular-nums">
                          {row.share.toFixed(
                            1
                          )}
                          %
                        </div>

                        <div className="mt-1 ml-auto h-1.5 w-20 overflow-hidden rounded-full bg-[var(--portal-border)]">
                          <div
                            className="h-full rounded-full bg-[var(--portal-accent)]"
                            style={{
                              width: `${Math.min(
                                row.share,
                                100
                              )}%`,
                            }}
                          />
                        </div>
                      </td>
                    </tr>
                  )
                )}
              </tbody>
            </table>
          </div>

          {/* Mobile cards */}
          <div className="divide-y divide-[var(--portal-border)] md:hidden">
            {performanceRows.map(
              (
                row,
                index
              ) => (
                <div
                  key={
                    row.key
                  }
                  className="min-w-0 overflow-hidden p-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex min-w-0 flex-1 items-center gap-3">
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--portal-accent-soft)] text-[10px] font-black text-[var(--portal-accent)]">
                        {index +
                          1}
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="truncate text-xs font-bold">
                          {
                            row.label
                          }
                        </div>

                        <div className="mt-0.5 truncate text-[9px] text-[var(--portal-text-muted)]">
                          {
                            row.tooltipLabel
                          }
                        </div>
                      </div>
                    </div>

                    <div className="min-w-0 max-w-full text-right">
                      <div className="max-w-full text-xs font-black leading-tight break-words [overflow-wrap:anywhere] tabular-nums">
                        {formatMoney(
                          row.value,
                          data.restaurant
                            .currency
                        )}
                      </div>

                      <div className="mt-0.5 text-[9px] text-[var(--portal-text-muted)]">
                        {row.share.toFixed(
                          1
                        )}
                        % of revenue
                      </div>
                    </div>
                  </div>

                  <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <div className="min-w-0 overflow-hidden rounded-xl border border-[var(--portal-border)] bg-[var(--portal-background)] p-3">
                      <div className="text-[9px] font-bold uppercase tracking-wider text-[var(--portal-text-muted)]">
                        Orders
                      </div>

                      <div className="mt-1 max-w-full text-sm font-black leading-tight break-words [overflow-wrap:anywhere] tabular-nums">
                        {formatNumber(
                          row.orders
                        )}
                      </div>
                    </div>

                    <div className="min-w-0 overflow-hidden rounded-xl border border-[var(--portal-border)] bg-[var(--portal-background)] p-3">
                      <div className="text-[9px] font-bold uppercase tracking-wider text-[var(--portal-text-muted)]">
                        Avg order
                      </div>

                      <div className="mt-1 max-w-full text-sm font-black leading-tight break-words [overflow-wrap:anywhere] tabular-nums">
                        {formatMoney(
                          row.average,
                          data.restaurant
                            .currency
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              )
            )}
          </div>

          {performanceRows.length ===
            0 && (
            <div className="p-8 text-center text-sm text-[var(--portal-text-muted)]">
              No performance data
              available for this
              period.
            </div>
          )}
        </section>

        {/* ------------------------------------------------------------------ */}
        {/* Operational summary                                                */}
        {/* ------------------------------------------------------------------ */}

        <section className="grid gap-4 lg:grid-cols-2">
          <div className="min-w-0 overflow-hidden rounded-2xl border border-[var(--portal-border)] bg-[var(--portal-surface)] p-5">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />

              <h2 className="text-sm font-black">
                Revenue quality
              </h2>
            </div>

            <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="min-w-0 overflow-hidden rounded-xl border border-[var(--portal-border)] bg-[var(--portal-background)] p-4">
                <div className="text-[9px] font-bold uppercase tracking-wider text-[var(--portal-text-muted)]">
                  Valid orders
                </div>

                <div className="mt-2 max-w-full text-[clamp(1.05rem,1.6vw,1.25rem)] font-black leading-tight break-words [overflow-wrap:anywhere] tabular-nums">
                  {formatNumber(
                    totalOrders
                  )}
                </div>
              </div>

              <div className="min-w-0 overflow-hidden rounded-xl border border-[var(--portal-border)] bg-[var(--portal-background)] p-4">
                <div className="text-[9px] font-bold uppercase tracking-wider text-[var(--portal-text-muted)]">
                  Revenue / order
                </div>

                <div className="mt-2 max-w-full text-[clamp(1.05rem,1.6vw,1.25rem)] font-black leading-tight break-words [overflow-wrap:anywhere] tabular-nums">
                  {formatMoney(
                    averageOrder,
                    data.restaurant
                      .currency
                  )}
                </div>
              </div>
            </div>
          </div>

          <div className="min-w-0 overflow-hidden rounded-2xl border border-[var(--portal-border)] bg-[var(--portal-surface)] p-5">
            <div className="flex items-center gap-2">
              <Clock3 className="h-4 w-4 shrink-0 text-[var(--portal-accent)]" />

              <h2 className="text-sm font-black">
                Reporting period
              </h2>
            </div>

            <div className="mt-5 min-w-0 overflow-hidden rounded-xl border border-[var(--portal-border)] bg-[var(--portal-background)] p-4">
              <div className="text-[9px] font-bold uppercase tracking-wider text-[var(--portal-text-muted)]">
                Current view
              </div>

              <div className="mt-2 max-w-full text-lg font-black leading-tight break-words [overflow-wrap:anywhere]">
                {periodLabel}
              </div>

              <div className="mt-1 text-[10px] text-[var(--portal-text-muted)]">
                {
                  chartData.length
                }{' '}
                reporting{' '}
                {chartData.length ===
                1
                  ? 'point'
                  : 'points'}{' '}
                displayed
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* -------------------------------------------------------------------- */}
      {/* Fullscreen chart overlay                                             */}
      {/* -------------------------------------------------------------------- */}

      {expanded && (
        <div className="fixed inset-0 z-[100] bg-black/70 p-3 backdrop-blur-md sm:p-5 lg:p-8">
          <div className="mx-auto flex h-full max-w-[1550px] flex-col overflow-hidden rounded-3xl border border-[var(--portal-border)] bg-[var(--portal-background)] shadow-2xl">
            {/* Overlay header */}
            <div className="flex shrink-0 flex-col gap-4 border-b border-[var(--portal-border)] p-5 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <div className="flex items-center gap-2">
                  <BarChart3 className="h-5 w-5 text-[var(--portal-accent)]" />

                  <h2 className="text-lg font-black">
                    Revenue performance
                  </h2>
                </div>

                <div className="mt-1 flex flex-wrap items-center gap-2 text-[10px] text-[var(--portal-text-muted)]">
                  <span>
                    {
                      data.restaurant
                        .name
                    }
                  </span>

                  <span>
                    •
                  </span>

                  <span>
                    {periodLabel}
                  </span>

                  <span>
                    •
                  </span>

                  <span>
                    Professional
                    detail view
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setExpanded(
                      false
                    )
                  }
                  className="inline-flex items-center gap-2 rounded-xl border border-[var(--portal-border)] bg-[var(--portal-surface)] px-3 py-2.5 text-xs font-bold text-[var(--portal-text-muted)] transition hover:border-[var(--portal-accent)] hover:text-[var(--portal-text)]"
                >
                  <Minimize2 className="h-4 w-4" />

                  Collapse
                </button>

                <button
                  type="button"
                  onClick={() =>
                    setExpanded(
                      false
                    )
                  }
                  aria-label="Close fullscreen chart"
                  className="flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--portal-border)] bg-[var(--portal-surface)] text-[var(--portal-text-muted)] transition hover:border-red-400/50 hover:text-red-400"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Overlay controls */}
            <div className="flex shrink-0 items-center justify-between border-b border-[var(--portal-border)] px-5 py-3">
              <div className="flex items-center gap-1 rounded-xl border border-[var(--portal-border)] bg-[var(--portal-surface)] p-1">
                {PERIODS.map(
                  (option) => (
                    <button
                      key={
                        option
                      }
                      type="button"
                      onClick={() =>
                        setPeriod(
                          option
                        )
                      }
                      className={`rounded-lg px-3 py-2 text-[10px] font-bold transition ${
                        period ===
                        option
                          ? 'bg-[var(--portal-accent)] text-white'
                          : 'text-[var(--portal-text-muted)] hover:text-[var(--portal-text)]'
                      }`}
                    >
                      {
                        option
                      }
                    </button>
                  )
                )}
              </div>

              <div className="hidden text-right sm:block">
                <div className="text-[9px] font-bold uppercase tracking-wider text-[var(--portal-text-muted)]">
                  Total
                </div>

                <div className="text-sm font-black tabular-nums">
                  {formatMoney(
                    totalRevenue,
                    data.restaurant
                      .currency
                  )}
                </div>
              </div>
            </div>

            {/* ---------------------------------------------------------------- */}
            {/* Overlay chart                                                    */}
            {/* ---------------------------------------------------------------- */}

            <div className="min-h-0 flex-1 overflow-hidden p-5 pb-10">
              {chartData.length >
              0 ? (
                renderChart(
                  true
                )
              ) : (
                <div className="flex h-full items-center justify-center text-sm text-[var(--portal-text-muted)]">
                  No sales data for
                  this period.
                </div>
              )}
            </div>

            {/* ---------------------------------------------------------------- */}
            {/* Overlay footer                                                   */}
            {/* ---------------------------------------------------------------- */}

            <div className="grid shrink-0 border-t border-[var(--portal-border)] bg-[var(--portal-surface)] sm:grid-cols-4">
              <div className="min-w-0 overflow-hidden border-b border-[var(--portal-border)] p-4 sm:border-b-0 sm:border-r">
                <div className="text-[9px] font-bold uppercase tracking-wider text-[var(--portal-text-muted)]">
                  Revenue
                </div>

                <div className="mt-1 max-w-full text-sm font-black leading-tight break-words [overflow-wrap:anywhere] tabular-nums">
                  {formatMoney(
                    totalRevenue,
                    data.restaurant
                      .currency
                  )}
                </div>
              </div>

              <div className="min-w-0 overflow-hidden border-b border-[var(--portal-border)] p-4 sm:border-b-0 sm:border-r">
                <div className="text-[9px] font-bold uppercase tracking-wider text-[var(--portal-text-muted)]">
                  Orders
                </div>

                <div className="mt-1 max-w-full text-sm font-black leading-tight break-words tabular-nums">
                  {formatNumber(
                    totalOrders
                  )}
                </div>
              </div>

              <div className="min-w-0 overflow-hidden border-b border-[var(--portal-border)] p-4 sm:border-b-0 sm:border-r">
                <div className="text-[9px] font-bold uppercase tracking-wider text-[var(--portal-text-muted)]">
                  Average order
                </div>

                <div className="mt-1 max-w-full text-sm font-black leading-tight break-words [overflow-wrap:anywhere] tabular-nums">
                  {formatMoney(
                    averageOrder,
                    data.restaurant
                      .currency
                  )}
                </div>
              </div>

              <div className="min-w-0 overflow-hidden p-4">
                <div className="text-[9px] font-bold uppercase tracking-wider text-[var(--portal-text-muted)]">
                  Peak
                </div>

                <div className="mt-1 text-sm font-black break-words">
                  {peakPoint
                    ? peakPoint.label
                    : '—'}
                </div>

                {peakPoint && (
                  <div className="text-[10px] break-words [overflow-wrap:anywhere] tabular-nums text-[var(--portal-text-muted)]">
                    {formatMoney(
                      peakPoint.value,
                      data.restaurant
                        .currency
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}