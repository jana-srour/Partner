'use client';

import {
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  CalendarDays,
  CheckCircle2,
  DollarSign,
  Percent,
  Tag,
  TrendingUp,
  Users,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';

import {
  formatReportMoney,
  getCurrentRestaurantId,
  getPeriodLabelText,
  getReportsDataForPeriod,
  type ReportsData,
} from '@/lib/reports/data';
import { computePromotionsAnalytics } from '@/lib/reports/analytics';

import { supabase } from '@/lib/supabase';
import ReportDateRangePicker from '@/components/report-date-range-picker';

type Period = '7d' | '30d' | '90d' | '12m' | 'custom';

const periods: { key: Period; label: string }[] = [
  { key: '7d', label: '7 days' },
  { key: '30d', label: '30 days' },
  { key: '90d', label: '90 days' },
  { key: '12m', label: '12 months' },
];

type PromotionRow = {
  id: string;
  name: string;
  type: string;
  usage: number;
  discount: number;
  revenue: number;
};

function formatMoney(
  value: number | null | undefined,
  currency: string | null | undefined,
) {
  return formatReportMoney(value, currency);
}

function formatNumber(value: number) {
  return new Intl.NumberFormat('en-US', {
    maximumFractionDigits: 1,
  }).format(value);
}

export default function PromotionsReportPage() {
  const [period, setPeriod] = useState<Period>('30d');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const [data, setData] = useState<ReportsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [currentTimestamp] = useState(() => Date.now());

  const loadReport = useCallback(async () => {
    if (period === 'custom' && (!customFrom || !customTo)) {
      return;
    }

    try {
      setLoading(true);
      setError(null);

      const { data: result } = await getReportsDataForPeriod(
        period,
        customFrom,
        customTo,
      );

      setData(result);
    } catch (err) {
      console.error('Promotions report loading failed:', err);

      setError(
        err instanceof Error
          ? err.message
          : 'Could not load promotions report.',
      );
    } finally {
      setLoading(false);
    }
  }, [period, customFrom, customTo]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadReport();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadReport]);

  /*
   * Realtime:
   *
   * IMPORTANT:
   * Every postgres_changes callback is added BEFORE subscribe().
   * This avoids:
   *
   * "cannot add postgres_changes callbacks ... after subscribe()"
   */
  useEffect(() => {
    let channel: ReturnType<typeof supabase.channel> | null = null;
    let cancelled = false;

    async function setupRealtime() {
      const restaurantId = await getCurrentRestaurantId();

      if (!restaurantId || cancelled) {
        return;
      }

      channel = supabase
        .channel(`promotions-report-${restaurantId}`)
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'orders',
            filter: `restaurant_id=eq.${restaurantId}`,
          },
          () => {
            void loadReport();
          },
        )
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'order_items',
          },
          () => {
            void loadReport();
          },
        )
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'discounts',
            filter: `restaurant_id=eq.${restaurantId}`,
          },
          () => {
            void loadReport();
          },
        )
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'menu_items',
            filter: `restaurant_id=eq.${restaurantId}`,
          },
          () => {
            void loadReport();
          },
        );

      /*
       * subscribe() MUST be the final step.
       */
      channel.subscribe();
    }

    void setupRealtime();

    return () => {
      cancelled = true;

      if (channel) {
        void supabase.removeChannel(channel);
      }
    };
  }, [loadReport]);

  const currency = data?.restaurant.currency || '$';

  const calculated = useMemo(() => {
    if (!data) {
      return {
        trackedOrders: 0,
        promotions: [] as PromotionRow[],
        activePromotions: 0,
        promotionOrders: 0,
        discountGiven: 0,
        promotionUsage: 0,
        promotedRevenue: 0,
        averageDiscount: 0,
        promotionShare: 0,
        trend: [
          { label: 'Mon', value: 0 },
          { label: 'Tue', value: 0 },
          { label: 'Wed', value: 0 },
          { label: 'Thu', value: 0 },
          { label: 'Fri', value: 0 },
          { label: 'Sat', value: 0 },
          { label: 'Sun', value: 0 },
        ],
        bestPromotion: null as PromotionRow | null,
        mostUsed: null as PromotionRow | null,
        largestDiscount: null as PromotionRow | null,
      };
    }

    const analytics = computePromotionsAnalytics(data, currentTimestamp);
    const promotionUsagePct = analytics.promotionUsageRate * 100;

    return {
      trackedOrders: analytics.trackedOrders,
      promotions: analytics.promotions.map((p) => ({
        id: p.id,
        name: p.name,
        type:
          p.discountTypeRaw === 'fixed' || p.discountTypeRaw === 'amount'
            ? `${formatMoney(p.discountValueRaw, data.restaurant.currency)} off`
            : p.type,
        usage: p.usage,
        discount: p.discount,
        revenue: p.revenue,
      })),
      activePromotions: analytics.activePromotions,
      promotionOrders: analytics.promotionOrders,
      discountGiven: analytics.discountGiven,
      promotionUsage: promotionUsagePct,
      promotedRevenue: analytics.promotedRevenue,
      averageDiscount: analytics.averageDiscount,
      promotionShare: promotionUsagePct,
      trend: analytics.trend.map((t) => ({ label: t.label, value: t.orders })),
      bestPromotion: analytics.bestPromotion,
      mostUsed: analytics.mostUsed,
      largestDiscount: analytics.largestDiscount,
    };
  }, [currentTimestamp, data]);

  const maxUsage = Math.max(
    ...calculated.trend.map((item) => item.value),
    1,
  );

  const periodLabel = getPeriodLabelText(period, customFrom, customTo);

  if (loading && !data) {
    return (
      <div
        className="flex min-h-[60vh] items-center justify-center px-6"
        style={{
          background: 'var(--portal-background)',
          color: 'var(--portal-text)',
        }}
      >
        <div className="text-center">
          <div
            className="mx-auto h-8 w-8 animate-spin rounded-full border-2 border-transparent"
            style={{
              borderTopColor: 'var(--portal-accent)',
            }}
          />

          <p
            className="mt-4 text-xs font-bold"
            style={{
              color: 'var(--portal-text-muted)',
            }}
          >
            Loading promotions report...
          </p>
        </div>
      </div>
    );
  }

  if (error && !data) {
    return (
      <div
        className="px-4 pb-8 sm:px-6 sm:pb-10 lg:px-8 lg:pb-12"
        style={{
          background: 'var(--portal-background)',
          color: 'var(--portal-text)',
        }}
      >
        <div className="mx-auto max-w-4xl">
          <div
            className="rounded-2xl border p-6"
            style={{
              background: 'var(--portal-surface)',
              borderColor: 'var(--portal-border)',
            }}
          >
            <div
              className="text-[10px] font-black uppercase tracking-[0.16em]"
              style={{
                color: 'var(--portal-accent)',
              }}
            >
              Promotions report
            </div>

            <h1 className="mt-2 text-xl font-black">
              Could not load report
            </h1>

            <p
              className="mt-2 text-sm"
              style={{
                color: 'var(--portal-text-muted)',
              }}
            >
              {error}
            </p>

            <button
              type="button"
              onClick={() => void loadReport()}
              className="mt-5 rounded-xl px-4 py-2.5 text-xs font-black"
              style={{
                background: 'var(--portal-accent)',
                color: '#ffffff',
              }}
            >
              Retry
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className="min-h-full px-4 pb-8 sm:px-6 sm:pb-10 lg:px-8 lg:pb-12"
      style={{
        background: 'var(--portal-background)',
        color: 'var(--portal-text)',
      }}
    >
      <div className="mx-auto max-w-7xl">
        {/* HEADER */}
        <section
          className="relative overflow-hidden rounded-3xl border p-6 sm:p-8"
          style={{
            background: 'var(--portal-surface)',
            borderColor: 'var(--portal-border)',
          }}
        >
          <div
            className="pointer-events-none absolute -right-24 -top-24 h-64 w-64 rounded-full blur-3xl"
            style={{
              background: 'var(--portal-accent-soft)',
            }}
          />

          <div className="relative flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
            <div>
              <div
                className="flex items-center gap-2 text-[10px] font-black uppercase tracking-[0.2em]"
                style={{
                  color: 'var(--portal-accent)',
                }}
              >
                <Tag className="h-3.5 w-3.5" />
                Promotion intelligence
              </div>

              <h2
                className="mt-3 text-3xl font-black tracking-tight sm:text-4xl"
                style={{
                  color: 'var(--portal-text)',
                }}
              >
                Promotions
              </h2>

              <p
                className="mt-3 max-w-2xl text-sm leading-6"
                style={{
                  color: 'var(--portal-text-muted)',
                }}
              >
                Measure how your promotions perform, how often customers use
                them, and how discounts affect your restaurant revenue.
              </p>
            </div>

          </div>
        </section>

        {/* FILTER BAR */}
        <section
          className="mt-5 flex flex-col gap-3 rounded-2xl border p-3 sm:flex-row sm:items-center sm:justify-between"
          style={{
            background: 'var(--portal-surface)',
            borderColor: 'var(--portal-border)',
          }}
        >
          <div className="flex items-center gap-2">
            <div
              className="flex h-9 w-9 items-center justify-center rounded-xl"
              style={{
                background: 'var(--portal-accent-soft)',
                color: 'var(--portal-accent)',
              }}
            >
              <CalendarDays className="h-4 w-4" />
            </div>

            <div>
              <div
                className="text-[10px] font-black uppercase tracking-[0.15em]"
                style={{
                  color: 'var(--portal-text-muted)',
                }}
              >
                Reporting period
              </div>

              <div
                className="text-xs font-bold"
                style={{
                  color: 'var(--portal-text)',
                }}
              >
                {periodLabel}
              </div>
            </div>
          </div>

          <div className="flex gap-1 overflow-x-auto">
            {periods.map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => setPeriod(item.key)}
                className="whitespace-nowrap rounded-lg px-3 py-2 text-[11px] font-black transition"
                style={{
                  background:
                    period === item.key
                      ? 'var(--portal-accent-soft)'
                      : 'transparent',
                  color:
                    period === item.key
                      ? 'var(--portal-accent)'
                      : 'var(--portal-text-muted)',
                }}
              >
                {item.label}
              </button>
            ))}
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

        {/* KPI CARDS */}
        <section className="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <KpiCard
            label="Active Promotions"
            value={String(calculated.activePromotions)}
            description="Currently active promotions"
            icon={Tag}
          />

          <KpiCard
            label="Promotion Orders"
            value={String(calculated.promotionOrders)}
            description="Orders using promotions"
            icon={CheckCircle2}
          />

          <KpiCard
            label="Discount Given"
            value={formatMoney(
              calculated.discountGiven,
              currency,
            )}
            description="Total promotional discount"
            icon={DollarSign}
          />

          <KpiCard
            label="Promotion Usage"
            value={`${calculated.promotionUsage.toFixed(1)}%`}
            description="Orders with a promotion"
            icon={Percent}
          />
        </section>

        {/* PROMOTION USAGE + IMPACT */}
        <section className="mt-6 grid gap-5 xl:grid-cols-[minmax(0,2fr)_minmax(320px,1fr)]">
          {/* USAGE TREND */}
          <div
            className="rounded-2xl border p-5 sm:p-6"
            style={{
              background: 'var(--portal-surface)',
              borderColor: 'var(--portal-border)',
            }}
          >
            <div className="flex items-start justify-between">
              <div>
                <div
                  className="text-[10px] font-black uppercase tracking-[0.16em]"
                  style={{
                    color: 'var(--portal-accent)',
                  }}
                >
                  Promotion activity
                </div>

                <h3
                  className="mt-1 text-lg font-black"
                  style={{
                    color: 'var(--portal-text)',
                  }}
                >
                  Promotion usage over time
                </h3>

                <p
                  className="mt-1 text-xs"
                  style={{
                    color: 'var(--portal-text-muted)',
                  }}
                >
                  Number of orders using a promotion.
                </p>
              </div>

              <div
                className="flex h-9 w-9 items-center justify-center rounded-xl"
                style={{
                  background: 'var(--portal-accent-soft)',
                  color: 'var(--portal-accent)',
                }}
              >
                <BarChart3 className="h-4 w-4" />
              </div>
            </div>

            <div className="mt-8">
              <div className="flex h-64 items-end gap-2 sm:gap-4">
                {calculated.trend.map((item) => {
                  const height =
                    item.value === 0
                      ? 3
                      : Math.max(
                          (item.value / maxUsage) * 100,
                          4,
                        );

                  return (
                    <div
                      key={item.label}
                      className="flex h-full flex-1 flex-col items-center justify-end"
                    >
                      <div
                        className="w-full max-w-12 rounded-t-lg transition"
                        style={{
                          height: `${height}%`,
                          background:
                            item.value === 0
                              ? 'var(--portal-border)'
                              : 'var(--portal-accent)',
                          opacity:
                            item.value === 0 ? 0.5 : 1,
                        }}
                      />

                      <div
                        className="mt-3 text-[10px] font-bold"
                        style={{
                          color: 'var(--portal-text-muted)',
                        }}
                      >
                        {item.label}
                      </div>

                      <div
                        className="mt-1 text-[9px] font-black"
                        style={{
                          color: 'var(--portal-text-muted)',
                        }}
                      >
                        {item.value}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div
                className="mt-5 rounded-xl border p-4"
                style={{
                  borderColor: 'var(--portal-border)',
                  background: 'var(--portal-background)',
                }}
              >
                <div className="flex items-center gap-2">
                  <BarChart3
                    className="h-4 w-4"
                    style={{
                      color: 'var(--portal-accent)',
                    }}
                  />

                  <span
                    className="text-xs font-bold"
                    style={{
                      color: 'var(--portal-text)',
                    }}
                  >
                    {calculated.promotionOrders > 0
                      ? `${calculated.promotionOrders} order${calculated.promotionOrders === 1 ? '' : 's'} used promotions during this period.`
                      : 'No promotion usage recorded during this period.'}
                  </span>
                </div>

                <p
                  className="mt-1 text-[11px] leading-5"
                  style={{
                    color: 'var(--portal-text-muted)',
                  }}
                >
                  Usage is calculated from actual orders and order
                  items in Supabase.
                </p>
              </div>
            </div>
          </div>

          {/* PROMOTION IMPACT */}
          <div
            className="rounded-2xl border p-5 sm:p-6"
            style={{
              background: 'var(--portal-surface)',
              borderColor: 'var(--portal-border)',
            }}
          >
            <div
              className="text-[10px] font-black uppercase tracking-[0.16em]"
              style={{
                color: 'var(--portal-accent)',
              }}
            >
              Financial impact
            </div>

            <h3
              className="mt-1 text-lg font-black"
              style={{
                color: 'var(--portal-text)',
              }}
            >
              Promotion economics
            </h3>

            <div className="mt-6 space-y-3">
              <ImpactRow
                label="Discount given"
                value={formatMoney(
                  calculated.discountGiven,
                  currency,
                )}
                description="Total discount value"
              />

              <ImpactRow
                label="Revenue from promoted orders"
                value={formatMoney(
                  calculated.promotedRevenue,
                  currency,
                )}
                description="Revenue after estimated promotional discount"
              />

              <ImpactRow
                label="Average discount"
                value={formatMoney(
                  calculated.averageDiscount,
                  currency,
                )}
                description="Average discount per promoted order"
              />

              <ImpactRow
                label="Promotion share"
                value={`${calculated.promotionShare.toFixed(1)}%`}
                description="Orders using promotions"
              />
            </div>
          </div>
        </section>

        {/* PROMOTION TABLE */}
        <section
          className="mt-5 rounded-2xl border p-5 sm:p-6"
          style={{
            background: 'var(--portal-surface)',
            borderColor: 'var(--portal-border)',
          }}
        >
          <div className="flex items-start justify-between gap-4">
            <div>
              <div
                className="text-[10px] font-black uppercase tracking-[0.16em]"
                style={{
                  color: 'var(--portal-accent)',
                }}
              >
                Promotion performance
              </div>

              <h3
                className="mt-1 text-lg font-black"
                style={{
                  color: 'var(--portal-text)',
                }}
              >
                Promotion breakdown
              </h3>

              <p
                className="mt-1 text-xs"
                style={{
                  color: 'var(--portal-text-muted)',
                }}
              >
                Compare individual promotions by usage, discount
                and revenue.
              </p>
            </div>

            <div
              className="hidden h-9 w-9 items-center justify-center rounded-xl sm:flex"
              style={{
                background: 'var(--portal-accent-soft)',
                color: 'var(--portal-accent)',
              }}
            >
              <Tag className="h-4 w-4" />
            </div>
          </div>

          <div className="mt-6 overflow-x-auto">
            <table className="w-full min-w-[720px]">
              <thead>
                <tr
                  className="border-b"
                  style={{
                    borderColor: 'var(--portal-border)',
                  }}
                >
                  <th
                    className="pb-3 text-left text-[10px] font-black uppercase tracking-[0.14em]"
                    style={{
                      color: 'var(--portal-text-muted)',
                    }}
                  >
                    Promotion
                  </th>

                  <th
                    className="pb-3 text-left text-[10px] font-black uppercase tracking-[0.14em]"
                    style={{
                      color: 'var(--portal-text-muted)',
                    }}
                  >
                    Type
                  </th>

                  <th
                    className="pb-3 text-right text-[10px] font-black uppercase tracking-[0.14em]"
                    style={{
                      color: 'var(--portal-text-muted)',
                    }}
                  >
                    Usage
                  </th>

                  <th
                    className="pb-3 text-right text-[10px] font-black uppercase tracking-[0.14em]"
                    style={{
                      color: 'var(--portal-text-muted)',
                    }}
                  >
                    Discount
                  </th>

                  <th
                    className="pb-3 text-right text-[10px] font-black uppercase tracking-[0.14em]"
                    style={{
                      color: 'var(--portal-text-muted)',
                    }}
                  >
                    Revenue
                  </th>
                </tr>
              </thead>

              <tbody>
                {calculated.promotions.length === 0 ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="py-10 text-center"
                    >
                      <Tag
                        className="mx-auto h-7 w-7"
                        style={{
                          color: 'var(--portal-text-muted)',
                        }}
                      />

                      <p
                        className="mt-3 text-xs font-black"
                        style={{
                          color: 'var(--portal-text)',
                        }}
                      >
                        No promotions found
                      </p>

                      <p
                        className="mt-1 text-[10px]"
                        style={{
                          color: 'var(--portal-text-muted)',
                        }}
                      >
                        Promotions created in Pricing &
                        Promotions will appear here.
                      </p>
                    </td>
                  </tr>
                ) : (
                  calculated.promotions.map(
                    (promotion, index) => (
                      <tr
                        key={promotion.id}
                        className="border-b last:border-0"
                        style={{
                          borderColor:
                            'var(--portal-border)',
                        }}
                      >
                        <td className="py-4">
                          <div className="flex items-center gap-3">
                            <div
                              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg"
                              style={{
                                background:
                                  index === 0
                                    ? 'var(--portal-accent-soft)'
                                    : 'var(--portal-background)',
                                color:
                                  index === 0
                                    ? 'var(--portal-accent)'
                                    : 'var(--portal-text-muted)',
                              }}
                            >
                              <Tag className="h-3.5 w-3.5" />
                            </div>

                            <div>
                              <div
                                className="text-xs font-bold"
                                style={{
                                  color:
                                    'var(--portal-text)',
                                }}
                              >
                                {promotion.name}
                              </div>

                              <div
                                className="mt-0.5 text-[10px]"
                                style={{
                                  color:
                                    'var(--portal-text-muted)',
                                }}
                              >
                                Promotion
                              </div>
                            </div>
                          </div>
                        </td>

                        <td
                          className="py-4 text-xs"
                          style={{
                            color:
                              'var(--portal-text-muted)',
                          }}
                        >
                          {promotion.type}
                        </td>

                        <td
                          className="py-4 text-right text-xs font-black"
                          style={{
                            color: 'var(--portal-text)',
                          }}
                        >
                          {promotion.usage}
                        </td>

                        <td
                          className="py-4 text-right text-xs font-black"
                          style={{
                            color: 'var(--portal-text)',
                          }}
                        >
                          {formatMoney(
                            promotion.discount,
                            currency,
                          )}
                        </td>

                        <td
                          className="py-4 text-right text-xs font-black"
                          style={{
                            color: 'var(--portal-text)',
                          }}
                        >
                          {formatMoney(
                            promotion.revenue,
                            currency,
                          )}
                        </td>
                      </tr>
                    ),
                  )
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* PROMOTION INSIGHTS */}
        <section className="mt-5 grid gap-5 md:grid-cols-2 xl:grid-cols-4">
          <InsightCard
            icon={TrendingUp}
            title="Best promotion"
            value={
              calculated.bestPromotion
                ? calculated.bestPromotion.name
                : '—'
            }
            description={
              calculated.bestPromotion
                ? `${formatMoney(
                    calculated.bestPromotion.revenue,
                    currency,
                  )} revenue generated.`
                : 'Highest-performing promotion by revenue.'
            }
            positive
          />

          <InsightCard
            icon={Users}
            title="Most used"
            value={
              calculated.mostUsed
                ? calculated.mostUsed.name
                : '—'
            }
            description={
              calculated.mostUsed
                ? `${calculated.mostUsed.usage} promoted order item${calculated.mostUsed.usage === 1 ? '' : 's'}.`
                : 'Promotion with the highest usage.'
            }
            positive
          />

          <InsightCard
            icon={DollarSign}
            title="Largest discount"
            value={
              calculated.largestDiscount
                ? formatMoney(
                    calculated.largestDiscount.discount,
                    currency,
                  )
                : '—'
            }
            description={
              calculated.largestDiscount
                ? calculated.largestDiscount.name
                : 'Promotion giving the highest total discount.'
            }
            positive={false}
          />

          <InsightCard
            icon={Percent}
            title="Conversion impact"
            value={`${calculated.promotionShare.toFixed(1)}%`}
            description={`${formatNumber(calculated.promotionOrders)} of ${formatNumber(calculated.trackedOrders)} non-cancelled orders used a promotion.`}
            positive
          />
        </section>

        {/* RECOMMENDATION */}
        <section
          className="mt-5 rounded-2xl border p-5 sm:p-6"
          style={{
            background: 'var(--portal-surface)',
            borderColor: 'var(--portal-border)',
          }}
        >
          <div className="flex items-start gap-3">
            <div
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
              style={{
                background: 'var(--portal-accent-soft)',
                color: 'var(--portal-accent)',
              }}
            >
              <Tag className="h-5 w-5" />
            </div>

            <div>
              <div
                className="text-[10px] font-black uppercase tracking-[0.16em]"
                style={{
                  color: 'var(--portal-accent)',
                }}
              >
                Promotion insight
              </div>

              <h3
                className="mt-1 text-lg font-black"
                style={{
                  color: 'var(--portal-text)',
                }}
              >
                {calculated.bestPromotion
                  ? `${calculated.bestPromotion.name} is currently your strongest promotion.`
                  : 'Measure discounts by what they generate'}
              </h3>

              <p
                className="mt-2 max-w-3xl text-xs leading-5"
                style={{
                  color: 'var(--portal-text-muted)',
                }}
              >
                {calculated.bestPromotion
                  ? `This promotion generated ${formatMoney(
                      calculated.bestPromotion.revenue,
                      currency,
                    )} in attributed revenue during the selected period. Use the promotion breakdown to compare its usage and discount cost against your other offers.`
                  : 'A promotion should not only be measured by how many times it was used. Partner compares promotion usage, discount cost and resulting revenue to help identify which offers are actually valuable.'}
              </p>
            </div>
          </div>
        </section>

        {/* DATA STATUS */}
        <div
          className="mt-5 rounded-xl border border-dashed p-4 text-center"
          style={{
            borderColor: 'var(--portal-border)',
          }}
        >
          <p
            className="text-[10px] font-black uppercase tracking-[0.16em]"
            style={{
              color: 'var(--portal-text-muted)',
            }}
          >
            Promotions report
          </p>

          <p
            className="mt-1 text-xs"
            style={{
              color: 'var(--portal-text-muted)',
            }}
          >
            Connected to your Supabase promotions, orders, order
            items and menu data. Changes are refreshed automatically.
          </p>

          {loading && (
            <p
              className="mt-2 text-[10px] font-bold"
              style={{
                color: 'var(--portal-accent)',
              }}
            >
              Updating report...
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

function KpiCard({
  label,
  value,
  description,
  icon: Icon,
}: {
  label: string;
  value: string;
  description: string;
  icon: React.ElementType;
}) {
  return (
    <div
      className="min-w-0 overflow-hidden rounded-2xl border p-5"
      style={{
        background: 'var(--portal-surface)',
        borderColor: 'var(--portal-border)',
      }}
    >
      <div className="flex items-center justify-between gap-2">
        <span
          className="min-w-0 text-[10px] font-black uppercase tracking-[0.16em]"
          style={{
            color: 'var(--portal-text-muted)',
          }}
        >
          {label}
        </span>

        <div
          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg"
          style={{
            background: 'var(--portal-accent-soft)',
            color: 'var(--portal-accent)',
          }}
        >
          <Icon className="h-4 w-4" />
        </div>
      </div>

      <div
        className="mt-4 max-w-full text-[clamp(1.05rem,1.55vw,1.4rem)] font-black leading-tight break-words [overflow-wrap:anywhere] tabular-nums"
        style={{
          color: 'var(--portal-text)',
        }}
      >
        {value}
      </div>

      <div
        className="mt-1 text-[10px]"
        style={{
          color: 'var(--portal-text-muted)',
        }}
      >
        {description}
      </div>
    </div>
  );
}

function ImpactRow({
  label,
  value,
  description,
}: {
  label: string;
  value: string;
  description: string;
}) {
  return (
    <div
      className="min-w-0 overflow-hidden rounded-xl border p-4"
      style={{
        borderColor: 'var(--portal-border)',
        background: 'var(--portal-background)',
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-3 min-w-0">
        <div className="min-w-0 flex-1">
          <div
            className="text-xs font-bold"
            style={{
              color: 'var(--portal-text)',
            }}
          >
            {label}
          </div>

          <div
            className="mt-1 text-[10px]"
            style={{
              color: 'var(--portal-text-muted)',
            }}
          >
            {description}
          </div>
        </div>

        <div
          className="min-w-0 max-w-full ml-auto text-right text-sm font-black leading-tight break-words [overflow-wrap:anywhere] tabular-nums"
          style={{
            color: 'var(--portal-text)',
          }}
        >
          {value}
        </div>
      </div>
    </div>
  );
}

function InsightCard({
  icon: Icon,
  title,
  value,
  description,
  positive,
}: {
  icon: React.ElementType;
  title: string;
  value: string;
  description: string;
  positive: boolean;
}) {
  return (
    <div
      className="min-w-0 overflow-hidden rounded-2xl border p-5"
      style={{
        background: 'var(--portal-surface)',
        borderColor: 'var(--portal-border)',
      }}
    >
      <div className="flex items-start justify-between gap-2">
        <div
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
          style={{
            background: 'var(--portal-accent-soft)',
            color: 'var(--portal-accent)',
          }}
        >
          <Icon className="h-5 w-5" />
        </div>

        {positive ? (
          <ArrowUpRight
            className="h-4 w-4 shrink-0"
            style={{
              color: 'var(--portal-accent)',
            }}
          />
        ) : (
          <ArrowDownRight
            className="h-4 w-4 shrink-0"
            style={{
              color: 'var(--portal-text-muted)',
            }}
          />
        )}
      </div>

      <div
        className="mt-5 text-[10px] font-black uppercase tracking-[0.15em]"
        style={{
          color: 'var(--portal-text-muted)',
        }}
      >
        {title}
      </div>

      <div
        className="mt-2 max-w-full text-[clamp(1.05rem,1.5vw,1.25rem)] font-black leading-tight break-words [overflow-wrap:anywhere] tabular-nums"
        style={{
          color: 'var(--portal-text)',
        }}
      >
        {value}
      </div>

      <p
        className="mt-2 text-[11px] leading-5"
        style={{
          color: 'var(--portal-text-muted)',
        }}
      >
        {description}
      </p>
    </div>
  );
}