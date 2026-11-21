'use client';

import { useEffect, useState } from 'react';
import {
  Check,
  CreditCard,
  ExternalLink,
  ShieldCheck,
  X,
} from 'lucide-react';
import { initializePaddle } from '@paddle/paddle-js';
import { supabase } from '@/lib/supabase';
import {
  TRIAL_DAYS,
  billingFeatureLabels,
  billingPlans,
  formatTeamMemberAllowance,
  type BillingFeature,
  type BillingPlan,
  type SubscriptionStatus,
} from '@/lib/billing/plans';

type Subscription = {
  plan_code: BillingPlan;
  status: SubscriptionStatus;
  trial_ends_at: string;
  billing_interval: 'monthly' | 'yearly' | null;
};

type BillingInterval = 'monthly' | 'yearly';

const planOrder: BillingPlan[] = [
  'starter',
  'pro',
  'enterprise',
];

export default function BillingPage() {
  const [subscription, setSubscription] =
    useState<Subscription | null>(null);

  const [loading, setLoading] = useState(true);
  const [portalLoading, setPortalLoading] = useState(false);
  const [trialDaysLeft, setTrialDaysLeft] = useState(0);

  const [billingInterval, setBillingInterval] =
    useState<BillingInterval>('monthly');

  const [pendingPlan, setPendingPlan] =
    useState<BillingPlan | null>(null);

  const [pendingBillingInterval, setPendingBillingInterval] =
    useState<BillingInterval | null>(null);

  const [billingError, setBillingError] = useState<string | null>(null);

  useEffect(() => {
    let channel:
      | ReturnType<typeof supabase.channel>
      | null = null;

    const loadSubscription = async () => {
      const { data: auth } =
        await supabase.auth.getUser();

      if (!auth.user) {
        setLoading(false);
        return;
      }

      const { data: membership, error: membershipError } =
        await supabase
          .from('restaurant_members')
          .select('restaurant_id')
          .eq('user_id', auth.user.id)
          .limit(1)
          .maybeSingle();

      if (membershipError) {
        console.error(
          'Membership load error:',
          membershipError
        );
      }

      if (!membership?.restaurant_id) {
        setLoading(false);
        return;
      }

      const restaurantId = membership.restaurant_id;

      const updateSubscriptionState = (
        data: Subscription | null
      ) => {
        setSubscription(data);

        if (data?.status === 'trialing') {
          setTrialDaysLeft(
            Math.max(
              0,
              Math.ceil(
                (new Date(
                  data.trial_ends_at
                ).getTime() -
                  Date.now()) /
                  86400000
              )
            )
          );
        } else {
          setTrialDaysLeft(0);
        }

        setLoading(false);
      };

      /*
      * Load the current subscription first.
      */
      const {
        data,
        error: subscriptionError,
      } = await supabase
        .from('restaurant_subscriptions')
        .select(
          'plan_code, status, trial_ends_at, billing_interval'
        )
        .eq('restaurant_id', restaurantId)
        .maybeSingle();

      if (subscriptionError) {
        console.error(
          'Subscription load error:',
          subscriptionError
        );
      }

      updateSubscriptionState(
        data as Subscription | null
      );

      /*
      * Remove any existing channel using this name.
      *
      * This prevents React Strict Mode / hot reload from
      * leaving an already-subscribed channel behind.
      */
      const channelName =
        `billing-subscription-${restaurantId}`;

      const existingChannel =
        supabase.getChannels().find(
          (existing) =>
            existing.topic ===
            `realtime:${channelName}`
        );

      if (existingChannel) {
        await supabase.removeChannel(
          existingChannel
        );
      }

      /*
      * Create a completely fresh channel.
      */
      channel =
        supabase.channel(channelName);

      /*
      * IMPORTANT:
      * Register the postgres_changes listener BEFORE
      * subscribe() is ever called.
      */
      channel.on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'restaurant_subscriptions',
          filter:
            `restaurant_id=eq.${restaurantId}`,
        },
        (payload) => {
          if (
            payload.eventType === 'DELETE'
          ) {
            updateSubscriptionState(null);
            return;
          }

          updateSubscriptionState(
            payload.new as Subscription
          );
        }
      );

      /*
      * Subscribe only after the callback is registered.
      */
      channel.subscribe((status) => {
        console.log(
          'Billing subscription realtime status:',
          status
        );
      });
    };

    loadSubscription();

    return () => {
      if (channel) {
        supabase.removeChannel(channel);
        channel = null;
      }
    };
  }, []);

  const startCheckout = async (
    plan: BillingPlan
  ) => {
    setPendingPlan(plan);
    setPendingBillingInterval(billingInterval);
  };

  const confirmCheckout = async () => {
    if (!pendingPlan || !pendingBillingInterval) {
      return;
    }

    const plan = pendingPlan;
    const checkoutInterval = pendingBillingInterval;

    setPendingPlan(null);
    setPendingBillingInterval(null);
    setBillingError(null);

    try {
      setLoading(true);

      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (!session?.access_token) {
        throw new Error(
          'You must be logged in to continue.'
        );
      }

      const response = await fetch(
        '/api/paddle/create-checkout-session',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${session.access_token}`,
          },
          body: JSON.stringify({
            plan,
            billingCycle: checkoutInterval,
          }),
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data.error ||
            'Unable to start checkout.'
        );
      }

      if (!data.transactionId) {
        throw new Error(
          'Paddle Checkout transaction was not returned.'
        );
      }

      if (!data.clientToken) {
        throw new Error(
          'Paddle Checkout client token is not configured.'
        );
      }

      const paddle =
        await initializePaddle({
          environment: data.environment === 'production'
            ? 'production'
            : 'sandbox',
          token: data.clientToken,
          eventCallback: (event) => {
            if (event.name?.includes('error')) {
              console.error(
                'Paddle Checkout event error:',
                event
              );
            }
          },
        });

      if (!paddle) {
        throw new Error(
          'Unable to initialize Paddle Checkout.'
        );
      }

      paddle.Checkout.open({
        transactionId: data.transactionId,
        settings: {
          allowLogout: false,
          theme: 'light',
        },
      });

      setLoading(false);
    } catch (error) {
      console.error(
        'Paddle Checkout error:',
        error
      );

      setBillingError(
        error instanceof Error
          ? error.message
          : 'Unable to start Paddle Checkout.'
      );

      setLoading(false);
    }
  };

  const openBillingPortal = async () => {
    try {
      setBillingError(null);
      setPortalLoading(true);

      const {
        data: { session },
      } = await supabase.auth.getSession();

      if (!session?.access_token) {
        throw new Error(
          'You must be logged in to continue.'
        );
      }

      const response = await fetch(
        '/api/paddle/create-portal-session',
        {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${session.access_token}`,
          },
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data.error ||
            'Unable to open billing management.'
        );
      }

      if (!data.url) {
        throw new Error(
          'Paddle billing portal URL was not returned.'
        );
      }

      window.location.href = data.url;
    } catch (error) {
      console.error(
        'Paddle billing portal error:',
        error
      );

      setBillingError(
        error instanceof Error
          ? error.message
          : 'Unable to open billing management.'
      );

      setPortalLoading(false);
    }
  };

  const hasActiveSubscription =
    subscription?.status === 'active';

  const pendingPlanDetails = pendingPlan
    ? billingPlans[pendingPlan]
    : null;

  const pendingPrice = pendingPlanDetails && pendingBillingInterval
    ? pendingBillingInterval === 'monthly'
      ? pendingPlanDetails.monthlyPrice
      : pendingPlanDetails.yearlyPrice
    : null;

  const pendingCurrentPrice =
    subscription?.status === 'active' &&
    subscription.billing_interval === pendingBillingInterval
      ? pendingBillingInterval === 'monthly'
        ? billingPlans[subscription.plan_code].monthlyPrice
        : billingPlans[subscription.plan_code].yearlyPrice
      : null;

  const pendingUpgradeDifference =
    pendingPrice !== null &&
    pendingCurrentPrice !== null &&
    pendingPlan !== subscription?.plan_code &&
    pendingPrice > pendingCurrentPrice
      ? pendingPrice - pendingCurrentPrice
      : null;

  const pendingCheckoutAmount =
    pendingPrice !== null
      ? pendingPrice - (pendingUpgradeDifference || 0)
      : null;

  return (
    <main
      className="min-h-screen px-5 py-8 sm:px-8 lg:px-12 lg:py-12"
      style={{
        background: 'var(--portal-background)',
        color: 'var(--portal-text)',
      }}
    >
      <div className="mx-auto max-w-6xl">
        <header
          className="mb-8 rounded-[28px] border p-6 shadow-sm sm:p-8"
          style={{
            background: 'var(--portal-surface)',
            borderColor: 'var(--portal-border)',
          }}
        >
          <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <div
                className="mb-3 flex items-center gap-2 text-[10px] font-black uppercase tracking-[0.2em]"
                style={{
                  color: 'var(--portal-accent)',
                }}
              >
                <CreditCard className="h-4 w-4" />
                Billing & plans
              </div>

              <h1 className="text-3xl font-black tracking-tight sm:text-4xl">
                Choose the right operating level.
              </h1>

              <p
                className="mt-3 max-w-2xl text-sm leading-7"
                style={{
                  color: 'var(--portal-muted)',
                }}
              >
                Every new restaurant starts with {TRIAL_DAYS} days
                of free full access. After the trial,
                choose a plan to keep the features your
                team needs.
              </p>
            </div>

            <div className="flex flex-col items-stretch gap-3 sm:items-end">
              <div
                className="rounded-2xl border px-4 py-3 text-sm"
                style={{
                  borderColor: 'var(--portal-border)',
                  background: 'var(--portal-background)',
                }}
              >
                {loading
                  ? 'Loading subscription...'
                  : subscription?.status ===
                      'trialing'
                    ? trialDaysLeft > 0
                      ? `${trialDaysLeft} trial days left`
                      : 'Trial expired'
                    : subscription?.status ===
                        'active'
                      ? `${billingPlans[subscription.plan_code].name} plan`
                      : subscription
                        ? 'Subscription requires attention'
                        : 'No plan selected'}
              </div>

              {hasActiveSubscription && (
                <button
                  type="button"
                  onClick={openBillingPortal}
                  disabled={portalLoading}
                  className="inline-flex items-center justify-center gap-2 rounded-2xl border px-4 py-3 text-xs font-black uppercase tracking-[0.1em] transition hover:opacity-80 disabled:cursor-not-allowed disabled:opacity-60"
                  style={{
                    borderColor: 'var(--portal-border)',
                    background: 'var(--portal-surface)',
                    color: 'var(--portal-text)',
                  }}
                >
                  <ExternalLink className="h-4 w-4" />

                  {portalLoading
                    ? 'Opening...'
                    : 'Manage billing'}
                </button>
              )}
            </div>
          </div>
        </header>

        {billingError && (
          <div
            className="mb-6 flex items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-sm font-semibold"
            style={{
              borderColor: 'rgba(239,68,68,0.35)',
              background: 'rgba(239,68,68,0.08)',
              color: '#DC2626',
            }}
          >
            <span>{billingError}</span>
            <button
              type="button"
              onClick={() => setBillingError(null)}
              className="rounded-lg p-1 hover:bg-black/5"
              aria-label="Dismiss billing error"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        <div className="mb-6 flex justify-center">
          <div
            className="inline-flex rounded-2xl border p-1"
            style={{
              background: 'var(--portal-surface)',
              borderColor: 'var(--portal-border)',
            }}
          >
            <button
              type="button"
              onClick={() =>
                setBillingInterval('monthly')
              }
              className="rounded-xl px-5 py-2.5 text-xs font-black uppercase tracking-[0.1em] transition"
              style={{
                background:
                  billingInterval === 'monthly'
                    ? 'var(--portal-accent)'
                    : 'transparent',
                color:
                  billingInterval === 'monthly'
                    ? '#fff'
                    : 'var(--portal-muted)',
              }}
            >
              Monthly
            </button>

            <button
              type="button"
              onClick={() =>
                setBillingInterval('yearly')
              }
              className="rounded-xl px-5 py-2.5 text-xs font-black uppercase tracking-[0.1em] transition"
              style={{
                background:
                  billingInterval === 'yearly'
                    ? 'var(--portal-accent)'
                    : 'transparent',
                color:
                  billingInterval === 'yearly'
                    ? '#fff'
                    : 'var(--portal-muted)',
              }}
            >
              Yearly
            </button>
          </div>
        </div>

        <div className="mb-6 grid gap-5 lg:grid-cols-3">
          {planOrder.map((plan) => {
            const details = billingPlans[plan];

            const current =
              subscription?.plan_code === plan &&
              subscription?.billing_interval ===
                billingInterval &&
              subscription?.status === 'active';

            const samePlanDifferentInterval =
              subscription?.plan_code === plan &&
              subscription?.billing_interval !==
                billingInterval &&
              subscription?.status === 'active';

            return (
              <section
                key={plan}
                className="flex flex-col rounded-[28px] border p-6 shadow-sm"
                style={{
                  background:
                    'var(--portal-surface)',
                  borderColor: current
                    ? 'var(--portal-accent)'
                    : 'var(--portal-border)',
                }}
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p
                      className="text-[10px] font-black uppercase tracking-[0.18em]"
                      style={{
                        color:
                          'var(--portal-accent)',
                      }}
                    >
                      {details.name}
                    </p>

                    <h2 className="mt-2 text-3xl font-black">
                      $
                      {billingInterval ===
                      'monthly'
                        ? details.monthlyPrice
                        : details.yearlyPrice}

                      <span
                        className="text-sm font-semibold"
                        style={{
                          color:
                            'var(--portal-muted)',
                        }}
                      >
                        {billingInterval ===
                        'monthly'
                          ? ' / mo'
                          : ' / year'}
                      </span>
                    </h2>
                  </div>

                  {current && (
                    <span
                      className="rounded-full px-3 py-1 text-[9px] font-black uppercase"
                      style={{
                        background:
                          'var(--portal-accent-soft)',
                        color:
                          'var(--portal-accent)',
                      }}
                    >
                      Current
                    </span>
                  )}
                </div>

                <p
                  className="mt-4 min-h-12 text-sm leading-6"
                  style={{
                    color:
                      'var(--portal-muted)',
                  }}
                >
                  {details.description}
                </p>

                <div
                  className="mt-5 rounded-2xl border p-4 text-sm"
                  style={{
                    background:
                      'var(--portal-background)',
                    borderColor:
                      'var(--portal-border)',
                  }}
                >
                  <p className="font-black">
                    {billingInterval ===
                    'monthly'
                      ? `$${details.yearlyPrice} / year if billed annually`
                      : `${details.effectiveMonthlyRate} effective monthly`}
                  </p>

                  <p
                    className="mt-1 text-xs"
                    style={{
                      color:
                        'var(--portal-muted)',
                    }}
                  >
                    {details.discount}
                  </p>
                </div>

                <div
                  className="mt-4 rounded-xl border px-3.5 py-2.5 text-xs font-bold"
                  style={{
                    borderColor: 'var(--portal-border)',
                    background: 'var(--portal-accent-soft)',
                    color: 'var(--portal-accent)',
                  }}
                >
                  {formatTeamMemberAllowance(details.teamMemberLimit)}
                </div>

                <ul className="mt-6 flex-1 space-y-3 text-sm">
                  {details.features.map(
                    (feature) => (
                      <li
                        key={feature}
                        className="flex items-center gap-2"
                      >
                        <Check
                          className="h-4 w-4"
                          style={{
                            color:
                              'var(--portal-accent)',
                          }}
                        />
                        {billingFeatureLabels[
                          feature as BillingFeature
                        ]}
                      </li>
                    )
                  )}
                </ul>

                <button
                  type="button"
                  onClick={() =>
                    startCheckout(plan)
                  }
                  disabled={current || loading}
                  className="mt-7 inline-flex items-center justify-center gap-2 rounded-2xl px-4 py-3 text-xs font-black uppercase tracking-[0.12em] text-white transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
                  style={{
                    background:
                      'var(--portal-accent)',
                  }}
                >
                  <CreditCard className="h-4 w-4" />

                  {current
                    ? 'Current plan'
                    : samePlanDifferentInterval
                      ? 'Change billing'
                      : 'Choose plan'}
                </button>
              </section>
            );
          })}
        </div>

        <div
          className="mb-4 rounded-2xl border p-4 text-xs leading-6"
          style={{
            background:
              'var(--portal-surface)',
            borderColor:
              'var(--portal-border)',
            color:
              'var(--portal-muted)',
          }}
        >
          <p
            className="font-black"
            style={{
              color: 'var(--portal-text)',
            }}
          >
            Subscription renewal, cancellation & refunds
          </p>

          <p className="mt-1">
            Each purchase covers one monthly or yearly billing
            period. It does not renew automatically. Paddle
            Checkout shows the final price, taxes, and transaction
            fees before you pay.
          </p>

          <p className="mt-2">
            You can manage billing through
            <span
              className="font-bold"
              style={{
                color: 'var(--portal-text)',
              }}
            >
              {' '}Manage billing
            </span>
              . Your access remains available through the paid
              period, then the account is locked until you manually
              renew a plan.
          </p>

          <p className="mt-2">
            <span
              className="font-bold"
              style={{
                color: 'var(--portal-text)',
              }}
            >
              Subscriptions are non-refundable.
            </span>{' '}
            No refunds or credits are provided for unused time
            remaining after cancellation.
          </p>
        </div>

        <div
          className="flex items-center gap-3 rounded-2xl border p-4 text-xs"
          style={{
            background:
              'var(--portal-surface)',
            borderColor:
              'var(--portal-border)',
            color:
              'var(--portal-muted)',
          }}
        >
          <ShieldCheck
            className="h-5 w-5 shrink-0"
            style={{
              color: 'var(--portal-accent)',
            }}
          />

          Payments are securely processed through
          Paddle. Your subscription and billing status
          are automatically updated after payment.
        </div>
      </div>

      {pendingPlanDetails && pendingBillingInterval && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#202534]/45 px-5 py-8 backdrop-blur-sm"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              setPendingPlan(null);
              setPendingBillingInterval(null);
            }
          }}
        >
          <section
            aria-labelledby="purchase-dialog-title"
            aria-modal="true"
            className="w-full max-w-lg overflow-hidden rounded-[28px] border shadow-2xl"
            role="dialog"
            style={{
              background: 'var(--portal-surface)',
              borderColor: 'var(--portal-border)',
              color: 'var(--portal-text)',
            }}
          >
            <div
              className="flex items-start justify-between gap-5 border-b px-6 py-5 sm:px-7"
              style={{
                borderColor: 'var(--portal-border)',
                background: 'var(--portal-accent-soft)',
              }}
            >
              <div>
                <p
                  className="text-[10px] font-black uppercase tracking-[0.18em]"
                  style={{ color: 'var(--portal-accent)' }}
                >
                  Review purchase
                </p>
                <h2
                  id="purchase-dialog-title"
                  className="mt-2 text-2xl font-black tracking-tight"
                >
                  Ready to continue?
                </h2>
              </div>

              <button
                type="button"
                aria-label="Close purchase review"
                onClick={() => {
                  setPendingPlan(null);
                  setPendingBillingInterval(null);
                }}
                className="rounded-xl p-2 transition hover:bg-white/70"
                style={{ color: 'var(--portal-muted)' }}
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-5 px-6 py-6 sm:px-7">
              <div
                className="flex items-center justify-between gap-4 rounded-2xl border p-4"
                style={{
                  borderColor: 'var(--portal-border)',
                  background: 'var(--portal-background)',
                }}
              >
                <div>
                  <p className="text-lg font-black">
                    {pendingPlanDetails.name} plan
                  </p>
                  <p
                    className="mt-1 text-xs font-semibold uppercase tracking-[0.12em]"
                    style={{ color: 'var(--portal-muted)' }}
                  >
                    Billed {pendingBillingInterval === 'monthly' ? 'monthly' : 'yearly'}
                  </p>
                </div>

                <p className="text-2xl font-black">
                  ${pendingCheckoutAmount}
                  <span
                    className="text-xs font-bold"
                    style={{ color: 'var(--portal-muted)' }}
                  >
                    {' '}/{pendingBillingInterval === 'monthly' ? 'mo' : 'year'}
                  </span>
                </p>
              </div>

              <div className="space-y-3 text-sm leading-6">
                {pendingUpgradeDifference !== null && (
                  <div
                    className="rounded-2xl border p-4"
                    style={{
                      borderColor: 'var(--portal-accent)',
                      background: 'var(--portal-accent-soft)',
                    }}
                  >
                    <div className="flex items-center justify-between gap-4">
                      <span className="font-bold">
                        Upgrade credit from your current plan
                      </span>
                      <span className="font-black">
                        -${pendingUpgradeDifference}
                      </span>
                    </div>
                    <p
                      className="mt-1 text-xs"
                      style={{ color: 'var(--portal-muted)' }}
                    >
                      You pay only the difference for this billing period.
                    </p>
                  </div>
                )}

                <p>
                  Paddle Checkout will show the final total, including applicable taxes and transaction fees, before you pay. The amount above is before those fees and taxes.
                </p>
                <p style={{ color: 'var(--portal-muted)' }}>
                  This purchase covers one {pendingBillingInterval === 'monthly' ? 'month' : 'year'} and will not renew automatically. Your account will be locked when the paid period ends until you renew manually.
                </p>
              </div>

              <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={() => {
                    setPendingPlan(null);
                    setPendingBillingInterval(null);
                  }}
                  className="rounded-2xl border px-5 py-3 text-xs font-black uppercase tracking-[0.1em] transition hover:opacity-75"
                  style={{
                    borderColor: 'var(--portal-border)',
                    color: 'var(--portal-text)',
                  }}
                >
                  Go back
                </button>

                <button
                  type="button"
                  onClick={confirmCheckout}
                  className="inline-flex items-center justify-center gap-2 rounded-2xl px-5 py-3 text-xs font-black uppercase tracking-[0.1em] text-white transition hover:opacity-90"
                  style={{ background: 'var(--portal-accent)' }}
                >
                  <CreditCard className="h-4 w-4" />
                  Continue to checkout
                </button>
              </div>
            </div>
          </section>
        </div>
      )}
    </main>
  );
}