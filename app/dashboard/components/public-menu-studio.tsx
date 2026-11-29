'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  AnimatePresence,
  MotionConfig,
  Reorder,
  motion,
} from 'motion/react';
import {
  AlignCenter,
  AlignLeft,
  ArrowDown,
  ArrowUp,
  Check,
  ExternalLink,
  Eye,
  EyeOff,
  GripVertical,
  ImagePlus,
  Layers,
  LayoutTemplate,
  MousePointerClick,
  Palette,
  RotateCcw,
  Save,
  Sliders,
  Sparkles,
  Trash2,
  Type,
  Upload,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import {
  DEFAULT_HERO_ELEMENTS_ORDER,
  DEFAULT_SECTION_ORDER,
  defaultPublicMenuDesign,
  ensureReadableMutedColor,
  ensureReadableTextColor,
  expandHex,
  getContrastRatio,
  getContrastTextColor,
  isLightColor,
  loadPublicMenuDesign,
  publicMenuPresets,
  resetPublicMenuDesign,
  savePublicMenuDesign,
  subscribePublicMenuDesign,
  type AnimationIntensity,
  type CornerRadiusStyle,
  type FontPairing,
  type HeroAlignment,
  type HeroElementId,
  type HeroLayoutMode,
  type MenuCardStyle,
  type PublicMenuDesign,
  type PublicMenuPreset,
  type PublicMenuSectionId,
  type SectionSpacing,
} from '@/lib/public-menu-design';
import type { RestaurantTheme } from '@/lib/restaurant-theme';

interface PublicMenuStudioProps {
  restaurantId: string | null;
  restaurantName: string;
  restaurantSlug: string;
  logoUrl?: string;
  theme: RestaurantTheme;
}

const SECTION_META: Record<
  PublicMenuSectionId,
  {
    title: string;
    subtitle: string;
    toggleKey?: keyof Pick<
      PublicMenuDesign,
      'show_specials' | 'show_footer_branding'
    >;
  }
> = {
  hero: {
    title: 'Hero Showcase',
    subtitle: 'Restaurant crest, cover photo, headline & interactive featured cards',
  },
  branches: {
    title: 'Branch Switcher',
    subtitle: 'Active branch selector for multi-branch restaurants',
  },
  banners: {
    title: 'Swipeable Ad Banners',
    subtitle: 'Promotional slide carousel with dots & auto-play',
  },
  specials: {
    title: 'Chef Specials Shelf',
    subtitle: 'Spotlight cards for active discounted plates',
    toggleKey: 'show_specials',
  },
  categories_nav: {
    title: 'Category Pill Bar & Search',
    subtitle: 'Sticky category filter pills + live dish search',
  },
  menu_grid: {
    title: 'Menu Categories & Dish Grid',
    subtitle: 'Core dish cards with size pickers, sauces & add-to-order controls',
  },
  footer: {
    title: 'Storefront Footer',
    subtitle: 'Hours note, social links & restaurant sign-off',
    toggleKey: 'show_footer_branding',
  },
};

const HERO_ELEMENT_META: Record<
  HeroElementId,
  {
    title: string;
    toggleKey?: keyof Pick<
      PublicMenuDesign,
      | 'show_logo'
      | 'show_description'
      | 'show_address'
      | 'show_contact_links'
      | 'show_stats'
    >;
  }
> = {
  logo: { title: 'Logo Emblem', toggleKey: 'show_logo' },
  badge: { title: 'Eyebrow Badge' },
  headline: { title: 'Restaurant Title' },
  description: { title: 'Story Tagline', toggleKey: 'show_description' },
  address: { title: 'Address Pill', toggleKey: 'show_address' },
  contacts: { title: 'Call / WhatsApp Links', toggleKey: 'show_contact_links' },
  ctas: { title: 'Primary CTA Buttons' },
  stats: { title: 'Dishes & Specials Stats', toggleKey: 'show_stats' },
};

const colorFields: Array<{
  key: keyof Pick<
    PublicMenuDesign,
    | 'bg_color'
    | 'surface_color'
    | 'hero_bg_color'
    | 'accent_color'
    | 'secondary_accent_color'
    | 'text_color'
    | 'muted_text_color'
    | 'button_text_color'
    | 'border_color'
  >;
  label: string;
  hint: string;
}> = [
  { key: 'bg_color', label: 'Page Background', hint: 'Main scrolling backdrop' },
  { key: 'surface_color', label: 'Card Surface', hint: 'Dish cards, modals & cart' },
  { key: 'hero_bg_color', label: 'Hero Backdrop', hint: 'Top showcase base fill' },
  { key: 'accent_color', label: 'Primary Accent', hint: 'Buttons, prices & highlights' },
  { key: 'secondary_accent_color', label: 'Secondary Gradient', hint: 'Aura & dual-tone gradients' },
  { key: 'text_color', label: 'Main Text', hint: 'Headings & dish titles' },
  { key: 'muted_text_color', label: 'Muted Copy', hint: 'Descriptions & metadata' },
  { key: 'button_text_color', label: 'Button Text', hint: 'Labels inside accent buttons' },
  { key: 'border_color', label: 'Card Borders', hint: 'Dividers & subtle outlines' },
];

const visibilityToggles: Array<{
  key: keyof Pick<
    PublicMenuDesign,
    | 'show_logo'
    | 'show_description'
    | 'show_address'
    | 'show_contact_links'
    | 'show_specials'
    | 'show_item_images'
    | 'show_search'
    | 'show_stats'
    | 'show_footer_branding'
  >;
  label: string;
  description: string;
}> = [
  { key: 'show_logo', label: 'Restaurant Logo', description: 'Show your emblem in the public hero header' },
  { key: 'show_description', label: 'Story Description', description: 'Display restaurant bio below your title' },
  { key: 'show_address', label: 'Location Chip', description: 'Show your street address badge in the hero' },
  { key: 'show_contact_links', label: 'Contact & Socials', description: 'Phone, WhatsApp, website & Instagram buttons' },
  { key: 'show_stats', label: 'Menu Stats Strip', description: 'Dishes, categories, and active specials count' },
  { key: 'show_specials', label: 'Specials Spotlight', description: 'Animated carousel shelf for active discounts' },
  { key: 'show_item_images', label: 'Dish Photography', description: 'Show food photos inside menu item cards' },
  { key: 'show_search', label: 'Live Dish Search', description: 'Allow guests to search dishes and sizes' },
  { key: 'show_footer_branding', label: 'Menu Footer', description: 'Show bottom dining note and restaurant footer' },
];

const layoutOptions: Array<{
  id: HeroLayoutMode;
  label: string;
  description: string;
}> = [
  {
    id: 'editorial-split',
    label: 'Editorial Split',
    description: 'Headline left, floating dish mosaic right',
  },
  {
    id: 'full-bleed-cover',
    label: 'Cinematic Cover',
    description: 'Edge-to-edge photography backdrop',
  },
  {
    id: 'magazine-stack',
    label: 'Centered Luxury',
    description: 'Symmetrical magazine crest & showcase',
  },
];

const cardStyleOptions: Array<{
  id: MenuCardStyle;
  label: string;
  description: string;
}> = [
  { id: 'glass', label: 'Frosted Glass', description: 'Translucent blur with subtle sheen' },
  { id: 'elevated', label: 'Elevated Depth', description: 'Soft lifted shadows on cards' },
  { id: 'editorial-border', label: 'Framed Border', description: 'Crisp high-contrast hairline frame' },
  { id: 'minimal-luxe', label: 'Minimal Flat', description: 'Quiet seamless dining presentation' },
];

const fontOptions: Array<{ id: FontPairing; label: string; sample: string }> = [
  { id: 'serif-editorial', label: 'Editorial Serif', sample: 'Playfair & Sans' },
  { id: 'modern-sans', label: 'Clean Modern', sample: 'Plus Jakarta Sans' },
  { id: 'bold-display', label: 'Bold Bistro', sample: 'Heavy Condensed' },
];

const cornerOptions: Array<{ id: CornerRadiusStyle; label: string }> = [
  { id: 'soft', label: 'Sharp Modern' },
  { id: 'rounded', label: 'Smooth Curves' },
  { id: 'pill', label: 'Extra Pillowy' },
];

const animationOptions: Array<{
  id: AnimationIntensity;
  label: string;
  detail: string;
}> = [
  { id: 'cinematic', label: 'Cinematic', detail: 'Parallax, shimmer & spring motion' },
  { id: 'lively', label: 'Lively', detail: 'Crisp entrance & interactive hover' },
  { id: 'subtle', label: 'Subtle', detail: 'Minimal calm micro-transitions' },
];

const spacingOptions: Array<{ id: SectionSpacing; label: string; hint: string }> = [
  { id: 'compact', label: 'Compact', hint: 'Tight browsing density' },
  { id: 'balanced', label: 'Balanced', hint: 'Classic editorial rhythm' },
  { id: 'airy', label: 'Airy Luxury', hint: 'Generous breathing room' },
];

export function PublicMenuStudio({
  restaurantId,
  restaurantName,
  restaurantSlug,
  logoUrl,
  theme,
}: PublicMenuStudioProps) {
  const [design, setDesign] = useState<PublicMenuDesign>(defaultPublicMenuDesign);
  const [loadedRestaurantId, setLoadedRestaurantId] = useState<string | null>(null);
  const loading = Boolean(restaurantId) && loadedRestaurantId !== restaurantId;
  const [saving, setSaving] = useState(false);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const [activeTab, setActiveTab] = useState<
    'builder' | 'presets' | 'cover' | 'colors' | 'layout' | 'content'
  >('builder');
  const [autoTextSync, setAutoTextSync] = useState(true);

  useEffect(() => {
    if (!restaurantId) {
      return;
    }

    let active = true;

    async function init() {
      const loaded = await loadPublicMenuDesign(supabase, restaurantId!);
      if (active) {
        setDesign(loaded);
        setLoadedRestaurantId(restaurantId);
      }
    }

    void init();

    const unsubscribe = subscribePublicMenuDesign(supabase, restaurantId, (next) => {
      if (active) {
        setDesign(next);
      }
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, [restaurantId]);

  const applyPreset = (preset: PublicMenuPreset) => {
    setFeedback(null);
    setDesign((prev) => ({
      ...preset.design,
      cover_image_url: prev.cover_image_url,
      cover_overlay_opacity: prev.cover_overlay_opacity,
      hero_badge_text: prev.hero_badge_text,
      hero_tagline: prev.hero_tagline,
      hero_cta_text: prev.hero_cta_text,
      specials_title: prev.specials_title,
      footer_note: prev.footer_note,
      menu_columns: prev.menu_columns,
      section_order: prev.section_order,
      hero_elements_order: prev.hero_elements_order,
      section_spacing: prev.section_spacing,
      hero_alignment: prev.hero_alignment,
      show_logo: prev.show_logo,
      show_description: prev.show_description,
      show_address: prev.show_address,
      show_contact_links: prev.show_contact_links,
      show_specials: prev.show_specials,
      show_item_images: prev.show_item_images,
      show_search: prev.show_search,
      show_stats: prev.show_stats,
      show_footer_branding: prev.show_footer_branding,
    }));
  };

  const updateColor = (
    key: (typeof colorFields)[number]['key'],
    value: string
  ) => {
    setFeedback(null);
    setDesign((prev) => {
      const next: PublicMenuDesign = {
        ...prev,
        preset_id: 'custom',
        [key]: value,
      };

      const normalized = expandHex(value, '');
      if (autoTextSync && normalized) {
        if (key === 'bg_color' || key === 'surface_color') {
          const lightBg = isLightColor(normalized);
          next.text_color = lightBg ? '#141720' : '#F8FAFC';
          next.muted_text_color = lightBg ? '#525866' : '#A6ACB8';
        } else if (key === 'accent_color') {
          next.button_text_color = getContrastTextColor(normalized);
        }
      }

      return next;
    });
  };

  const autoFixTextContrast = () => {
    setFeedback(null);
    setDesign((prev) => {
      const lightBg = isLightColor(prev.bg_color);
      return {
        ...prev,
        preset_id: 'custom',
        text_color: lightBg ? '#141720' : '#F8FAFC',
        muted_text_color: lightBg ? '#525866' : '#A6ACB8',
        button_text_color: getContrastTextColor(prev.accent_color),
      };
    });
  };

  const moveItemInList = <T extends string>(
    list: T[],
    index: number,
    direction: -1 | 1
  ): T[] => {
    const nextIndex = index + direction;
    if (nextIndex < 0 || nextIndex >= list.length) return list;
    const copy = [...list];
    const [item] = copy.splice(index, 1);
    copy.splice(nextIndex, 0, item);
    return copy;
  };

  const handleCoverUpload = async (
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = event.target.files?.[0];
    if (!file || !restaurantId) return;

    if (!file.type.startsWith('image/')) {
      setFeedback({
        type: 'error',
        message: 'Please choose an image file (JPG, PNG, or WebP) for your cover.',
      });
      return;
    }

    if (file.size > 6 * 1024 * 1024) {
      setFeedback({
        type: 'error',
        message: 'Cover image must be smaller than 6MB.',
      });
      return;
    }

    setUploadingCover(true);
    setFeedback(null);

    try {
      const ext = file.name.split('.').pop()?.toLowerCase() || 'jpg';
      const filePath = `${restaurantId}/covers/${crypto.randomUUID()}.${ext}`;

      const { error: uploadError } = await supabase.storage
        .from('menu-images')
        .upload(filePath, file, {
          cacheControl: '3600',
          upsert: false,
        });

      if (uploadError) {
        throw uploadError;
      }

      const { data } = supabase.storage
        .from('menu-images')
        .getPublicUrl(filePath);

      if (!data.publicUrl) {
        throw new Error('Could not generate cover photo URL.');
      }

      setDesign((prev) => ({
        ...prev,
        cover_image_url: data.publicUrl,
      }));
      setFeedback({
        type: 'success',
        message: 'Cover image uploaded! Click "Save Public Menu" to publish it live.',
      });
    } catch (err: unknown) {
      setFeedback({
        type: 'error',
        message:
          err instanceof Error
            ? err.message
            : 'Could not upload cover image.',
      });
    } finally {
      setUploadingCover(false);
    }
  };

  const handleSave = async () => {
    if (!restaurantId) return;
    setSaving(true);
    setFeedback(null);

    const result = await savePublicMenuDesign(supabase, restaurantId, design);
    setSaving(false);

    if (result.errorMessage) {
      setFeedback({
        type: 'error',
        message: `Supabase save failed: ${result.errorMessage}. Make sure the latest Supabase SQL migration query has been executed.`,
      });
      return;
    }

    setDesign(result.design);
    setFeedback({
      type: 'success',
      message: 'Public menu design & layout saved and synced live to Supabase.',
    });
  };

  const handleReset = async () => {
    if (!restaurantId) return;
    setSaving(true);
    setFeedback(null);

    const result = await resetPublicMenuDesign(supabase, restaurantId);
    setSaving(false);

    if (result.errorMessage) {
      setFeedback({
        type: 'error',
        message: `Could not reset design: ${result.errorMessage}`,
      });
      return;
    }

    setDesign(result.design);
    setFeedback({
      type: 'success',
      message: 'Public menu reset to Midnight Velvet signature design & default section order.',
    });
  };

  const previewRadius =
    design.card_corner_radius === 'soft'
      ? '14px'
      : design.card_corner_radius === 'pill'
      ? '28px'
      : '22px';

  const previewHeadingFont =
    design.font_pairing === 'serif-editorial'
      ? 'var(--font-display-serif), Georgia, serif'
      : 'var(--font-public-sans), system-ui, sans-serif';

  const previewCentered =
    design.hero_alignment === 'center' ||
    (design.hero_alignment === 'auto' && design.layout_mode === 'magazine-stack');

  const pagePreviewText = ensureReadableTextColor(design.text_color, design.bg_color);
  const pagePreviewMuted = ensureReadableMutedColor(design.muted_text_color, design.bg_color);
  const surfacePreviewBg =
    design.card_style === 'minimal-luxe' ? design.bg_color : design.surface_color;
  const surfacePreviewText = ensureReadableTextColor(design.text_color, surfacePreviewBg);
  const surfacePreviewMuted = ensureReadableMutedColor(
    design.muted_text_color,
    surfacePreviewBg
  );
  const heroPreviewText = design.cover_image_url
    ? '#FFFFFF'
    : ensureReadableTextColor(design.text_color, design.hero_bg_color);
  const heroPreviewMuted = design.cover_image_url
    ? 'rgba(255,255,255,0.84)'
    : ensureReadableMutedColor(design.muted_text_color, design.hero_bg_color);
  const heroPreviewIsDark =
    Boolean(design.cover_image_url) || !isLightColor(design.hero_bg_color);
  const previewButtonText = ensureReadableTextColor(
    design.button_text_color,
    design.accent_color,
    3.0
  );
  const footerPreviewText = getContrastTextColor(design.hero_bg_color);
  const studioAccentText = getContrastTextColor(theme.portal_accent);

  const lowBodyContrast =
    getContrastRatio(design.text_color, design.bg_color) < 3.8 ||
    getContrastRatio(design.text_color, design.surface_color) < 3.8;

  const renderMiniHeroElement = (elementId: HeroElementId) => {
    switch (elementId) {
      case 'logo':
        if (!design.show_logo || !logoUrl) return null;
        return (
          <motion.div layout key="logo" className={previewCentered ? 'flex justify-center' : ''}>
            <img
              src={logoUrl}
              alt={restaurantName}
              referrerPolicy="no-referrer"
              className="h-10 w-10 rounded-2xl object-cover border"
              style={{ borderColor: design.accent_color }}
            />
          </motion.div>
        );
      case 'badge':
        if (!design.hero_badge_text.trim()) return null;
        return (
          <motion.div layout key="badge" className={previewCentered ? 'flex justify-center' : ''}>
            <span
              className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-[10px] font-black uppercase tracking-[0.16em]"
              style={{
                background: `linear-gradient(135deg, ${design.accent_color}, ${design.secondary_accent_color})`,
                color: previewButtonText,
              }}
            >
              <Sparkles className="h-3 w-3" />
              {design.hero_badge_text}
            </span>
          </motion.div>
        );
      case 'headline':
        return (
          <motion.h3
            layout
            key="headline"
            className={`text-xl sm:text-2xl tracking-tight leading-tight ${
              design.font_pairing === 'bold-display' ? 'font-black uppercase' : 'font-black'
            }`}
            style={{
              fontFamily: previewHeadingFont,
              color: heroPreviewText,
            }}
          >
            {restaurantName || 'Your Restaurant'}
          </motion.h3>
        );
      case 'description':
        if (!design.show_description) return null;
        return (
          <motion.p
            layout
            key="description"
            className="text-xs leading-relaxed"
            style={{
              color: heroPreviewMuted,
            }}
          >
            {design.hero_tagline || defaultPublicMenuDesign.hero_tagline}
          </motion.p>
        );
      case 'address':
        if (!design.show_address) return null;
        return (
          <motion.p
            layout
            key="address"
            className="text-[11px] font-semibold"
            style={{ color: heroPreviewMuted }}
          >
            Downtown Main Boulevard · Open Now
          </motion.p>
        );
      case 'contacts':
        if (!design.show_contact_links) return null;
        return (
          <motion.div
            layout
            key="contacts"
            className={`flex flex-wrap gap-1.5 ${previewCentered ? 'justify-center' : ''}`}
          >
            {['Call', 'WhatsApp', 'Website'].map((lbl) => (
              <span
                key={lbl}
                className="rounded-lg border px-2 py-0.5 text-[10px] font-bold"
                style={{
                  borderColor: heroPreviewIsDark
                    ? 'rgba(255,255,255,0.22)'
                    : 'rgba(20,23,32,0.16)',
                  background: heroPreviewIsDark
                    ? 'rgba(255,255,255,0.09)'
                    : 'rgba(255,255,255,0.72)',
                  color: heroPreviewText,
                }}
              >
                {lbl}
              </span>
            ))}
          </motion.div>
        );
      case 'ctas':
        return (
          <motion.div
            layout
            key="ctas"
            className={`flex flex-wrap gap-2 ${previewCentered ? 'justify-center' : ''}`}
          >
            <span
              className="inline-flex items-center rounded-xl px-3.5 py-1.5 text-[11px] font-black shadow-md"
              style={{
                background: `linear-gradient(135deg, ${design.accent_color}, ${design.secondary_accent_color})`,
                color: previewButtonText,
              }}
            >
              {design.hero_cta_text || 'Explore Full Menu'}
            </span>
          </motion.div>
        );
      case 'stats':
        if (!design.show_stats) return null;
        return (
          <motion.div
            layout
            key="stats"
            className={`flex gap-3 text-[10px] font-bold ${
              previewCentered ? 'justify-center' : ''
            }`}
            style={{ color: heroPreviewMuted }}
          >
            <span>28 Dishes</span>
            <span>·</span>
            <span>6 Sections</span>
            <span>·</span>
            <span>4 Specials</span>
          </motion.div>
        );
    }
  };

  const renderMiniSectionPreview = (sectionId: PublicMenuSectionId) => {
    switch (sectionId) {
      case 'hero':
        return (
          <motion.div
            layout
            key="preview-hero"
            className="relative overflow-hidden rounded-2xl p-4 sm:p-5 border"
            style={{
              background: design.hero_bg_color,
              borderColor: `${design.accent_color}30`,
              color: heroPreviewText,
            }}
          >
            {design.cover_image_url ? (
              <>
                <img
                  src={design.cover_image_url}
                  alt="Cover preview"
                  referrerPolicy="no-referrer"
                  className="absolute inset-0 h-full w-full object-cover"
                />
                <div
                  className="absolute inset-0"
                  style={{
                    background: `linear-gradient(135deg, rgba(8,10,16,${
                      design.cover_overlay_opacity / 100
                    }), rgba(8,10,16,${Math.max(
                      0.25,
                      (design.cover_overlay_opacity - 18) / 100
                    )}))`,
                  }}
                />
              </>
            ) : (
              <div
                className="pointer-events-none absolute inset-0"
                style={{
                  background: `radial-gradient(circle at 85% 20%, ${design.accent_color}38, transparent 50%), radial-gradient(circle at 15% 85%, ${design.secondary_accent_color}30, transparent 48%)`,
                }}
              />
            )}

            <div
              className={`relative z-10 flex flex-col gap-4 ${
                previewCentered
                  ? 'items-center text-center'
                  : 'sm:flex-row sm:items-center sm:justify-between'
              }`}
            >
              <div className={`space-y-2 ${previewCentered ? 'max-w-md' : 'max-w-sm'}`}>
                {design.hero_elements_order.map((el) => renderMiniHeroElement(el))}
              </div>

              {design.layout_mode !== 'full-bleed-cover' && (
                <div
                  className="w-full sm:w-52 p-3 border shrink-0"
                  style={{
                    borderRadius: previewRadius,
                    background:
                      design.card_style === 'glass'
                        ? `${design.surface_color}CC`
                        : design.card_style === 'minimal-luxe'
                        ? 'transparent'
                        : design.surface_color,
                    borderColor:
                      design.card_style === 'editorial-border'
                        ? design.accent_color
                        : design.border_color,
                    color: surfacePreviewText,
                  }}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className="text-[9px] font-black uppercase tracking-wider"
                      style={{ color: design.accent_color }}
                    >
                      Signature
                    </span>
                    <span
                      className="text-[11px] font-black tabular-nums"
                      style={{ color: design.accent_color }}
                    >
                      $18.50
                    </span>
                  </div>
                  <p
                    className="mt-1 text-xs font-black"
                    style={{ fontFamily: previewHeadingFont, color: surfacePreviewText }}
                  >
                    Truffle Wagyu Burger
                  </p>
                  <div className="mt-2.5 flex items-center justify-between gap-1">
                    <div className="flex gap-1">
                      {['S', 'M', 'L'].map((sz, idx) => (
                        <span
                          key={sz}
                          className="rounded px-1.5 py-0.5 text-[9px] font-bold border"
                          style={{
                            background: idx === 1 ? design.accent_color : 'transparent',
                            color: idx === 1 ? previewButtonText : surfacePreviewMuted,
                            borderColor: idx === 1 ? design.accent_color : design.border_color,
                          }}
                        >
                          {sz}
                        </span>
                      ))}
                    </div>
                    <span
                      className="rounded-md px-2 py-0.5 text-[9px] font-black"
                      style={{
                        background: `linear-gradient(135deg, ${design.accent_color}, ${design.secondary_accent_color})`,
                        color: previewButtonText,
                      }}
                    >
                      + Add
                    </span>
                  </div>
                </div>
              )}
            </div>
          </motion.div>
        );
      case 'branches':
        return (
          <motion.div
            layout
            key="preview-branches"
            className="flex items-center justify-between rounded-xl border px-3 py-2 text-[11px]"
            style={{
              background: design.surface_color,
              borderColor: design.border_color,
              color: surfacePreviewText,
            }}
          >
            <span className="font-bold opacity-80">Branch Selector</span>
            <span className="font-black" style={{ color: design.accent_color }}>
              Main Branch ▾
            </span>
          </motion.div>
        );
      case 'banners':
        return (
          <motion.div
            layout
            key="preview-banners"
            className="rounded-xl border px-3.5 py-2.5 flex items-center justify-between"
            style={{
              background: `linear-gradient(135deg, ${design.accent_color}22, ${design.secondary_accent_color}22)`,
              borderColor: `${design.accent_color}45`,
              color: pagePreviewText,
            }}
          >
            <span className="text-[11px] font-black">Swipeable Promo Ad Banners</span>
            <div className="flex gap-1">
              <span className="h-1.5 w-4 rounded-full" style={{ background: design.accent_color }} />
              <span className="h-1.5 w-1.5 rounded-full opacity-40" style={{ background: pagePreviewText }} />
              <span className="h-1.5 w-1.5 rounded-full opacity-40" style={{ background: pagePreviewText }} />
            </div>
          </motion.div>
        );
      case 'specials':
        if (!design.show_specials) return null;
        return (
          <motion.div
            layout
            key="preview-specials"
            className="rounded-xl border px-3.5 py-2.5"
            style={{
              background: design.surface_color,
              borderColor: design.border_color,
              color: surfacePreviewText,
            }}
          >
            <p className="text-[11px] font-black" style={{ color: design.accent_color }}>
              {design.specials_title || 'Chef Specials & Active Offers'}
            </p>
          </motion.div>
        );
      case 'categories_nav':
        return (
          <motion.div
            layout
            key="preview-categories-nav"
            className="flex items-center gap-1.5 overflow-hidden rounded-xl border px-2.5 py-2"
            style={{
              background: design.surface_color,
              borderColor: design.border_color,
              color: surfacePreviewText,
            }}
          >
            <span
              className="rounded-lg px-2 py-0.5 text-[10px] font-black"
              style={{ background: design.accent_color, color: previewButtonText }}
            >
              All
            </span>
            {['Starters', 'Burgers', 'Desserts'].map((c) => (
              <span
                key={c}
                className="px-2 py-0.5 text-[10px] font-bold"
                style={{ color: surfacePreviewMuted }}
              >
                {c}
              </span>
            ))}
          </motion.div>
        );
      case 'menu_grid':
        return (
          <motion.div
            layout
            key="preview-menu-grid"
            className={`grid gap-2 ${
              design.menu_columns === 1
                ? 'grid-cols-1'
                : design.menu_columns === 3
                ? 'grid-cols-3'
                : 'grid-cols-2'
            }`}
          >
            {['Signature Dish', 'Chef Plate', ...(design.menu_columns === 3 ? ['Artisan Sweet'] : [])].map((dish) => (
              <div
                key={dish}
                className="rounded-xl border p-2.5"
                style={{
                  borderRadius: previewRadius,
                  background: design.surface_color,
                  borderColor: design.border_color,
                  color: surfacePreviewText,
                }}
              >
                <p className="text-[11px] font-black truncate">{dish}</p>
                <p className="text-[10px] font-bold mt-0.5" style={{ color: design.accent_color }}>
                  $14.00
                </p>
              </div>
            ))}
          </motion.div>
        );
      case 'footer':
        if (!design.show_footer_branding) return null;
        return (
          <motion.div
            layout
            key="preview-footer"
            className="rounded-xl border px-3.5 py-2 flex items-center justify-between text-[10px]"
            style={{
              background: design.hero_bg_color,
              borderColor: design.border_color,
              color: footerPreviewText,
            }}
          >
            <span className="font-bold">{restaurantName || 'Your Restaurant'}</span>
            <span className="opacity-80">Footer & Socials</span>
          </motion.div>
        );
    }
  };

  return (
    <MotionConfig reducedMotion="user">
      <div
        className="relative overflow-hidden rounded-[32px] border shadow-sm"
        style={{
          background: theme.portal_surface,
          borderColor: theme.portal_border,
          color: theme.portal_text,
        }}
      >
        <div className="p-5 sm:p-7">
          {/* STUDIO HEADER */}
          <div className="mb-6 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex items-start gap-4">
              <div
                className="flex h-13 w-13 shrink-0 items-center justify-center rounded-2xl border"
                style={{
                  borderColor: theme.portal_border,
                  background: `linear-gradient(135deg, ${design.accent_color}25, ${design.secondary_accent_color}20)`,
                  color: theme.portal_accent,
                }}
              >
                <Sparkles className="h-6 w-6" />
              </div>

              <div>
                <p
                  className="text-[10px] font-black uppercase tracking-[0.2em]"
                  style={{ color: theme.portal_accent }}
                >
                  Standalone Public Storefront Designer
                </p>
                <h2 className="mt-1 text-2xl font-black tracking-tight">
                  Public Menu Studio
                </h2>
                <p className="mt-1 max-w-2xl text-xs leading-relaxed opacity-75">
                  Drag and drop sections, reorder hero elements, customize covers, colors, typography, and animation energy — synced live directly with Supabase.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {restaurantSlug && (
                <Link
                  href={`/menu/${restaurantSlug}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-2 rounded-2xl border px-4 py-2.5 text-xs font-bold transition hover:opacity-85 whitespace-nowrap"
                  style={{
                    borderColor: theme.portal_border,
                    background: theme.portal_background,
                    color: theme.portal_text,
                  }}
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                  Open Live Menu
                </Link>
              )}

              <button
                type="button"
                onClick={handleReset}
                disabled={saving || loading}
                className="inline-flex items-center gap-1.5 rounded-2xl border px-4 py-2.5 text-xs font-bold transition hover:opacity-85 disabled:opacity-50 whitespace-nowrap"
                style={{
                  borderColor: theme.portal_border,
                  background: theme.portal_background,
                  color: theme.portal_text,
                }}
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reset Default
              </button>

              <motion.button
                whileHover={{ y: -1 }}
                whileTap={{ scale: 0.97 }}
                type="button"
                onClick={handleSave}
                disabled={saving || loading || !restaurantId}
                className="inline-flex items-center gap-2 rounded-2xl px-5 py-2.5 text-xs font-black shadow-lg transition hover:opacity-95 disabled:opacity-50 whitespace-nowrap"
                style={{
                  background: `linear-gradient(135deg, ${design.accent_color}, ${design.secondary_accent_color})`,
                  color: previewButtonText,
                }}
              >
                <Save className="h-3.5 w-3.5" />
                {saving ? 'Publishing...' : 'Save Public Menu'}
              </motion.button>
            </div>
          </div>

          {/* LIVE INTERACTIVE STOREFRONT STRUCTURE PREVIEW */}
          <div
            className="mb-7 overflow-hidden rounded-[28px] border p-3.5 sm:p-5 shadow-xl"
            style={{
              background: design.bg_color,
              borderColor: design.border_color,
              color: pagePreviewText,
            }}
          >
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-[10px] font-black uppercase tracking-[0.16em] opacity-80">
              <span>Live Page Structure Preview ({design.section_spacing} spacing)</span>
              <span style={{ color: design.accent_color }}>
                {design.layout_mode} · {design.animation_intensity} motion
              </span>
            </div>

            <div
              className={`flex flex-col ${
                design.section_spacing === 'compact'
                  ? 'gap-2'
                  : design.section_spacing === 'airy'
                  ? 'gap-4'
                  : 'gap-2.5'
              }`}
            >
              {design.section_order.map((sectionId) => renderMiniSectionPreview(sectionId))}
            </div>
          </div>

          {/* STUDIO TABS */}
          <div
            className="mb-6 flex items-center gap-1.5 overflow-x-auto rounded-2xl border p-1.5 no-scrollbar"
            style={{
              background: theme.portal_background,
              borderColor: theme.portal_border,
            }}
          >
            {[
              { id: 'builder', label: 'Drag & Drop Builder', icon: MousePointerClick },
              { id: 'presets', label: 'Presets', icon: Sparkles },
              { id: 'cover', label: 'Cover Photo', icon: ImagePlus },
              { id: 'colors', label: 'Custom Colors', icon: Palette },
              { id: 'layout', label: 'Layout & Motion', icon: LayoutTemplate },
              { id: 'content', label: 'Text & Sections', icon: Sliders },
            ].map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id as typeof activeTab)}
                  className="relative inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-black transition whitespace-nowrap"
                  style={{
                    color: active ? studioAccentText : theme.portal_text,
                  }}
                >
                  {active && (
                    <motion.span
                      layoutId="studio-active-tab"
                      transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                      className="absolute inset-0 rounded-xl"
                      style={{ background: theme.portal_accent }}
                    />
                  )}
                  <Icon className="relative z-10 h-3.5 w-3.5 shrink-0" />
                  <span className="relative z-10">{tab.label}</span>
                </button>
              );
            })}
          </div>

          <AnimatePresence mode="wait">
            {/* TAB 0: DRAG & DROP PAGE BUILDER */}
            {activeTab === 'builder' && (
              <motion.div
                key="tab-builder"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.2 }}
                className="grid gap-6 lg:grid-cols-[1.2fr_0.8fr]"
              >
                {/* LEFT: DRAGGABLE PAGE SECTIONS */}
                <div
                  className="rounded-2xl border p-5"
                  style={{
                    background: theme.portal_background,
                    borderColor: theme.portal_border,
                  }}
                >
                  <div className="mb-4 flex items-center justify-between gap-3">
                    <div>
                      <p className="text-xs font-black uppercase tracking-[0.16em] opacity-80">
                        Page Section Order (Drag to Reorder)
                      </p>
                      <p className="mt-0.5 text-xs opacity-65">
                        Drag any section card up or down to arrange your customer menu flow.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setDesign((prev) => ({
                          ...prev,
                          section_order: [...DEFAULT_SECTION_ORDER],
                        }))
                      }
                      className="rounded-xl border px-3 py-1.5 text-[11px] font-bold hover:opacity-80"
                      style={{
                        borderColor: theme.portal_border,
                        background: theme.portal_surface,
                      }}
                    >
                      Reset Order
                    </button>
                  </div>

                  <Reorder.Group
                    axis="y"
                    values={design.section_order}
                    onReorder={(nextOrder) =>
                      setDesign((prev) => ({ ...prev, section_order: nextOrder }))
                    }
                    className="space-y-2.5"
                  >
                    {design.section_order.map((sectionId, idx) => {
                      const meta = SECTION_META[sectionId];
                      const toggleKey = meta.toggleKey;
                      const isVisible = toggleKey ? Boolean(design[toggleKey]) : true;

                      return (
                        <Reorder.Item
                          key={sectionId}
                          value={sectionId}
                          whileDrag={{
                            scale: 1.02,
                            boxShadow: '0 18px 35px -12px rgba(0,0,0,0.28)',
                          }}
                          className="flex cursor-grab active:cursor-grabbing items-center justify-between gap-3 rounded-2xl border p-3.5 transition-colors"
                          style={{
                            background: theme.portal_surface,
                            borderColor: isVisible
                              ? theme.portal_border
                              : `${theme.portal_border}88`,
                            opacity: isVisible ? 1 : 0.6,
                          }}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <span
                              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border"
                              style={{
                                borderColor: theme.portal_border,
                                background: theme.portal_background,
                                color: theme.portal_accent,
                              }}
                            >
                              <GripVertical className="h-4 w-4" />
                            </span>

                            <div className="min-w-0">
                              <div className="flex items-center gap-2">
                                <span
                                  className="text-[10px] font-black tabular-nums rounded-md px-1.5 py-0.5"
                                  style={{
                                    background: theme.portal_accent_soft,
                                    color: theme.portal_accent,
                                  }}
                                >
                                  {idx + 1}
                                </span>
                                <p className="text-xs sm:text-sm font-black truncate">
                                  {meta.title}
                                </p>
                              </div>
                              <p className="mt-0.5 text-[11px] opacity-65 truncate">
                                {meta.subtitle}
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() =>
                                setDesign((prev) => ({
                                  ...prev,
                                  section_order: moveItemInList(
                                    prev.section_order,
                                    idx,
                                    -1
                                  ),
                                }))
                              }
                              aria-label={`Move ${meta.title} up`}
                              className="flex h-8 w-8 items-center justify-center rounded-xl border disabled:opacity-30 hover:opacity-85"
                              style={{
                                borderColor: theme.portal_border,
                                background: theme.portal_background,
                              }}
                            >
                              <ArrowUp className="h-3.5 w-3.5" />
                            </button>

                            <button
                              type="button"
                              disabled={idx === design.section_order.length - 1}
                              onClick={() =>
                                setDesign((prev) => ({
                                  ...prev,
                                  section_order: moveItemInList(
                                    prev.section_order,
                                    idx,
                                    1
                                  ),
                                }))
                              }
                              aria-label={`Move ${meta.title} down`}
                              className="flex h-8 w-8 items-center justify-center rounded-xl border disabled:opacity-30 hover:opacity-85"
                              style={{
                                borderColor: theme.portal_border,
                                background: theme.portal_background,
                              }}
                            >
                              <ArrowDown className="h-3.5 w-3.5" />
                            </button>

                            {toggleKey && (
                              <button
                                type="button"
                                onClick={() =>
                                  setDesign((prev) => ({
                                    ...prev,
                                    [toggleKey]: !isVisible,
                                  }))
                                }
                                aria-label={isVisible ? `Hide ${meta.title}` : `Show ${meta.title}`}
                                className="flex h-8 w-8 items-center justify-center rounded-xl border transition"
                                style={{
                                  borderColor: isVisible
                                    ? theme.portal_accent
                                    : theme.portal_border,
                                  background: isVisible
                                    ? theme.portal_accent_soft
                                    : theme.portal_background,
                                  color: isVisible
                                    ? theme.portal_accent
                                    : theme.portal_text,
                                }}
                              >
                                {isVisible ? (
                                  <Eye className="h-3.5 w-3.5" />
                                ) : (
                                  <EyeOff className="h-3.5 w-3.5" />
                                )}
                              </button>
                            )}
                          </div>
                        </Reorder.Item>
                      );
                    })}
                  </Reorder.Group>
                </div>

                {/* RIGHT: HERO ELEMENT ORDER + SPACING + ALIGNMENT */}
                <div className="space-y-5">
                  <div
                    className="rounded-2xl border p-5"
                    style={{
                      background: theme.portal_background,
                      borderColor: theme.portal_border,
                    }}
                  >
                    <div className="mb-3 flex items-center justify-between gap-2">
                      <div>
                        <p className="text-xs font-black uppercase tracking-[0.16em] opacity-80">
                          Hero Element Stack
                        </p>
                        <p className="mt-0.5 text-[11px] opacity-65">
                          Drag items inside your Hero block.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setDesign((prev) => ({
                            ...prev,
                            hero_elements_order: [...DEFAULT_HERO_ELEMENTS_ORDER],
                          }))
                        }
                        className="rounded-xl border px-2.5 py-1 text-[10px] font-bold hover:opacity-80"
                        style={{
                          borderColor: theme.portal_border,
                          background: theme.portal_surface,
                        }}
                      >
                        Reset
                      </button>
                    </div>

                    <Reorder.Group
                      axis="y"
                      values={design.hero_elements_order}
                      onReorder={(nextHero) =>
                        setDesign((prev) => ({
                          ...prev,
                          hero_elements_order: nextHero,
                        }))
                      }
                      className="space-y-2"
                    >
                      {design.hero_elements_order.map((elId, idx) => {
                        const meta = HERO_ELEMENT_META[elId];
                        const toggleKey = meta.toggleKey;
                        const visible = toggleKey ? Boolean(design[toggleKey]) : true;

                        return (
                          <Reorder.Item
                            key={elId}
                            value={elId}
                            whileDrag={{ scale: 1.02 }}
                            className="flex cursor-grab active:cursor-grabbing items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs font-bold"
                            style={{
                              background: theme.portal_surface,
                              borderColor: theme.portal_border,
                              opacity: visible ? 1 : 0.55,
                            }}
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <GripVertical
                                className="h-3.5 w-3.5 shrink-0"
                                style={{ color: theme.portal_accent }}
                              />
                              <span className="truncate">{meta.title}</span>
                            </div>

                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                disabled={idx === 0}
                                onClick={() =>
                                  setDesign((prev) => ({
                                    ...prev,
                                    hero_elements_order: moveItemInList(
                                      prev.hero_elements_order,
                                      idx,
                                      -1
                                    ),
                                  }))
                                }
                                className="rounded-lg border p-1 disabled:opacity-30"
                                style={{ borderColor: theme.portal_border }}
                              >
                                <ArrowUp className="h-3 w-3" />
                              </button>
                              <button
                                type="button"
                                disabled={idx === design.hero_elements_order.length - 1}
                                onClick={() =>
                                  setDesign((prev) => ({
                                    ...prev,
                                    hero_elements_order: moveItemInList(
                                      prev.hero_elements_order,
                                      idx,
                                      1
                                    ),
                                  }))
                                }
                                className="rounded-lg border p-1 disabled:opacity-30"
                                style={{ borderColor: theme.portal_border }}
                              >
                                <ArrowDown className="h-3 w-3" />
                              </button>
                              {toggleKey && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setDesign((prev) => ({
                                      ...prev,
                                      [toggleKey]: !visible,
                                    }))
                                  }
                                  className="rounded-lg border p-1"
                                  style={{
                                    borderColor: visible
                                      ? theme.portal_accent
                                      : theme.portal_border,
                                    color: visible
                                      ? theme.portal_accent
                                      : theme.portal_text,
                                  }}
                                >
                                  {visible ? (
                                    <Eye className="h-3 w-3" />
                                  ) : (
                                    <EyeOff className="h-3 w-3" />
                                  )}
                                </button>
                              )}
                            </div>
                          </Reorder.Item>
                        );
                      })}
                    </Reorder.Group>
                  </div>

                  {/* SPACING & ALIGNMENT */}
                  <div
                    className="rounded-2xl border p-5 space-y-4"
                    style={{
                      background: theme.portal_background,
                      borderColor: theme.portal_border,
                    }}
                  >
                    <div>
                      <p className="mb-2 text-xs font-black uppercase tracking-[0.16em] opacity-80">
                        Section Breathing Spacing
                      </p>
                      <div className="grid grid-cols-3 gap-2">
                        {spacingOptions.map((sp) => {
                          const selected = design.section_spacing === sp.id;
                          return (
                            <button
                              key={sp.id}
                              type="button"
                              onClick={() =>
                                setDesign((prev) => ({
                                  ...prev,
                                  section_spacing: sp.id,
                                }))
                              }
                              className="rounded-xl border p-2.5 text-left transition"
                              style={{
                                borderColor: selected
                                  ? theme.portal_accent
                                  : theme.portal_border,
                                background: selected
                                  ? theme.portal_accent_soft
                                  : theme.portal_surface,
                              }}
                            >
                              <p className="text-xs font-black">{sp.label}</p>
                              <p className="mt-0.5 text-[10px] opacity-65">{sp.hint}</p>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div>
                      <p className="mb-2 text-xs font-black uppercase tracking-[0.16em] opacity-80">
                        Hero Content Alignment
                      </p>
                      <div className="grid grid-cols-3 gap-2">
                        {(
                          [
                            { id: 'auto', label: 'Auto Preset', icon: LayoutTemplate },
                            { id: 'left', label: 'Left Aligned', icon: AlignLeft },
                            { id: 'center', label: 'Centered', icon: AlignCenter },
                          ] as Array<{
                            id: HeroAlignment;
                            label: string;
                            icon: typeof LayoutTemplate;
                          }>
                        ).map((opt) => {
                          const Icon = opt.icon;
                          const selected = design.hero_alignment === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() =>
                                setDesign((prev) => ({
                                  ...prev,
                                  hero_alignment: opt.id,
                                }))
                              }
                              className="flex items-center justify-center gap-1.5 rounded-xl border py-2.5 px-2 text-xs font-bold transition"
                              style={{
                                borderColor: selected
                                  ? theme.portal_accent
                                  : theme.portal_border,
                                background: selected
                                  ? theme.portal_accent_soft
                                  : theme.portal_surface,
                              }}
                            >
                              <Icon className="h-3.5 w-3.5 shrink-0" />
                              <span className="truncate">{opt.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </div>
              </motion.div>
            )}

            {/* TAB 1: PRESETS */}
            {activeTab === 'presets' && (
              <motion.div
                key="tab-presets"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.2 }}
                className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4"
              >
                {publicMenuPresets.map((preset) => {
                  const isSelected = design.preset_id === preset.id;
                  return (
                    <motion.button
                      key={preset.id}
                      whileHover={{ y: -3 }}
                      whileTap={{ scale: 0.98 }}
                      type="button"
                      onClick={() => applyPreset(preset)}
                      className="group relative overflow-hidden rounded-2xl border p-3.5 text-left transition hover:shadow-lg"
                      style={{
                        background: preset.design.bg_color,
                        borderColor: isSelected
                          ? preset.design.accent_color
                          : theme.portal_border,
                        boxShadow: isSelected
                          ? `0 0 0 2px ${preset.design.accent_color}`
                          : undefined,
                      }}
                    >
                      <div
                        className="h-14 rounded-xl p-2.5 flex items-start justify-between"
                        style={{
                          background: `linear-gradient(135deg, ${preset.design.hero_bg_color}, ${preset.design.accent_color}35)`,
                          border: `1px solid ${preset.design.border_color}`,
                        }}
                      >
                        <div className="flex gap-1.5">
                          <span
                            className="h-3.5 w-3.5 rounded-full border border-white/25"
                            style={{ background: preset.design.accent_color }}
                          />
                          <span
                            className="h-3.5 w-3.5 rounded-full border border-white/25"
                            style={{ background: preset.design.secondary_accent_color }}
                          />
                          <span
                            className="h-3.5 w-3.5 rounded-full border border-white/25"
                            style={{ background: preset.design.surface_color }}
                          />
                        </div>
                        {isSelected && (
                          <span
                            className="inline-flex h-5 w-5 items-center justify-center rounded-full"
                            style={{
                              background: preset.design.accent_color,
                              color: preset.design.button_text_color,
                            }}
                          >
                            <Check className="h-3 w-3" />
                          </span>
                        )}
                      </div>

                      <div className="mt-3">
                        <p
                          className="text-sm font-black"
                          style={{
                            color: ensureReadableTextColor(
                              preset.design.text_color,
                              preset.design.bg_color
                            ),
                          }}
                        >
                          {preset.name}
                        </p>
                        <p
                          className="mt-0.5 text-[11px] leading-snug line-clamp-2"
                          style={{
                            color: ensureReadableMutedColor(
                              preset.design.muted_text_color,
                              preset.design.bg_color
                            ),
                          }}
                        >
                          {preset.subtitle}
                        </p>
                      </div>
                    </motion.button>
                  );
                })}
              </motion.div>
            )}

            {/* TAB 2: COVER PHOTO */}
            {activeTab === 'cover' && (
              <motion.div
                key="tab-cover"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.2 }}
                className="grid gap-6 lg:grid-cols-[1.15fr_0.85fr]"
              >
                <div
                  className="rounded-2xl border p-5"
                  style={{
                    background: theme.portal_background,
                    borderColor: theme.portal_border,
                  }}
                >
                  <label className="block text-xs font-black uppercase tracking-[0.14em] opacity-75">
                    Upload Cover Photography
                  </label>
                  <p className="mt-1 text-xs opacity-65">
                    Shown behind your restaurant hero banner on desktop & mobile. Wide landscape images look best (max 6MB).
                  </p>

                  <div className="mt-4 flex flex-wrap items-center gap-3">
                    <label
                      className="inline-flex cursor-pointer items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-black transition hover:opacity-90"
                      style={{
                        background: theme.portal_accent,
                        color: studioAccentText,
                      }}
                    >
                      <Upload className="h-4 w-4" />
                      {uploadingCover ? 'Uploading...' : 'Upload Cover Image'}
                      <input
                        type="file"
                        accept="image/*"
                        disabled={uploadingCover || !restaurantId}
                        onChange={handleCoverUpload}
                        className="hidden"
                      />
                    </label>

                    {design.cover_image_url && (
                      <button
                        type="button"
                        onClick={() =>
                          setDesign((prev) => ({
                            ...prev,
                            cover_image_url: null,
                          }))
                        }
                        className="inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2.5 text-xs font-bold text-red-500 transition hover:bg-red-500/10"
                        style={{ borderColor: theme.portal_border }}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Remove Cover
                      </button>
                    )}
                  </div>

                  <div className="mt-5">
                    <label className="mb-1.5 block text-xs font-bold opacity-80">
                      Or paste an image URL
                    </label>
                    <input
                      type="url"
                      value={design.cover_image_url || ''}
                      onChange={(e) =>
                        setDesign((prev) => ({
                          ...prev,
                          cover_image_url: e.target.value.trim() || null,
                        }))
                      }
                      placeholder="https://images.unsplash.com/..."
                      className="w-full rounded-xl border px-3.5 py-2.5 text-sm outline-none"
                      style={{
                        background: theme.portal_surface,
                        borderColor: theme.portal_border,
                        color: theme.portal_text,
                      }}
                    />
                  </div>

                  <div className="mt-5">
                    <div className="mb-2 flex items-center justify-between text-xs font-bold">
                      <span>Cover Overlay Darkness</span>
                      <span className="tabular-nums">{design.cover_overlay_opacity}%</span>
                    </div>
                    <input
                      type="range"
                      min={15}
                      max={90}
                      step={5}
                      value={design.cover_overlay_opacity}
                      onChange={(e) =>
                        setDesign((prev) => ({
                          ...prev,
                          cover_overlay_opacity: Number(e.target.value),
                        }))
                      }
                      className="w-full accent-[var(--portal-accent)]"
                    />
                  </div>
                </div>

                <div
                  className="relative overflow-hidden rounded-2xl border min-h-[220px] flex items-center justify-center"
                  style={{
                    background: design.hero_bg_color,
                    borderColor: theme.portal_border,
                    color: getContrastTextColor(design.hero_bg_color),
                  }}
                >
                  {design.cover_image_url ? (
                    <>
                      <img
                        src={design.cover_image_url}
                        alt="Selected restaurant cover"
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover"
                      />
                      <div
                        className="absolute inset-0 flex items-end p-4"
                        style={{
                          background: `rgba(8,10,16,${design.cover_overlay_opacity / 100})`,
                        }}
                      >
                        <span className="text-xs font-bold text-white">
                          Overlay strength: {design.cover_overlay_opacity}%
                        </span>
                      </div>
                    </>
                  ) : (
                    <div className="p-6 text-center">
                      <ImagePlus className="mx-auto h-8 w-8 mb-2 opacity-80" />
                      <p className="text-xs font-bold opacity-90">
                        No cover photo selected
                      </p>
                      <p className="mt-1 text-[11px] opacity-70">
                        Animated aura mesh gradients will render instead.
                      </p>
                    </div>
                  )}
                </div>
              </motion.div>
            )}

            {/* TAB 3: CUSTOM COLORS */}
            {activeTab === 'colors' && (
              <motion.div
                key="tab-colors"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.2 }}
                className="space-y-4"
              >
                <div
                  className="flex flex-col gap-3 rounded-2xl border p-4 sm:flex-row sm:items-center sm:justify-between"
                  style={{
                    background: theme.portal_background,
                    borderColor: theme.portal_border,
                  }}
                >
                  <div className="min-w-0">
                    <p className="text-xs font-black">
                      Smart Background-to-Text Contrast
                    </p>
                    <p className="mt-0.5 text-[11px] opacity-70">
                      Automatically switches Main Text, Muted Copy, and Button Text between dark &amp; white when backgrounds change — or customize any text color manually below.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      role="switch"
                      aria-checked={autoTextSync}
                      onClick={() => setAutoTextSync((v) => !v)}
                      className="inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-bold transition"
                      style={{
                        borderColor: autoTextSync
                          ? theme.portal_accent
                          : theme.portal_border,
                        background: autoTextSync
                          ? theme.portal_accent_soft
                          : theme.portal_surface,
                      }}
                    >
                      <span>Auto-adapt text</span>
                      <span
                        className={`relative inline-flex h-4 w-7 items-center rounded-full transition-colors ${
                          autoTextSync ? '' : 'bg-black/20'
                        }`}
                        style={{
                          background: autoTextSync ? theme.portal_accent : undefined,
                        }}
                      >
                        <span
                          className={`inline-block h-3 w-3 transform rounded-full bg-white shadow transition-transform ${
                            autoTextSync ? 'translate-x-3.5' : 'translate-x-0.5'
                          }`}
                        />
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={autoFixTextContrast}
                      className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-black transition hover:opacity-90"
                      style={{
                        background: theme.portal_accent,
                        color: studioAccentText,
                      }}
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      Auto-Fix Contrast
                    </button>
                  </div>
                </div>

                {lowBodyContrast && (
                  <div
                    className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border px-4 py-3 text-xs font-bold"
                    style={{
                      background: 'rgba(245,158,11,0.12)',
                      borderColor: 'rgba(245,158,11,0.45)',
                      color: theme.portal_text,
                    }}
                  >
                    <span>
                      Tip: Your chosen Main Text color has low contrast against Page Background or Card Surface. The live menu automatically protects readability, or click &ldquo;Auto-Fix Contrast&rdquo; to update the saved colors.
                    </span>
                  </div>
                )}

                <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
                  {colorFields.map((field) => {
                    const currentValue = design[field.key];
                    const pickerHex = expandHex(currentValue, '#141720');
                    return (
                      <div
                        key={field.key}
                        className="min-w-0 rounded-2xl border p-3.5"
                        style={{
                          background: theme.portal_background,
                          borderColor: theme.portal_border,
                        }}
                      >
                        <div className="flex items-center justify-between gap-3">
                          <div className="min-w-0">
                            <p className="text-xs font-black">{field.label}</p>
                            <p className="text-[11px] opacity-65 truncate">
                              {field.hint}
                            </p>
                          </div>
                          <input
                            type="color"
                            aria-label={field.label}
                            value={pickerHex}
                            onChange={(e) => updateColor(field.key, e.target.value)}
                            className="h-10 w-12 shrink-0 cursor-pointer rounded-xl border bg-transparent p-0.5"
                            style={{ borderColor: theme.portal_border }}
                          />
                        </div>
                        <input
                          type="text"
                          value={currentValue}
                          onChange={(e) => updateColor(field.key, e.target.value)}
                          aria-label={`${field.label} hex code`}
                          className="mt-2.5 w-full rounded-xl border px-3 py-1.5 font-mono text-xs uppercase outline-none"
                          style={{
                            background: theme.portal_surface,
                            borderColor: theme.portal_border,
                            color: theme.portal_text,
                          }}
                        />
                      </div>
                    );
                  })}
                </div>
              </motion.div>
            )}

            {/* TAB 4: LAYOUT & MOTION */}
            {activeTab === 'layout' && (
              <motion.div
                key="tab-layout"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.2 }}
                className="space-y-6"
              >
                <div>
                  <p className="mb-3 flex items-center gap-2 text-xs font-black uppercase tracking-[0.16em] opacity-75">
                    <LayoutTemplate className="h-3.5 w-3.5" />
                    Hero Showcase Layout
                  </p>
                  <div className="grid gap-3 sm:grid-cols-3">
                    {layoutOptions.map((option) => {
                      const selected = design.layout_mode === option.id;
                      return (
                        <button
                          key={option.id}
                          type="button"
                          onClick={() =>
                            setDesign((prev) => ({
                              ...prev,
                              layout_mode: option.id,
                            }))
                          }
                          className="rounded-2xl border p-4 text-left transition"
                          style={{
                            borderColor: selected
                              ? theme.portal_accent
                              : theme.portal_border,
                            background: selected
                              ? theme.portal_accent_soft
                              : theme.portal_background,
                          }}
                        >
                          <p className="text-sm font-black">{option.label}</p>
                          <p className="mt-1 text-xs opacity-70">{option.description}</p>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <p className="mb-3 flex items-center gap-2 text-xs font-black uppercase tracking-[0.16em] opacity-75">
                    <Layers className="h-3.5 w-3.5" />
                    Dish Card Style
                  </p>
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    {cardStyleOptions.map((option) => {
                      const selected = design.card_style === option.id;
                      return (
                        <button
                          key={option.id}
                          type="button"
                          onClick={() =>
                            setDesign((prev) => ({
                              ...prev,
                              card_style: option.id,
                            }))
                          }
                          className="rounded-2xl border p-4 text-left transition"
                          style={{
                            borderColor: selected
                              ? theme.portal_accent
                              : theme.portal_border,
                            background: selected
                              ? theme.portal_accent_soft
                              : theme.portal_background,
                          }}
                        >
                          <p className="text-sm font-black">{option.label}</p>
                          <p className="mt-1 text-xs opacity-70">{option.description}</p>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid gap-5 lg:grid-cols-3">
                  <div>
                    <p className="mb-2.5 flex items-center gap-2 text-xs font-black uppercase tracking-[0.16em] opacity-75">
                      <Type className="h-3.5 w-3.5" />
                      Typography Pairing
                    </p>
                    <div className="space-y-2">
                      {fontOptions.map((option) => {
                        const selected = design.font_pairing === option.id;
                        return (
                          <button
                            key={option.id}
                            type="button"
                            onClick={() =>
                              setDesign((prev) => ({
                                ...prev,
                                font_pairing: option.id,
                              }))
                            }
                            className="flex w-full items-center justify-between rounded-xl border px-3.5 py-2.5 text-left text-xs font-bold transition"
                            style={{
                              borderColor: selected
                                ? theme.portal_accent
                                : theme.portal_border,
                              background: selected
                                ? theme.portal_accent_soft
                                : theme.portal_background,
                            }}
                          >
                            <span>{option.label}</span>
                            <span className="opacity-60">{option.sample}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <p className="mb-2.5 text-xs font-black uppercase tracking-[0.16em] opacity-75">
                      Corner Geometry & Grid
                    </p>
                    <div className="space-y-2">
                      <div className="grid grid-cols-3 gap-2">
                        {cornerOptions.map((option) => {
                          const selected = design.card_corner_radius === option.id;
                          return (
                            <button
                              key={option.id}
                              type="button"
                              onClick={() =>
                                setDesign((prev) => ({
                                  ...prev,
                                  card_corner_radius: option.id,
                                }))
                              }
                              className="rounded-xl border px-2 py-2.5 text-xs font-bold transition"
                              style={{
                                borderColor: selected
                                  ? theme.portal_accent
                                  : theme.portal_border,
                                background: selected
                                  ? theme.portal_accent_soft
                                  : theme.portal_background,
                              }}
                            >
                              {option.label}
                            </button>
                          );
                        })}
                      </div>

                      <p className="pt-2 text-[11px] font-bold opacity-70">
                        Desktop Menu Columns
                      </p>
                      <div className="grid grid-cols-3 gap-2">
                        {([1, 2, 3] as const).map((cols) => {
                          const selected = design.menu_columns === cols;
                          return (
                            <button
                              key={cols}
                              type="button"
                              onClick={() =>
                                setDesign((prev) => ({
                                  ...prev,
                                  menu_columns: cols,
                                }))
                              }
                              className="rounded-xl border py-2.5 text-xs font-black transition"
                              style={{
                                borderColor: selected
                                  ? theme.portal_accent
                                  : theme.portal_border,
                                background: selected
                                  ? theme.portal_accent_soft
                                  : theme.portal_background,
                              }}
                            >
                              {cols} Col{cols > 1 ? 's' : ''}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>

                  <div>
                    <p className="mb-2.5 text-xs font-black uppercase tracking-[0.16em] opacity-75">
                      Animation Energy
                    </p>
                    <div className="space-y-2">
                      {animationOptions.map((option) => {
                        const selected = design.animation_intensity === option.id;
                        return (
                          <button
                            key={option.id}
                            type="button"
                            onClick={() =>
                              setDesign((prev) => ({
                                ...prev,
                                animation_intensity: option.id,
                              }))
                            }
                            className="flex w-full items-center justify-between rounded-xl border px-3.5 py-2.5 text-left transition"
                            style={{
                              borderColor: selected
                                ? theme.portal_accent
                                : theme.portal_border,
                              background: selected
                                ? theme.portal_accent_soft
                                : theme.portal_background,
                            }}
                          >
                            <span className="text-xs font-black">{option.label}</span>
                            <span className="text-[11px] opacity-65">{option.detail}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </motion.div>
            )}

            {/* TAB 5: CUSTOM COPY & VISIBILITY */}
            {activeTab === 'content' && (
              <motion.div
                key="tab-content"
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.2 }}
                className="grid gap-6 lg:grid-cols-2"
              >
                <div
                  className="space-y-4 rounded-2xl border p-5"
                  style={{
                    background: theme.portal_background,
                    borderColor: theme.portal_border,
                  }}
                >
                  <p className="text-xs font-black uppercase tracking-[0.16em] opacity-75">
                    Custom Headlines & Callouts
                  </p>

                  <div>
                    <label className="mb-1.5 block text-xs font-bold">
                      Hero Eyebrow Badge
                    </label>
                    <input
                      type="text"
                      value={design.hero_badge_text}
                      onChange={(e) =>
                        setDesign((prev) => ({
                          ...prev,
                          hero_badge_text: e.target.value,
                        }))
                      }
                      placeholder="Kitchen Open Now"
                      className="w-full rounded-xl border px-3.5 py-2.5 text-sm outline-none"
                      style={{
                        background: theme.portal_surface,
                        borderColor: theme.portal_border,
                        color: theme.portal_text,
                      }}
                    />
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-bold">
                      Hero Tagline
                    </label>
                    <input
                      type="text"
                      value={design.hero_tagline}
                      onChange={(e) =>
                        setDesign((prev) => ({
                          ...prev,
                          hero_tagline: e.target.value,
                        }))
                      }
                      placeholder="Crafted to order, served fresh from our kitchen..."
                      className="w-full rounded-xl border px-3.5 py-2.5 text-sm outline-none"
                      style={{
                        background: theme.portal_surface,
                        borderColor: theme.portal_border,
                        color: theme.portal_text,
                      }}
                    />
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label className="mb-1.5 block text-xs font-bold">
                        Hero CTA Button Text
                      </label>
                      <input
                        type="text"
                        value={design.hero_cta_text}
                        onChange={(e) =>
                          setDesign((prev) => ({
                            ...prev,
                            hero_cta_text: e.target.value,
                          }))
                        }
                        placeholder="Explore Full Menu"
                        className="w-full rounded-xl border px-3.5 py-2.5 text-sm outline-none"
                        style={{
                          background: theme.portal_surface,
                          borderColor: theme.portal_border,
                          color: theme.portal_text,
                        }}
                      />
                    </div>

                    <div>
                      <label className="mb-1.5 block text-xs font-bold">
                        Specials Section Heading
                      </label>
                      <input
                        type="text"
                        value={design.specials_title}
                        onChange={(e) =>
                          setDesign((prev) => ({
                            ...prev,
                            specials_title: e.target.value,
                          }))
                        }
                        placeholder="Chef Specials & Active Offers"
                        className="w-full rounded-xl border px-3.5 py-2.5 text-sm outline-none"
                        style={{
                          background: theme.portal_surface,
                          borderColor: theme.portal_border,
                          color: theme.portal_text,
                        }}
                      />
                    </div>
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-bold">
                      Optional Footer Note (hours, allergen notice, Wi-Fi...)
                    </label>
                    <textarea
                      rows={2}
                      value={design.footer_note}
                      onChange={(e) =>
                        setDesign((prev) => ({
                          ...prev,
                          footer_note: e.target.value,
                        }))
                      }
                      placeholder="Open daily 11:00 AM – 11:30 PM • Free Wi-Fi available for dine-in guests"
                      className="w-full resize-none rounded-xl border px-3.5 py-2.5 text-sm outline-none"
                      style={{
                        background: theme.portal_surface,
                        borderColor: theme.portal_border,
                        color: theme.portal_text,
                      }}
                    />
                  </div>
                </div>

                <div
                  className="rounded-2xl border p-5"
                  style={{
                    background: theme.portal_background,
                    borderColor: theme.portal_border,
                  }}
                >
                  <p className="mb-3 text-xs font-black uppercase tracking-[0.16em] opacity-75">
                    Visible Storefront Elements
                  </p>
                  <div className="grid gap-2.5">
                    {visibilityToggles.map((toggle) => {
                      const enabled = Boolean(design[toggle.key]);
                      return (
                        <button
                          key={toggle.key}
                          type="button"
                          role="switch"
                          aria-checked={enabled}
                          onClick={() =>
                            setDesign((prev) => ({
                              ...prev,
                              [toggle.key]: !enabled,
                            }))
                          }
                          className="flex items-center justify-between gap-3 rounded-xl border px-3.5 py-2.5 text-left transition"
                          style={{
                            background: theme.portal_surface,
                            borderColor: enabled
                              ? theme.portal_accent
                              : theme.portal_border,
                          }}
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-black">{toggle.label}</p>
                            <p className="text-[11px] opacity-65 truncate">
                              {toggle.description}
                            </p>
                          </div>
                          <span
                            className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                              enabled ? '' : 'bg-black/20'
                            }`}
                            style={{
                              background: enabled ? theme.portal_accent : undefined,
                            }}
                          >
                            <span
                              className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
                                enabled ? 'translate-x-4' : 'translate-x-0.5'
                              }`}
                            />
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* STATUS FEEDBACK */}
          <AnimatePresence>
            {feedback && (
              <motion.div
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                className="mt-5 flex items-center gap-3 rounded-2xl border px-4 py-3 text-xs sm:text-sm font-bold"
                style={{
                  background:
                    feedback.type === 'success'
                      ? `${theme.portal_accent}15`
                      : '#FFF1EC',
                  borderColor:
                    feedback.type === 'success' ? theme.portal_accent : '#E7C7C0',
                  color:
                    feedback.type === 'success' ? theme.portal_text : '#A85C4A',
                }}
              >
                {feedback.message}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </MotionConfig>
  );
}
