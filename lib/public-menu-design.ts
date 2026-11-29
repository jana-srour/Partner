import type { SupabaseClient } from '@supabase/supabase-js';
import {
  notifyRestaurantRealtimeSync,
  subscribeRestaurantSync,
} from '@/lib/live-sync';

export type PublicMenuPresetId =
  | 'midnight-velvet'
  | 'crimson-noir'
  | 'saffron-bistro'
  | 'emerald-botanical'
  | 'sunset-tangerine'
  | 'coastal-sapphire'
  | 'ivory-editorial'
  | 'cyber-neon'
  | 'custom';

export type HeroLayoutMode =
  | 'editorial-split'
  | 'full-bleed-cover'
  | 'magazine-stack';

export type MenuCardStyle =
  | 'glass'
  | 'elevated'
  | 'editorial-border'
  | 'minimal-luxe';

export type FontPairing =
  | 'serif-editorial'
  | 'modern-sans'
  | 'bold-display';

export type AnimationIntensity = 'cinematic' | 'lively' | 'subtle';

export type CornerRadiusStyle = 'soft' | 'rounded' | 'pill';

export type PublicMenuSectionId =
  | 'hero'
  | 'branches'
  | 'banners'
  | 'specials'
  | 'categories_nav'
  | 'menu_grid'
  | 'footer';

export type HeroElementId =
  | 'logo'
  | 'badge'
  | 'headline'
  | 'description'
  | 'address'
  | 'contacts'
  | 'ctas'
  | 'stats';

export type SectionSpacing = 'compact' | 'balanced' | 'airy';
export type HeroAlignment = 'auto' | 'left' | 'center';

export const DEFAULT_SECTION_ORDER: PublicMenuSectionId[] = [
  'hero',
  'branches',
  'banners',
  'specials',
  'categories_nav',
  'menu_grid',
  'footer',
];

export const DEFAULT_HERO_ELEMENTS_ORDER: HeroElementId[] = [
  'logo',
  'badge',
  'headline',
  'description',
  'address',
  'contacts',
  'ctas',
  'stats',
];

export interface PublicMenuDesign {
  preset_id: PublicMenuPresetId;
  layout_mode: HeroLayoutMode;
  card_style: MenuCardStyle;
  font_pairing: FontPairing;
  animation_intensity: AnimationIntensity;
  card_corner_radius: CornerRadiusStyle;
  menu_columns: 1 | 2 | 3;
  section_order: PublicMenuSectionId[];
  hero_elements_order: HeroElementId[];
  section_spacing: SectionSpacing;
  hero_alignment: HeroAlignment;
  cover_image_url: string | null;
  cover_overlay_opacity: number;
  hero_badge_text: string;
  hero_tagline: string;
  hero_cta_text: string;
  specials_title: string;
  footer_note: string;
  bg_color: string;
  surface_color: string;
  hero_bg_color: string;
  accent_color: string;
  secondary_accent_color: string;
  text_color: string;
  muted_text_color: string;
  button_text_color: string;
  border_color: string;
  show_logo: boolean;
  show_description: boolean;
  show_address: boolean;
  show_contact_links: boolean;
  show_specials: boolean;
  show_item_images: boolean;
  show_search: boolean;
  show_stats: boolean;
  show_footer_branding: boolean;
}

export interface PublicMenuPreset {
  id: Exclude<PublicMenuPresetId, 'custom'>;
  name: string;
  subtitle: string;
  design: PublicMenuDesign;
}

