'use client';

import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { Palette } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { subscribeRestaurantRealtime } from '@/lib/live-sync';
import { DashboardLoader } from '@/app/dashboard/components/dashboard-loader';
import { PlanRequired } from '@/app/dashboard/components/plan-required';
import { PublicMenuStudio } from '@/app/dashboard/components/public-menu-studio';
import {
  subscriptionAllows,
  type BillingPlan,
  type SubscriptionStatus,
} from '@/lib/billing/plans';
import {
  applyRestaurantTheme,
  defaultRestaurantTheme,
  loadRestaurantTheme,
  subscribeRestaurantTheme,
  type RestaurantTheme,
} from '@/lib/restaurant-theme';

export default function PublicMenuStudioPage() {
  const [restaurantId, setRestaurantId] = useState<string | null>(null);
  const [restaurantName, setRestaurantName] = useState('Restaurant');
  const [restaurantSlug, setRestaurantSlug] = useState('');
  const [logoUrl, setLogoUrl] = useState('');
  const [theme, setTheme] = useState<RestaurantTheme>(defaultRestaurantTheme);
  const [planAllowed, setPlanAllowed] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;

    async function loadStudioContext() {
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user || !active) {
        setLoading(false);
        return;
      }

      const { data: membership } = await supabase
        .from('restaurant_members')
        .select('restaurant_id')
        .eq('user_id', user.id)
        .limit(1)
        .maybeSingle();

      if (!membership?.restaurant_id || !active) {
        setLoading(false);
        return;
      }

      const rid = membership.restaurant_id;
      setRestaurantId(rid);

      const [{ data: restaurantData }, loadedTheme, { data: subscription }] = await Promise.all([
        supabase
          .from('restaurants')
          .select('name, slug, logo_url')
          .eq('id', rid)
          .single(),
        loadRestaurantTheme(supabase, rid),
        supabase
          .from('restaurant_subscriptions')
          .select('plan_code, status, trial_ends_at')
          .eq('restaurant_id', rid)
          .maybeSingle(),
      ]);

      if (!active) return;

      const allowed = subscriptionAllows(
        subscription as {
          plan_code: BillingPlan;
          status: SubscriptionStatus;
          trial_ends_at: string;
        } | null,
        'menu_studio'
      );
      setPlanAllowed(allowed);

      if (restaurantData) {
        setRestaurantName(restaurantData.name || 'Restaurant');
        setRestaurantSlug(restaurantData.slug || '');
        setLogoUrl(restaurantData.logo_url || '');
      }

      setTheme(loadedTheme);
      applyRestaurantTheme(loadedTheme);
      setLoading(false);
    }

    void loadStudioContext();

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!restaurantId) return;

    const unsubTheme = subscribeRestaurantTheme(supabase, restaurantId, (nextTheme) => {
      setTheme(nextTheme);
      applyRestaurantTheme(nextTheme);
    });

    const unsubRealtime = subscribeRestaurantRealtime(supabase, {
      restaurantId,
      name: 'public-menu-studio-restaurant',
      tables: ['public_menu_designs', 'restaurant_ad_banners'],
      onChange: async () => {
        const { data } = await supabase
          .from('restaurants')
          .select('name, slug, logo_url')
          .eq('id', restaurantId)
          .single();

        if (data) {
          setRestaurantName(data.name || 'Restaurant');
          setRestaurantSlug(data.slug || '');
          setLogoUrl(data.logo_url || '');
        }
      },
    });

    return () => {
      unsubTheme();
      unsubRealtime();
    };
  }, [restaurantId]);

  if (loading) {
    return <DashboardLoader />;
  }

  if (!planAllowed) {
    return (
      <PlanRequired
        featureName="Public Menu Studio"
        requiredPlan="Pro or Enterprise"
      />
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
      className="min-h-screen px-4 py-6 sm:px-6 lg:px-8"
      style={{
        background: 'var(--portal-background)',
        color: 'var(--portal-text)',
      }}
    >
      <div className="mx-auto max-w-[1400px] space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div
              className="flex h-11 w-11 items-center justify-center rounded-2xl border"
              style={{
                background: 'var(--portal-surface)',
                borderColor: 'var(--portal-border)',
                color: 'var(--portal-accent)',
              }}
            >
              <Palette className="h-5 w-5" />
            </div>
            <div>
              <p
                className="text-[10px] font-black uppercase tracking-[0.2em]"
                style={{ color: 'var(--portal-accent)' }}
              >
                Workspace Studio
              </p>
              <h1 className="text-2xl sm:text-3xl font-black tracking-tight">
                Public Menu Studio
              </h1>
            </div>
          </div>
        </div>

        <PublicMenuStudio
          restaurantId={restaurantId}
          restaurantName={restaurantName}
          restaurantSlug={restaurantSlug}
          logoUrl={logoUrl}
          theme={theme}
        />
      </div>
    </motion.div>
  );
}
