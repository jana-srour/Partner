import type { SupabaseClient } from '@supabase/supabase-js';
import {
  notifyRestaurantRealtimeSync,
  subscribeRestaurantSync,
} from '@/lib/live-sync';

export interface MenuBannerSlide {
  id: string;
  title: string;
  subtitle: string;
  badge: string;
  ctaText: string;
  ctaCategoryId: string | null;
  imageUrl: string | null;
  isActive: boolean;
  sortOrder: number;
}

export interface MenuBannerConfig {
  enabled: boolean;
  autoPlay: boolean;
  intervalSeconds: number;
  slides: MenuBannerSlide[];
}

export const defaultMenuBannerConfig: MenuBannerConfig = {
  enabled: false,
  autoPlay: true,
  intervalSeconds: 5,
  slides: [],
};

export function normalizeMenuBannerConfig(
  raw?: Partial<MenuBannerConfig> | null
): MenuBannerConfig {
  if (!raw || typeof raw !== 'object') {
    return { ...defaultMenuBannerConfig, slides: [] };
  }

  const slides: MenuBannerSlide[] = Array.isArray(raw.slides)
    ? raw.slides
        .filter((slide): slide is MenuBannerSlide => Boolean(slide && typeof slide === 'object'))
        .map((slide, index) => ({
          id: typeof slide.id === 'string' && slide.id ? slide.id : `banner-${index + 1}`,
          title: typeof slide.title === 'string' ? slide.title : '',
          subtitle: typeof slide.subtitle === 'string' ? slide.subtitle : '',
          badge: typeof slide.badge === 'string' ? slide.badge : '',
          ctaText: typeof slide.ctaText === 'string' ? slide.ctaText : '',
          ctaCategoryId:
            typeof slide.ctaCategoryId === 'string' && slide.ctaCategoryId
              ? slide.ctaCategoryId
              : null,
          imageUrl:
            typeof slide.imageUrl === 'string' && slide.imageUrl.trim()
              ? slide.imageUrl.trim()
              : null,
          isActive: slide.isActive !== false,
          sortOrder:
            typeof slide.sortOrder === 'number' && Number.isFinite(slide.sortOrder)
              ? slide.sortOrder
              : index,
        }))
        .sort((a, b) => a.sortOrder - b.sortOrder)
    : [];

  return {
    enabled: Boolean(raw.enabled),
    autoPlay: raw.autoPlay !== false,
    intervalSeconds:
      typeof raw.intervalSeconds === 'number' &&
      raw.intervalSeconds >= 2 &&
      raw.intervalSeconds <= 20
        ? raw.intervalSeconds
        : 5,
    slides,
  };
}

export async function loadMenuBanners(
  supabase: SupabaseClient,
  restaurantId: string
): Promise<MenuBannerConfig> {
  if (!restaurantId) {
    return { ...defaultMenuBannerConfig, slides: [] };
  }

  const { data, error } = await supabase
    .from('restaurant_ad_banners')
    .select('config')
    .eq('restaurant_id', restaurantId)
    .maybeSingle();

  if (error || !data?.config) {
    return { ...defaultMenuBannerConfig, slides: [] };
  }

  return normalizeMenuBannerConfig(data.config as Partial<MenuBannerConfig>);
}

export async function saveMenuBanners(
  supabase: SupabaseClient,
  restaurantId: string,
  config: MenuBannerConfig
): Promise<{
  config: MenuBannerConfig;
  persistedToDatabase: boolean;
  errorMessage: string | null;
}> {
  const normalized = normalizeMenuBannerConfig(config);

  if (!restaurantId) {
    return {
      config: normalized,
      persistedToDatabase: false,
      errorMessage: 'No restaurant ID found for saving banners.',
    };
  }

  const { error } = await supabase
    .from('restaurant_ad_banners')
    .upsert(
      {
        restaurant_id: restaurantId,
        config: normalized,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'restaurant_id' }
    );

  if (error) {
    return {
      config: normalized,
      persistedToDatabase: false,
      errorMessage: error.message || 'Could not save banners to Supabase.',
    };
  }

  notifyRestaurantRealtimeSync(supabase, restaurantId, 'banners');

  return {
    config: normalized,
    persistedToDatabase: true,
    errorMessage: null,
  };
}

export function subscribeMenuBanners(
  supabase: SupabaseClient,
  restaurantId: string,
  onChange: (config: MenuBannerConfig) => void
) {
  if (!restaurantId) {
    return () => {};
  }

  let active = true;

  const refresh = async () => {
    const next = await loadMenuBanners(supabase, restaurantId);
    if (active) {
      onChange(next);
    }
  };

  const unsubscribeLocal = subscribeRestaurantSync(restaurantId, (detail) => {
    if (detail.source === 'banners') {
      void refresh();
    }
  });

  const channelId =
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2)}`;

  const channel = supabase
    .channel(`menu-banners-${restaurantId}-${channelId}`)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'restaurant_ad_banners',
        filter: `restaurant_id=eq.${restaurantId}`,
      },
      () => {
        void refresh();
      }
    )
    .on('broadcast', { event: 'restaurant-sync' }, () => {
      void refresh();
    });

  channel.subscribe();

  return () => {
    active = false;
    unsubscribeLocal();
    void supabase.removeChannel(channel);
  };
}