const baseDesignFlags = {
  layout_mode: 'editorial-split' as HeroLayoutMode,
  card_style: 'glass' as MenuCardStyle,
  font_pairing: 'serif-editorial' as FontPairing,
  animation_intensity: 'cinematic' as AnimationIntensity,
  card_corner_radius: 'rounded' as CornerRadiusStyle,
  menu_columns: 2 as const,
  section_order: [...DEFAULT_SECTION_ORDER],
  hero_elements_order: [...DEFAULT_HERO_ELEMENTS_ORDER],
  section_spacing: 'balanced' as SectionSpacing,
  hero_alignment: 'auto' as HeroAlignment,
  cover_image_url: null as string | null,
  cover_overlay_opacity: 62,
  hero_badge_text: 'Kitchen Open Now',
  hero_tagline: 'Crafted to order, served fresh from our kitchen to your table.',
  hero_cta_text: 'Explore Full Menu',
  specials_title: 'Chef Specials & Active Offers',
  footer_note: '',
  show_logo: true,
  show_description: true,
  show_address: true,
  show_contact_links: true,
  show_specials: true,
  show_item_images: true,
  show_search: true,
  show_stats: true,
  show_footer_branding: true,
};

export const publicMenuPresets: PublicMenuPreset[] = [
  {
    id: 'midnight-velvet',
    name: 'Midnight Velvet',
    subtitle: 'Obsidian dark lounge with saffron gold & ember gradients',
    design: {
      ...baseDesignFlags,
      preset_id: 'midnight-velvet',
      layout_mode: 'editorial-split',
      card_style: 'glass',
      font_pairing: 'serif-editorial',
      bg_color: '#0A0B12',
      surface_color: '#131622',
      hero_bg_color: '#121426',
      accent_color: '#F5B942',
      secondary_accent_color: '#FF5E3A',
      text_color: '#F8F5EE',
      muted_text_color: '#A6ACB8',
      button_text_color: '#111218',
      border_color: '#24293D',
    },
  },
  {
    id: 'crimson-noir',
    name: 'Crimson Noir',
    subtitle: 'Rich espresso backdrop with ruby & amber highlights',
    design: {
      ...baseDesignFlags,
      preset_id: 'crimson-noir',
      layout_mode: 'full-bleed-cover',
      card_style: 'elevated',
      font_pairing: 'bold-display',
      bg_color: '#0E090B',
      surface_color: '#191115',
      hero_bg_color: '#1F1016',
      accent_color: '#FF3B5C',
      secondary_accent_color: '#FFB020',
      text_color: '#FFF6F4',
      muted_text_color: '#BBA7AC',
      button_text_color: '#FFFFFF',
      border_color: '#341D25',
    },
  },
  {
    id: 'saffron-bistro',
    name: 'Saffron Bistro',
    subtitle: 'Sunlit linen dining room with terracotta & plum accents',
    design: {
      ...baseDesignFlags,
      preset_id: 'saffron-bistro',
      layout_mode: 'editorial-split',
      card_style: 'elevated',
      font_pairing: 'serif-editorial',
      bg_color: '#FAF4EC',
      surface_color: '#FFFFFF',
      hero_bg_color: '#281725',
      accent_color: '#D95D24',
      secondary_accent_color: '#9C2B57',
      text_color: '#211915',
      muted_text_color: '#73655B',
      button_text_color: '#FFFFFF',
      border_color: '#E9DDD0',
    },
  },
  {
    id: 'emerald-botanical',
    name: 'Emerald Botanical',
    subtitle: 'Deep botanical jade with fresh mint & champagne gold',
    design: {
      ...baseDesignFlags,
      preset_id: 'emerald-botanical',
      layout_mode: 'editorial-split',
      card_style: 'glass',
      font_pairing: 'modern-sans',
      bg_color: '#081410',
      surface_color: '#10211B',
      hero_bg_color: '#0E2920',
      accent_color: '#34D399',
      secondary_accent_color: '#E9C46A',
      text_color: '#F0FDF7',
      muted_text_color: '#94B8AA',
      button_text_color: '#071B13',
      border_color: '#1D3B30',
    },
  },
  {
    id: 'sunset-tangerine',
    name: 'Sunset Fire',
    subtitle: 'Smoked cocoa canvas with vibrant flame tangerine glow',
    design: {
      ...baseDesignFlags,
      preset_id: 'sunset-tangerine',
      layout_mode: 'magazine-stack',
      card_style: 'elevated',
      font_pairing: 'bold-display',
      bg_color: '#130D0B',
      surface_color: '#201612',
      hero_bg_color: '#28150E',
      accent_color: '#FF6B2C',
      secondary_accent_color: '#FFC069',
      text_color: '#FFF7F0',
      muted_text_color: '#BFA79B',
      button_text_color: '#FFFFFF',
      border_color: '#39251D',
    },
  },
  {
    id: 'coastal-sapphire',
    name: 'Coastal Sapphire',
    subtitle: 'Mediterranean night sky with cyan & electric indigo',
    design: {
      ...baseDesignFlags,
      preset_id: 'coastal-sapphire',
      layout_mode: 'full-bleed-cover',
      card_style: 'glass',
      font_pairing: 'modern-sans',
      bg_color: '#07111F',
      surface_color: '#0E1C30',
      hero_bg_color: '#0B223D',
      accent_color: '#22D3EE',
      secondary_accent_color: '#6366F1',
      text_color: '#F1F7FF',
      muted_text_color: '#96ACC9',
      button_text_color: '#051526',
      border_color: '#1C314E',
    },
  },
  {
    id: 'ivory-editorial',
    name: 'Ivory Gallery',
    subtitle: 'Clean sunlit paper with brushed gold & charcoal lines',
    design: {
      ...baseDesignFlags,
      preset_id: 'ivory-editorial',
      layout_mode: 'magazine-stack',
      card_style: 'editorial-border',
      font_pairing: 'serif-editorial',
      bg_color: '#F6F3EC',
      surface_color: '#FFFFFF',
      hero_bg_color: '#17181E',
      accent_color: '#B68D40',
      secondary_accent_color: '#6D2E46',
      text_color: '#16171C',
      muted_text_color: '#6B675E',
      button_text_color: '#FFFFFF',
      border_color: '#E2DACB',
    },
  },
  {
    id: 'cyber-neon',
    name: 'Neon Lounge',
    subtitle: 'High-energy nightlife palette with neon rose & violet',
    design: {
      ...baseDesignFlags,
      preset_id: 'cyber-neon',
      layout_mode: 'full-bleed-cover',
      card_style: 'glass',
      font_pairing: 'bold-display',
      animation_intensity: 'cinematic',
      bg_color: '#090814',
      surface_color: '#131128',
      hero_bg_color: '#1B1136',
      accent_color: '#FF2E93',
      secondary_accent_color: '#7C3AED',
      text_color: '#F7F5FF',
      muted_text_color: '#A59EC7',
      button_text_color: '#FFFFFF',
      border_color: '#2B2552',
    },
  },
];

export const defaultPublicMenuDesign: PublicMenuDesign =
  publicMenuPresets[0].design;

function validHex(value: unknown, fallback: string): string {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  if (/^#[0-9A-Fa-f]{6}$/.test(trimmed) || /^#[0-9A-Fa-f]{3}$/.test(trimmed)) {
    return trimmed;
  }
  return fallback;
}

export function expandHex(hex: string, fallback = '#141720'): string {
  const clean = (hex || '').replace('#', '').trim();
  if (/^[0-9A-Fa-f]{3}$/.test(clean)) {
    return `#${clean[0]}${clean[0]}${clean[1]}${clean[1]}${clean[2]}${clean[2]}`.toUpperCase();
  }
  if (/^[0-9A-Fa-f]{6}$/.test(clean)) {
    return `#${clean}`.toUpperCase();
  }
  return fallback;
}

function parseRgb(hex: string): [number, number, number] {
  const normalized = expandHex(hex, '#141720').slice(1);
  return [
    parseInt(normalized.slice(0, 2), 16),
    parseInt(normalized.slice(2, 4), 16),
    parseInt(normalized.slice(4, 6), 16),
  ];
}

export function getRelativeLuminance(hex: string): number {
  const [r, g, b] = parseRgb(hex).map((channel) => {
    const c = channel / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function getContrastRatio(hexA: string, hexB: string): number {
  const lumA = getRelativeLuminance(hexA);
  const lumB = getRelativeLuminance(hexB);
  const lighter = Math.max(lumA, lumB);
  const darker = Math.min(lumA, lumB);
  return (lighter + 0.05) / (darker + 0.05);
}

export function isLightColor(hex: string): boolean {
  return getContrastRatio(hex, '#141720') >= getContrastRatio(hex, '#FFFFFF');
}

export function getContrastTextColor(bgHex: string): '#141720' | '#FFFFFF' {
  return isLightColor(bgHex) ? '#141720' : '#FFFFFF';
}

export function getContrastMutedColor(bgHex: string): '#525866' | '#CBD5E1' {
  return isLightColor(bgHex) ? '#525866' : '#CBD5E1';
}

export function ensureReadableTextColor(
  preferredHex: string,
  bgHex: string,
  minRatio = 4.2
): string {
  const safePreferred = expandHex(preferredHex, '');
  if (!safePreferred) {
    return getContrastTextColor(bgHex);
  }
  return getContrastRatio(safePreferred, bgHex) >= minRatio
    ? safePreferred
    : getContrastTextColor(bgHex);
}

export function ensureReadableMutedColor(
  preferredHex: string,
  bgHex: string,
  minRatio = 3.0
): string {
  const safePreferred = expandHex(preferredHex, '');
  if (!safePreferred) {
    return getContrastMutedColor(bgHex);
  }
  return getContrastRatio(safePreferred, bgHex) >= minRatio
    ? safePreferred
    : getContrastMutedColor(bgHex);
}

export function ensureReadableAccentColor(
  accentHex: string,
  bgHex: string,
  minRatio = 2.4
): string {
  const safeAccent = expandHex(accentHex, '');
  if (!safeAccent) {
    return getContrastTextColor(bgHex);
  }
  return getContrastRatio(safeAccent, bgHex) >= minRatio
    ? safeAccent
    : getContrastTextColor(bgHex);
}

function normalizeOrderedArray<T extends string>(
  raw: unknown,
  allowed: readonly T[]
): T[] {
  if (!Array.isArray(raw)) {
    return [...allowed];
  }
  const seen = new Set<T>();
  const result: T[] = [];
  for (const item of raw) {
    if (
      typeof item === 'string' &&
      (allowed as readonly string[]).includes(item) &&
      !seen.has(item as T)
    ) {
      seen.add(item as T);
      result.push(item as T);
    }
  }
  for (const fallbackItem of allowed) {
    if (!seen.has(fallbackItem)) {
      result.push(fallbackItem);
    }
  }
  return result;
}

export function normalizePublicMenuDesign(
  raw?: Partial<PublicMenuDesign> | null
): PublicMenuDesign {
  if (!raw || typeof raw !== 'object') {
    return {
      ...defaultPublicMenuDesign,
      section_order: [...DEFAULT_SECTION_ORDER],
      hero_elements_order: [...DEFAULT_HERO_ELEMENTS_ORDER],
    };
  }

  const presetValues = publicMenuPresets.map((p) => p.id);
  const presetId: PublicMenuPresetId =
    raw.preset_id === 'custom' ||
    (typeof raw.preset_id === 'string' &&
      presetValues.includes(raw.preset_id as Exclude<PublicMenuPresetId, 'custom'>))
      ? (raw.preset_id as PublicMenuPresetId)
      : defaultPublicMenuDesign.preset_id;

  const layoutMode: HeroLayoutMode =
    raw.layout_mode === 'editorial-split' ||
    raw.layout_mode === 'full-bleed-cover' ||
    raw.layout_mode === 'magazine-stack'
      ? raw.layout_mode
      : defaultPublicMenuDesign.layout_mode;

  const cardStyle: MenuCardStyle =
    raw.card_style === 'glass' ||
    raw.card_style === 'elevated' ||
    raw.card_style === 'editorial-border' ||
    raw.card_style === 'minimal-luxe'
      ? raw.card_style
      : defaultPublicMenuDesign.card_style;

  const fontPairing: FontPairing =
    raw.font_pairing === 'serif-editorial' ||
    raw.font_pairing === 'modern-sans' ||
    raw.font_pairing === 'bold-display'
      ? raw.font_pairing
      : defaultPublicMenuDesign.font_pairing;

  const animationIntensity: AnimationIntensity =
    raw.animation_intensity === 'cinematic' ||
    raw.animation_intensity === 'lively' ||
    raw.animation_intensity === 'subtle'
      ? raw.animation_intensity
      : defaultPublicMenuDesign.animation_intensity;

  const cornerRadius: CornerRadiusStyle =
    raw.card_corner_radius === 'soft' ||
    raw.card_corner_radius === 'rounded' ||
    raw.card_corner_radius === 'pill'
      ? raw.card_corner_radius
      : defaultPublicMenuDesign.card_corner_radius;

  const columns: 1 | 2 | 3 =
    raw.menu_columns === 1 || raw.menu_columns === 2 || raw.menu_columns === 3
      ? raw.menu_columns
      : defaultPublicMenuDesign.menu_columns;

  const sectionSpacing: SectionSpacing =
    raw.section_spacing === 'compact' ||
    raw.section_spacing === 'balanced' ||
    raw.section_spacing === 'airy'
      ? raw.section_spacing
      : defaultPublicMenuDesign.section_spacing;

  const heroAlignment: HeroAlignment =
    raw.hero_alignment === 'auto' ||
    raw.hero_alignment === 'left' ||
    raw.hero_alignment === 'center'
      ? raw.hero_alignment
      : defaultPublicMenuDesign.hero_alignment;

  const sectionOrder = normalizeOrderedArray(
    raw.section_order,
    DEFAULT_SECTION_ORDER
  );

  const heroElementsOrder = normalizeOrderedArray(
    raw.hero_elements_order,
    DEFAULT_HERO_ELEMENTS_ORDER
  );

  const overlayOpacity =
    typeof raw.cover_overlay_opacity === 'number' &&
    Number.isFinite(raw.cover_overlay_opacity)
      ? Math.min(90, Math.max(10, Math.round(raw.cover_overlay_opacity)))
      : defaultPublicMenuDesign.cover_overlay_opacity;

  return {
    preset_id: presetId,
    layout_mode: layoutMode,
    card_style: cardStyle,
    font_pairing: fontPairing,
    animation_intensity: animationIntensity,
    card_corner_radius: cornerRadius,
    menu_columns: columns,
    section_order: sectionOrder,
    hero_elements_order: heroElementsOrder,
    section_spacing: sectionSpacing,
    hero_alignment: heroAlignment,
    cover_image_url:
      typeof raw.cover_image_url === 'string' && raw.cover_image_url.trim()
        ? raw.cover_image_url.trim()
        : null,
    cover_overlay_opacity: overlayOpacity,
    hero_badge_text:
      typeof raw.hero_badge_text === 'string'
        ? raw.hero_badge_text
        : defaultPublicMenuDesign.hero_badge_text,
    hero_tagline:
      typeof raw.hero_tagline === 'string'
        ? raw.hero_tagline
        : defaultPublicMenuDesign.hero_tagline,
    hero_cta_text:
      typeof raw.hero_cta_text === 'string'
        ? raw.hero_cta_text
        : defaultPublicMenuDesign.hero_cta_text,
    specials_title:
      typeof raw.specials_title === 'string'
        ? raw.specials_title
        : defaultPublicMenuDesign.specials_title,
    footer_note:
      typeof raw.footer_note === 'string' ? raw.footer_note : '',
    bg_color: validHex(raw.bg_color, defaultPublicMenuDesign.bg_color),
    surface_color: validHex(raw.surface_color, defaultPublicMenuDesign.surface_color),
    hero_bg_color: validHex(raw.hero_bg_color, defaultPublicMenuDesign.hero_bg_color),
    accent_color: validHex(raw.accent_color, defaultPublicMenuDesign.accent_color),
    secondary_accent_color: validHex(
      raw.secondary_accent_color,
      defaultPublicMenuDesign.secondary_accent_color
    ),
    text_color: validHex(raw.text_color, defaultPublicMenuDesign.text_color),
    muted_text_color: validHex(
      raw.muted_text_color,
      defaultPublicMenuDesign.muted_text_color
    ),
    button_text_color: validHex(
      raw.button_text_color,
      defaultPublicMenuDesign.button_text_color
    ),
    border_color: validHex(raw.border_color, defaultPublicMenuDesign.border_color),
    show_logo: raw.show_logo !== false,
    show_description: raw.show_description !== false,
    show_address: raw.show_address !== false,
    show_contact_links: raw.show_contact_links !== false,
    show_specials: raw.show_specials !== false,
    show_item_images: raw.show_item_images !== false,
    show_search: raw.show_search !== false,
    show_stats: raw.show_stats !== false,
    show_footer_branding: raw.show_footer_branding !== false,
  };
}

export async function loadPublicMenuDesign(
  supabase: SupabaseClient,
  restaurantId: string
): Promise<PublicMenuDesign> {
  if (!restaurantId) {
    return { ...defaultPublicMenuDesign };
  }

  const { data, error } = await supabase
    .from('public_menu_designs')
    .select('*')
    .eq('restaurant_id', restaurantId)
    .maybeSingle();

  if (error || !data) {
    return { ...defaultPublicMenuDesign };
  }

  return normalizePublicMenuDesign(data as Partial<PublicMenuDesign>);
}

export async function savePublicMenuDesign(
  supabase: SupabaseClient,
  restaurantId: string,
  design: PublicMenuDesign
): Promise<{ design: PublicMenuDesign; errorMessage: string | null }> {
  const normalized = normalizePublicMenuDesign(design);

  if (!restaurantId) {
    return {
      design: normalized,
      errorMessage: 'No restaurant ID found for this account.',
    };
  }

  const { error } = await supabase
    .from('public_menu_designs')
    .upsert(
      {
        restaurant_id: restaurantId,
        ...normalized,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'restaurant_id' }
    );

  if (error) {
    return {
      design: normalized,
      errorMessage: error.message || 'Could not save public menu design.',
    };
  }

  notifyRestaurantRealtimeSync(supabase, restaurantId, 'public-menu-design');

  return {
    design: normalized,
    errorMessage: null,
  };
}

export async function resetPublicMenuDesign(
  supabase: SupabaseClient,
  restaurantId: string
): Promise<{ design: PublicMenuDesign; errorMessage: string | null }> {
  return savePublicMenuDesign(supabase, restaurantId, defaultPublicMenuDesign);
}

export function subscribePublicMenuDesign(
  supabase: SupabaseClient,
  restaurantId: string,
  onChange: (design: PublicMenuDesign) => void
) {
  if (!restaurantId) {
    return () => {};
  }

  let active = true;

  const refresh = async () => {
    const next = await loadPublicMenuDesign(supabase, restaurantId);
    if (active) {
      onChange(next);
    }
  };

  const unsubscribeSync = subscribeRestaurantSync(restaurantId, (detail) => {
    if (detail.source === 'public-menu-design') {
      void refresh();
    }
  });

  const channelId =
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2)}`;

  const channel = supabase
    .channel(`public-menu-design-${restaurantId}-${channelId}`)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'public_menu_designs',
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
    unsubscribeSync();
    void supabase.removeChannel(channel);
  };
}
