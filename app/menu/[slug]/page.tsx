'use client';

import { useEffect, useState, useCallback, useMemo, useRef } from 'react';
import { useParams } from 'next/navigation';
import {
  AnimatePresence,
  MotionConfig,
  motion,
  useScroll,
  useSpring,
  useTransform,
} from 'motion/react';
import { supabase } from '@/lib/supabase';
import { subscribeRestaurantRealtime, subscribeRestaurantSync } from '@/lib/live-sync';
import {
  defaultPublicMenuDesign,
  ensureReadableAccentColor,
  ensureReadableMutedColor,
  ensureReadableTextColor,
  getContrastTextColor,
  isLightColor,
  loadPublicMenuDesign,
  subscribePublicMenuDesign,
  type HeroElementId,
  type PublicMenuDesign,
  type PublicMenuSectionId,
} from '@/lib/public-menu-design';
import {
  defaultMenuBannerConfig,
  loadMenuBanners,
  subscribeMenuBanners,
  type MenuBannerConfig,
} from '@/lib/menu-banners';
import { loadFallbackMenuSizes } from '@/lib/menu-sizes';
import { PublicMenuBanner } from '@/components/public-menu-banner';
import {
  MapPin,
  Phone,
  Smartphone,
  MessageCircle,
  Mail,
  Globe,
  ArrowDown,
  ArrowUpRight,
  Sparkles,
  Plus,
  Minus,
  ShoppingBag,
  X,
  ChevronRight,
  Search,
  UtensilsCrossed,
  Truck,
  CheckCircle2,
  AlertCircle,
  SlidersHorizontal,
  Check,
  Store,
} from 'lucide-react';

interface Category {
  id: string;
  name: string;
  sort_order: number;
}

interface MenuExtra {
  id: string;
  type?: 'extra' | 'sauce' | 'size' | string;
  name: string;
  price: number;
  is_available?: boolean;
  sort_order?: number;
}

interface PublicBranch {
  id: string;
  name: string;
  code: string | null;
  is_main: boolean;
  latitude: number | null;
  longitude: number | null;
}

interface MenuItem {
  id: string;
  name: string;
  description: string | null;
  price: number;
  image_url: string | null;
  category_id: string;
  branch_ids: string[] | null;
  sort_order?: number;
  discount_type: string | null;
  discount_value: number | null;
  discount_enabled: boolean;
  discount_start_at: string | null;
  discount_end_at: string | null;
  extras?: MenuExtra[];
}

interface CartExtra {
  id: string;
  name: string;
  price: number;
  quantity: number;
}

interface CartSize {
  id: string;
  name: string;
  price: number;
}

interface Restaurant {
  id: string;
  name: string;
  description: string | null;
  logo_url: string | null;
  currency: string;
  email: string | null;
  whatsapp_number: string;
  phone_number: string | null;
  mobile_number: string | null;
  website_url: string | null;
  facebook_url: string | null;
  instagram_url: string | null;
  twitter_url: string | null;
  address: string | null;
  price_adjustment_mode: 'percentage' | 'fixed' | null;
  price_adjustment_direction: 'increase' | 'decrease' | null;
  price_adjustment_enabled: boolean | null;
  price_adjustment_value: number | null;
  delivery_fee: number | null;
  ordering_options: OrderingOption[];
}

interface CartItem extends MenuItem {
  quantity: number;
  selectedSize: CartSize | null;
  selectedExtras: CartExtra[];
}

type OrderingOption = 'dine_in' | 'delivery';

const defaultOrderingOptions: OrderingOption[] = ['dine_in', 'delivery'];

export default function PublicMenuPage() {
  const params = useParams();
  const slug = params?.slug as string;

  const [restaurant, setRestaurant] = useState<Restaurant | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [menuItems, setMenuItems] = useState<MenuItem[]>([]);
  const [bannerConfig, setBannerConfig] = useState<MenuBannerConfig>(defaultMenuBannerConfig);
  const [design, setDesign] = useState<PublicMenuDesign>(defaultPublicMenuDesign);

  const [branches, setBranches] = useState<PublicBranch[]>([]);
  const [selectedBranchId, setSelectedBranchId] = useState('');
  const [branchManuallySelected, setBranchManuallySelected] = useState(false);
  const [findingNearestBranch, setFindingNearestBranch] = useState(false);
  const [branchRoutingMessage, setBranchRoutingMessage] = useState('');
  const branchSelectionInitialized = useRef(false);

  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [showSearchBar, setShowSearchBar] = useState(false);

  const [cart, setCart] = useState<CartItem[]>([]);
  const [tableNumber, setTableNumber] = useState('');
  const [loading, setLoading] = useState(true);
  const [showOrderPopup, setShowOrderPopup] = useState(false);
  const [submittingOrder, setSubmittingOrder] = useState(false);
  const [orderNotice, setOrderNotice] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const [selectedSizesByItem, setSelectedSizesByItem] = useState<Record<string, string>>({});

  const [selectedExtrasItem, setSelectedExtrasItem] = useState<MenuItem | null>(null);
  const [modalSizeId, setModalSizeId] = useState<string>('');
  const [selectedExtras, setSelectedExtras] = useState<Record<string, number>>({});

  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});

  const [showFeedback, setShowFeedback] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [feedbackSent, setFeedbackSent] = useState(false);

  const [selectedOrderType, setOrderType] = useState<'Delivery' | 'Restaurant'>('Restaurant');
  const [customerAddress, setCustomerAddress] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');

  // Window scroll-driven progress & parallax
  const { scrollY, scrollYProgress } = useScroll();
  const smoothProgress = useSpring(scrollYProgress, {
    stiffness: 180,
    damping: 30,
    restDelta: 0.001,
  });
  const heroArtY = useTransform(scrollY, [0, 560], [0, 56]);
  const heroTextY = useTransform(scrollY, [0, 560], [0, 24]);
  const heroCoverScale = useTransform(scrollY, [0, 600], [1, 1.09]);

  const availableOrderingOptions = useMemo(
    () => restaurant?.ordering_options || defaultOrderingOptions,
    [restaurant?.ordering_options]
  );

  const orderType: 'Delivery' | 'Restaurant' = useMemo(() => {
    if (
      availableOrderingOptions.includes('dine_in') &&
      availableOrderingOptions.includes('delivery')
    ) {
      return selectedOrderType;
    }

    return availableOrderingOptions.includes('delivery') ? 'Delivery' : 'Restaurant';
  }, [availableOrderingOptions, selectedOrderType]);

  useEffect(() => {
    if (!orderNotice) return;
    const timer = window.setTimeout(() => setOrderNotice(null), 5000);
    return () => window.clearTimeout(timer);
  }, [orderNotice]);

  // ==================================================
  // SIZE, EXTRA & PRICING HELPERS
  // ==================================================

  const formatPrice = (price: number) => {
    const value = Number(price) || 0;
    if (Number.isInteger(value)) {
      return value.toString();
    }
    return value.toFixed(2);
  };

  const availableSizesForItem = useCallback((item: MenuItem): MenuExtra[] => {
    return (item.extras || [])
      .filter((opt) => opt.type === 'size' && opt.is_available !== false)
      .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
  }, []);

  const availableAddonsForItem = useCallback((item: MenuItem): MenuExtra[] => {
    return (item.extras || [])
      .filter((opt) => opt.type !== 'size' && opt.is_available !== false)
      .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
  }, []);

  const getActiveSizeForItem = useCallback(
    (item: MenuItem, overrideSizeId?: string | null): CartSize | null => {
      const sizes = availableSizesForItem(item);
      if (sizes.length === 0) return null;

      const desiredId = overrideSizeId ?? selectedSizesByItem[item.id];
      const match = sizes.find((s) => s.id === desiredId) || sizes[0];
      return {
        id: match.id,
        name: match.name,
        price: Number(match.price) || 0,
      };
    },
    [availableSizesForItem, selectedSizesByItem]
  );

  const getBasePriceForSize = (item: MenuItem, size?: CartSize | null) => {
    if (size) {
      return Number(size.price) || 0;
    }
    return Number(item.price) || 0;
  };

  const isDiscountCurrentlyActive = (item: MenuItem) => {
    if (
      !item.discount_enabled ||
      !item.discount_type ||
      item.discount_value === null ||
      item.discount_value <= 0
    ) {
      return false;
    }

    const now = new Date();
    if (item.discount_start_at && now < new Date(item.discount_start_at)) {
      return false;
    }
    if (item.discount_end_at && now > new Date(item.discount_end_at)) {
      return false;
    }
    return true;
  };

  const getDiscountedPrice = (item: MenuItem, size?: CartSize | null) => {
    const originalPrice = getBasePriceForSize(item, size);
    if (!isDiscountCurrentlyActive(item)) {
      return originalPrice;
    }

    const discountValue = Number(item.discount_value) || 0;
    if (item.discount_type === 'percentage') {
      return Math.max(0, originalPrice - (originalPrice * discountValue) / 100);
    }
    if (item.discount_type === 'fixed') {
      return Math.max(0, originalPrice - discountValue);
    }
    return originalPrice;
  };

  const getDiscountLabel = (item: MenuItem) => {
    if (!isDiscountCurrentlyActive(item)) return '';
    if (item.discount_type === 'percentage') {
      return `${Number(item.discount_value)}% OFF`;
    }
    if (item.discount_type === 'fixed') {
      return `SAVE ${restaurant?.currency || '$'}${formatPrice(Number(item.discount_value))}`;
    }
    return 'SPECIAL OFFER';
  };

  // ==================================================
  // LOAD MENU FROM SUPABASE DB
  // ==================================================

  const fetchMenu = useCallback(
    async (restaurantId?: string) => {
      const id = restaurantId || restaurant?.id;
      if (!id) return;

      const { data: categoryData, error: categoryError } = await supabase
        .from('categories')
        .select('id, name, sort_order')
        .eq('restaurant_id', id)
        .order('sort_order', { ascending: true });

      if (categoryError) {
        console.error('Category refresh error:', categoryError);
      }

      const { data: itemData, error: itemError } = await supabase
        .from('menu_items')
        .select(`
          id,
          name,
          description,
          price,
          image_url,
          category_id,
          sort_order,
          discount_type,
          discount_value,
          discount_enabled,
          discount_start_at,
          discount_end_at,
          branch_ids,
          menu_item_extras (
            id,
            type,
            name,
            price,
            is_available,
            sort_order
          )
        `)
        .eq('restaurant_id', id)
        .eq('is_available', true)
        .order('sort_order', { ascending: true });

      if (itemError) {
        console.error('Menu refresh error:', itemError);
      }

      const dbSizes = await loadFallbackMenuSizes(supabase, id);

      type PublicMenuItemRow = {
        id: string;
        name: string;
        description: string | null;
        price: number;
        image_url: string | null;
        category_id: string;
        branch_ids: string[] | null;
        sort_order?: number;
        discount_type: string | null;
        discount_value: number | null;
        discount_enabled: boolean;
        discount_start_at: string | null;
        discount_end_at: string | null;
        menu_item_extras?: MenuExtra[];
      };

      const mappedItems: MenuItem[] = (itemData || []).map((item: PublicMenuItemRow) => {
        const dbExtras = item.menu_item_extras || [];
        const hasDbSizes = dbExtras.some((opt) => opt.type === 'size');
        const itemSizes: MenuExtra[] = hasDbSizes
          ? []
          : dbSizes
              .filter((size) => size.menu_item_id === item.id)
              .map((size) => ({
                id: size.id,
                type: 'size' as const,
                name: size.name,
                price: Number(size.price) || 0,
                is_available: size.is_available,
                sort_order: size.sort_order,
              }));

        return {
          ...item,
          extras: [...dbExtras, ...itemSizes],
        };
      });

      setCategories(categoryData || []);
      setMenuItems(mappedItems);
    },
    [restaurant?.id]
  );

  // ==================================================
  // PUBLIC DESIGN & AD BANNERS REALTIME SUBSCRIPTIONS
  // ==================================================

  useEffect(() => {
    const restaurantId: string = restaurant?.id ?? '';
    if (!restaurantId) return;

    let active = true;

    async function loadVisualSettings() {
      const [nextDesign, nextBanners] = await Promise.all([
        loadPublicMenuDesign(supabase, restaurantId),
        loadMenuBanners(supabase, restaurantId),
      ]);

      if (!active) return;
      setDesign(nextDesign);
      setBannerConfig(nextBanners);
    }

    void loadVisualSettings();

    const unsubscribeDesign = subscribePublicMenuDesign(supabase, restaurantId, (next) => {
      if (active) setDesign(next);
    });

    const unsubscribeBanners = subscribeMenuBanners(supabase, restaurantId, (next) => {
      if (active) setBannerConfig(next);
    });

    return () => {
      active = false;
      unsubscribeDesign();
      unsubscribeBanners();
    };
  }, [restaurant?.id]);

  // ==================================================
  // REALTIME DATA SYNC (MENU, CATEGORIES, SIZES, EXTRAS)
  // ==================================================

  useEffect(() => {
    if (!restaurant?.id) return;
    const rid = restaurant.id;

    const refreshAll = async () => {
      const { data: updatedRestaurant } = await supabase
        .from('restaurants')
        .select(
          'id, name, description, logo_url, currency, email, whatsapp_number, phone_number, mobile_number, website_url, facebook_url, instagram_url, twitter_url, address, price_adjustment_mode, price_adjustment_direction, price_adjustment_enabled, price_adjustment_value, delivery_fee, ordering_options'
        )
        .eq('id', rid)
        .single();

      if (updatedRestaurant) {
        setRestaurant((current) =>
          current ? { ...current, ...updatedRestaurant } : current
        );
      }

      await fetchMenu(rid);
    };

    const unsubscribeRealtime = subscribeRestaurantRealtime(supabase, {
      restaurantId: rid,
      name: 'public-menu',
      tables: [
        'menu_items',
        'categories',
        'menu_item_extras',
        'menu_item_sizes',
        'restaurant_ad_banners',
        'public_menu_designs',
      ],
      onChange: refreshAll,
    });

    const unsubscribeSync = subscribeRestaurantSync(rid, (detail) => {
      if (detail.source === 'menu') {
        void refreshAll();
      }
    });

    return () => {
      unsubscribeRealtime();
      unsubscribeSync();
    };
  }, [restaurant?.id, fetchMenu]);

  // ==================================================
  // INITIAL LOAD
  // ==================================================

  useEffect(() => {
    async function loadInitialMenu() {
      if (!slug) return;
      setLoading(true);

      const { data: restaurantData, error: restaurantError } = await supabase
        .from('restaurants')
        .select(
          'id, name, description, logo_url, currency, email, whatsapp_number, phone_number, mobile_number, website_url, facebook_url, instagram_url, twitter_url, address, price_adjustment_mode, price_adjustment_direction, price_adjustment_enabled, price_adjustment_value, delivery_fee, ordering_options'
        )
        .eq('slug', slug)
        .single();

      if (restaurantError || !restaurantData) {
        console.error(restaurantError);
        setLoading(false);
        return;
      }

      const restaurantInfo: Restaurant = {
        id: restaurantData.id,
        name: restaurantData.name,
        description: restaurantData.description || null,
        logo_url: restaurantData.logo_url || null,
        currency: restaurantData.currency || '$',
        email: restaurantData.email || null,
        whatsapp_number: restaurantData.whatsapp_number || '',
        phone_number: restaurantData.phone_number || null,
        mobile_number: restaurantData.mobile_number || null,
        website_url: restaurantData.website_url || null,
        facebook_url: restaurantData.facebook_url || null,
        instagram_url: restaurantData.instagram_url || null,
        twitter_url: restaurantData.twitter_url || null,
        address: restaurantData.address || null,
        price_adjustment_mode: restaurantData.price_adjustment_mode || null,
        price_adjustment_direction: restaurantData.price_adjustment_direction || null,
        price_adjustment_enabled: restaurantData.price_adjustment_enabled === true,
        price_adjustment_value: restaurantData.price_adjustment_value ?? null,
        delivery_fee: Number(restaurantData.delivery_fee) || 0,
        ordering_options:
          Array.isArray(restaurantData.ordering_options) &&
          restaurantData.ordering_options.length > 0
            ? restaurantData.ordering_options.filter(
                (option: string): option is OrderingOption =>
                  option === 'dine_in' || option === 'delivery'
              )
            : defaultOrderingOptions,
      };

      setRestaurant(restaurantInfo);

      try {
        const branchResponse = await fetch(`/api/menu/${encodeURIComponent(slug)}/branches`);
        const branchPayload = branchResponse.ok
          ? ((await branchResponse.json()) as { branches?: PublicBranch[] })
          : { branches: [] };
        const activeBranches = branchPayload.branches || [];
        setBranches(activeBranches);
        const mainBranchId =
          activeBranches.find((branch) => branch.is_main)?.id || activeBranches[0]?.id || '';
        setSelectedBranchId(mainBranchId);
      } catch {
        setBranches([]);
      }
      branchSelectionInitialized.current = true;

      const [initialDesign, initialBanners] = await Promise.all([
        loadPublicMenuDesign(supabase, restaurantData.id),
        loadMenuBanners(supabase, restaurantData.id),
        fetchMenu(restaurantData.id),
      ]);

      setDesign(initialDesign);
      setBannerConfig(initialBanners);
      setLoading(false);
    }

    void loadInitialMenu();
  }, [slug, fetchMenu]);

  // ==================================================
  // CART HELPERS
  // ==================================================

  const getCartLineSignature = (size: CartSize | null, extras: CartExtra[] = []) => {
    const sizeKey = size ? `size:${size.id}:${size.name}:${Number(size.price || 0)}` : 'size:default';
    const extrasKey = [...extras]
      .map(
        (extra) =>
          `${extra.id}:${extra.name}:${Number(extra.price || 0)}:${Number(extra.quantity || 0)}`
      )
      .sort()
      .join('|');
    return `${sizeKey}__${extrasKey}`;
  };

  const addToCart = (
    item: MenuItem,
    extras: CartExtra[] = [],
    sizeOverride?: CartSize | null
  ) => {
    const chosenSize =
      sizeOverride !== undefined ? sizeOverride : getActiveSizeForItem(item);

    const signature = getCartLineSignature(chosenSize, extras);

    setCart((prev) => {
      const existing = prev.find(
        (x) =>
          x.id === item.id &&
          getCartLineSignature(x.selectedSize, x.selectedExtras) === signature
      );

      if (existing) {
        return prev.map((x) =>
          x === existing ? { ...x, quantity: x.quantity + 1 } : x
        );
      }

      return [
        ...prev,
        {
          ...item,
          quantity: 1,
          selectedSize: chosenSize,
          selectedExtras: extras,
        },
      ];
    });
  };

  const decreaseQuantity = (
    id: string,
    extras: CartExtra[] = [],
    size: CartSize | null = null
  ) => {
    const signature = getCartLineSignature(size, extras);

    setCart((prev) =>
      prev
        .map((item) =>
          item.id === id &&
          getCartLineSignature(item.selectedSize, item.selectedExtras) === signature
            ? { ...item, quantity: item.quantity - 1 }
            : item
        )
        .filter(
          (item) =>
            !(
              item.id === id &&
              getCartLineSignature(item.selectedSize, item.selectedExtras) === signature
            ) || item.quantity > 0
        )
    );
  };

  const removeExtraFromCart = (
    itemId: string,
    currentSize: CartSize | null,
    currentExtras: CartExtra[],
    extraId: string
  ) => {
    const currentSignature = getCartLineSignature(currentSize, currentExtras);
    const updatedExtras = currentExtras.filter((extra) => extra.id !== extraId);
    const updatedSignature = getCartLineSignature(currentSize, updatedExtras);

    setCart((prev) => {
      const currentItem = prev.find(
        (item) =>
          item.id === itemId &&
          getCartLineSignature(item.selectedSize, item.selectedExtras) === currentSignature
      );
      if (!currentItem) return prev;

      const existingLine = prev.find(
        (item) =>
          item.id === itemId &&
          item !== currentItem &&
          getCartLineSignature(item.selectedSize, item.selectedExtras) === updatedSignature
      );

      if (existingLine) {
        return prev
          .filter((item) => item !== currentItem)
          .map((item) =>
            item === existingLine
              ? { ...item, quantity: item.quantity + currentItem.quantity }
              : item
          );
      }

      return prev.map((item) =>
        item === currentItem ? { ...item, selectedExtras: updatedExtras } : item
      );
    });
  };

  const changeExtraQuantity = (
    itemId: string,
    currentSize: CartSize | null,
    currentExtras: CartExtra[],
    extraId: string,
    delta: number
  ) => {
    const currentSignature = getCartLineSignature(currentSize, currentExtras);

    setCart((prev) => {
      const currentItem = prev.find(
        (item) =>
          item.id === itemId &&
          getCartLineSignature(item.selectedSize, item.selectedExtras) === currentSignature
      );
      if (!currentItem) return prev;

      const updatedExtras = currentExtras
        .map((extra) =>
          extra.id === extraId
            ? { ...extra, quantity: Math.max(0, Number(extra.quantity || 0) + delta) }
            : extra
        )
        .filter((extra) => Number(extra.quantity || 0) > 0);

      const updatedSignature = getCartLineSignature(currentSize, updatedExtras);

      const existingLine = prev.find(
        (item) =>
          item !== currentItem &&
          item.id === itemId &&
          getCartLineSignature(item.selectedSize, item.selectedExtras) === updatedSignature
      );

      if (existingLine) {
        return prev
          .filter((item) => item !== currentItem)
          .map((item) =>
            item === existingLine
              ? { ...item, quantity: item.quantity + currentItem.quantity }
              : item
          );
      }

      return prev.map((item) =>
        item === currentItem ? { ...item, selectedExtras: updatedExtras } : item
      );
    });
  };

  const clearCart = () => {
    setCart([]);
    setTableNumber('');
    setShowOrderPopup(false);
  };

  const getTotalItemQuantity = (id: string) => {
    return cart
      .filter((item) => item.id === id)
      .reduce((sum, item) => sum + item.quantity, 0);
  };

  const getActiveSizeQuantity = (item: MenuItem) => {
    const activeSize = getActiveSizeForItem(item);
    const sig = getCartLineSignature(activeSize, []);
    return (
      cart.find(
        (c) =>
          c.id === item.id &&
          getCartLineSignature(c.selectedSize, c.selectedExtras) === sig
      )?.quantity || 0
    );
  };

  const activeCart = cart.filter((cartItem) =>
    menuItems.some((menuItem) => menuItem.id === cartItem.id)
  );

  const getCartLinePrice = (item: CartItem) => {
    const itemPrice = getDiscountedPrice(item, item.selectedSize);
    const extrasPrice = item.selectedExtras.reduce(
      (sum, extra) =>
        sum + Number(extra.price || 0) * Number(extra.quantity || 0),
      0
    );
    return itemPrice + extrasPrice;
  };

  const totalItems = activeCart.reduce((sum, item) => sum + item.quantity, 0);
  const totalPrice = activeCart.reduce(
    (sum, item) => sum + getCartLinePrice(item) * item.quantity,
    0
  );
  const activeDeliveryFee =
    orderType === 'Delivery' ? Math.max(0, Number(restaurant?.delivery_fee) || 0) : 0;
  const grandTotal = totalPrice + activeDeliveryFee;

  // ==================================================
  // BRANCH & ORDER CREATION
  // ==================================================

  const findNearestBranch = async () => {
    const geoBranches = branches.filter(
      (branch) => branch.latitude !== null && branch.longitude !== null
    );
    if (!geoBranches.length || !navigator.geolocation) return null;

    const position = await new Promise<GeolocationPosition | null>((resolve) => {
      navigator.geolocation.getCurrentPosition(
        resolve,
        () => resolve(null),
        { enableHighAccuracy: false, timeout: 8000, maximumAge: 300000 }
      );
    });
    if (!position) return null;

    const radians = (degrees: number) => (degrees * Math.PI) / 180;
    const distanceKm = (branch: PublicBranch) => {
      const deltaLatitude = radians(Number(branch.latitude) - position.coords.latitude);
      const deltaLongitude = radians(Number(branch.longitude) - position.coords.longitude);
      const startLatitude = radians(position.coords.latitude);
      const endLatitude = radians(Number(branch.latitude));
      const haversine =
        Math.sin(deltaLatitude / 2) ** 2 +
        Math.cos(startLatitude) * Math.cos(endLatitude) * Math.sin(deltaLongitude / 2) ** 2;
      return 6371 * 2 * Math.atan2(Math.sqrt(haversine), Math.sqrt(1 - haversine));
    };

    return geoBranches.reduce((nearest, branch) =>
      distanceKm(branch) < distanceKm(nearest) ? branch : nearest
    );
  };

  const selectDeliveryOrderType = async () => {
    setOrderType('Delivery');
    setBranchRoutingMessage('');
    if (branchManuallySelected || !branchSelectionInitialized.current) return;

    setFindingNearestBranch(true);
    const nearestBranch = await findNearestBranch();
    if (nearestBranch) {
      setSelectedBranchId(nearestBranch.id);
      setBranchRoutingMessage(`Nearest branch selected: ${nearestBranch.name}`);
    } else {
      const mainBranch = branches.find((branch) => branch.is_main) || branches[0];
      if (mainBranch) setSelectedBranchId(mainBranch.id);
      setBranchRoutingMessage('Using the main branch.');
    }
    setFindingNearestBranch(false);
  };

  const createDatabaseOrder = async (channel: 'Waiter' | 'WhatsApp') => {
    if (!restaurant) {
      return { success: false, error: 'Restaurant not found.' };
    }

    if (cart.length === 0) {
      return { success: false, error: 'Your order is empty.' };
    }

    let orderBranchId = selectedBranchId;
    if (orderType === 'Delivery' && !branchManuallySelected) {
      setFindingNearestBranch(true);
      const nearestBranch = await findNearestBranch();
      setFindingNearestBranch(false);
      const mainBranch = branches.find((branch) => branch.is_main) || branches[0];
      orderBranchId = nearestBranch?.id || mainBranch?.id || selectedBranchId;
      if (orderBranchId) setSelectedBranchId(orderBranchId);
      setBranchRoutingMessage(
        nearestBranch
          ? `Nearest branch selected: ${nearestBranch.name}`
          : 'Using the main branch.'
      );
    }

    if (!orderBranchId || !branches.some((branch) => branch.id === orderBranchId)) {
      return { success: false, error: 'Please choose an active branch for this order.' };
    }

    const unavailableCartItem = cart.find(
      (item) =>
        item.branch_ids &&
        item.branch_ids.length > 0 &&
        !item.branch_ids.includes(orderBranchId)
    );
    if (unavailableCartItem) {
      return {
        success: false,
        error: `${unavailableCartItem.name} is not available at ${
          branches.find((branch) => branch.id === selectedBranchId)?.name || 'the selected branch'
        }. Remove it or choose another branch.`,
      };
    }

    if (orderType === 'Restaurant' && !tableNumber.trim()) {
      return { success: false, error: 'Please enter your table number.' };
    }

    if (
      orderType === 'Delivery' &&
      (!customerName.trim() || !customerPhone.trim() || !customerAddress.trim())
    ) {
      return {
        success: false,
        error: 'Please enter your name, phone number, and delivery address.',
      };
    }

    const orderId = crypto.randomUUID();
    const deliveryFee =
      orderType === 'Delivery' ? Math.max(0, Number(restaurant.delivery_fee) || 0) : 0;

    const { data: createdOrder, error: orderError } = await supabase
      .from('orders')
      .insert({
        id: orderId,
        restaurant_id: restaurant.id,
        branch_id: orderBranchId,
        customer_name: orderType === 'Delivery' ? customerName.trim() : 'Guest',
        customer_phone: orderType === 'Delivery' ? customerPhone.trim() : null,
        table_number: orderType === 'Restaurant' ? tableNumber.trim() : null,
        customer_address: orderType === 'Delivery' ? customerAddress.trim() : null,
        status: 'New',
        channel,
        delivery_fee: deliveryFee,
        total: totalPrice + deliveryFee,
      })
      .select('order_number')
      .single();

    if (orderError) {
      return {
        success: false,
        error: orderError?.message || 'Could not create the order.',
      };
    }

    if (!createdOrder?.order_number) {
      await supabase.from('orders').delete().eq('id', orderId);
      return {
        success: false,
        error: 'The order number was not generated. Please try again.',
      };
    }

    const orderItems = cart.map((item) => {
      const sizeText = item.selectedSize ? ` (${item.selectedSize.name})` : '';
      const extrasText =
        item.selectedExtras.length > 0
          ? ` + ${item.selectedExtras
              .map((extra) => `${extra.name} × ${extra.quantity}`)
              .join(', ')}`
          : '';

      return {
        order_id: orderId,
        menu_item_id: item.id,
        item_name: `${item.name}${sizeText}${extrasText}`,
        quantity: item.quantity,
        unit_price: getCartLinePrice(item),
      };
    });

    const { error: itemsError } = await supabase.from('order_items').insert(orderItems);

    if (itemsError) {
      await supabase.from('orders').delete().eq('id', orderId);
      return {
        success: false,
        error: itemsError.message || 'Could not create order items.',
      };
    }

    return {
      success: true,
      orderId,
      orderNumber: createdOrder.order_number,
    };
  };

  const handleSendToOrders = async () => {
    if (submittingOrder) return;
    setSubmittingOrder(true);
    setOrderNotice(null);

    const result = await createDatabaseOrder('Waiter');
    setSubmittingOrder(false);

    if (!result.success) {
      setOrderNotice({
        type: 'error',
        message: result.error || 'Could not create the order.',
      });
      return;
    }

    setCart([]);
    setTableNumber('');
    setCustomerAddress('');
    setShowOrderPopup(false);
    setOrderNotice({
      type: 'success',
      message: `Order #${result.orderNumber} has been sent to the kitchen.`,
    });
  };

  const handleWhatsAppOrder = async () => {
    if (!restaurant || cart.length === 0 || submittingOrder) return;

    if (!restaurant.whatsapp_number) {
      setOrderNotice({
        type: 'error',
        message: 'WhatsApp number is not configured for this restaurant.',
      });
      return;
    }

    setSubmittingOrder(true);
    setOrderNotice(null);

    const result = await createDatabaseOrder('WhatsApp');
    setSubmittingOrder(false);

    if (!result.success) {
      setOrderNotice({
        type: 'error',
        message: result.error || 'Could not create the order.',
      });
      return;
    }

    const lines = cart
      .map((item) => {
        const activeDiscount = isDiscountCurrentlyActive(item);
        const originalPrice = getBasePriceForSize(item, item.selectedSize);
        const finalPrice = getCartLinePrice(item);
        const sizeText = item.selectedSize ? ` (${item.selectedSize.name})` : '';
        const extrasText =
          item.selectedExtras.length > 0
            ? ` + ${item.selectedExtras
                .map((extra) => `${extra.name} × ${extra.quantity}`)
                .join(', ')}`
            : '';

        const priceText = `${restaurant.currency}${formatPrice(finalPrice * item.quantity)}`;

        if (activeDiscount) {
          return `${item.quantity}x ${item.name}${sizeText}${extrasText} — ${priceText} (was ${restaurant.currency}${formatPrice(originalPrice * item.quantity)})`;
        }
        return `${item.quantity}x ${item.name}${sizeText}${extrasText} — ${priceText}`;
      })
      .join('\n');

    const message =
      `*New Order - ${restaurant.name}*\n\n` +
      (orderType === 'Restaurant'
        ? `*Order Type:* Inside Restaurant\n*Table:* ${tableNumber}\n\n`
        : `*Order Type:* Delivery\n*Name:* ${customerName}\n*Phone:* ${customerPhone}\n*Address:* ${customerAddress}\n\n`) +
      `*Order Number:* #${result.orderNumber}\n\n` +
      `*Order:*\n${lines}\n\n` +
      (activeDeliveryFee > 0
        ? `*Delivery Fee:* ${restaurant.currency}${formatPrice(activeDeliveryFee)}\n`
        : '') +
      `*Total:* ${restaurant.currency}${formatPrice(grandTotal)}`;

    const phone = restaurant.whatsapp_number.replace(/[^0-9]/g, '');
    const waUrl = `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;

    const popup = window.open(waUrl, '_blank', 'noopener,noreferrer');
    if (!popup) {
      window.location.href = waUrl;
    }

    setCart([]);
    setTableNumber('');
    setCustomerAddress('');
    setCustomerName('');
    setCustomerPhone('');
    setShowOrderPopup(false);
    setOrderNotice({
      type: 'success',
      message: `Order #${result.orderNumber} recorded and opening WhatsApp.`,
    });
  };

  // ==================================================
  // NAVIGATION & PERSONALIZATION
  // ==================================================

  const scrollToCategory = (id: string) => {
    setSelectedCategory(id);
    if (id === 'all') {
      document.getElementById('menu-grid-anchor')?.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      });
      return;
    }

    setTimeout(() => {
      document.getElementById(`category-${id}`)?.scrollIntoView({
        behavior: 'smooth',
        block: 'start',
      });
    }, 60);
  };

  const scrollToDish = (itemId: string) => {
    setSelectedCategory('all');
    setSearchQuery('');
    setTimeout(() => {
      document.getElementById(`dish-${itemId}`)?.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      });
    }, 60);
  };

  const openExtrasSelector = (item: MenuItem) => {
    const sizes = availableSizesForItem(item);
    const addons = availableAddonsForItem(item);

    if (sizes.length === 0 && addons.length === 0) {
      addToCart(item, [], null);
      return;
    }

    if (addons.length === 0 && sizes.length > 0) {
      const activeSize = getActiveSizeForItem(item);
      addToCart(item, [], activeSize);
      return;
    }

    const activeSize = getActiveSizeForItem(item);
    setModalSizeId(activeSize?.id || sizes[0]?.id || '');

    const initialChoices = Object.fromEntries(addons.map((extra) => [extra.id, 0]));
    setSelectedExtras(initialChoices);
    setSelectedExtrasItem(item);
  };

  const openCustomizeModal = (item: MenuItem) => {
    const sizes = availableSizesForItem(item);
    const addons = availableAddonsForItem(item);
    if (sizes.length === 0 && addons.length === 0) {
      addToCart(item, [], null);
      return;
    }
    const activeSize = getActiveSizeForItem(item);
    setModalSizeId(activeSize?.id || sizes[0]?.id || '');
    setSelectedExtras(Object.fromEntries(addons.map((extra) => [extra.id, 0])));
    setSelectedExtrasItem(item);
  };

  const increaseSelectedExtra = (extraId: string) => {
    setSelectedExtras((prev) => ({
      ...prev,
      [extraId]: (prev[extraId] || 0) + 1,
    }));
  };

  const decreaseSelectedExtra = (extraId: string) => {
    setSelectedExtras((prev) => ({
      ...prev,
      [extraId]: Math.max(0, (prev[extraId] || 0) - 1),
    }));
  };

  const confirmSelectedExtras = () => {
    if (!selectedExtrasItem) return;

    const chosenSize = getActiveSizeForItem(selectedExtrasItem, modalSizeId);
    const addons = availableAddonsForItem(selectedExtrasItem)
      .filter((extra) => (selectedExtras[extra.id] || 0) > 0)
      .map((extra) => ({
        id: extra.id,
        name: extra.name,
        price: Number(extra.price || 0),
        quantity: selectedExtras[extra.id] || 0,
      }));

    if (chosenSize) {
      setSelectedSizesByItem((prev) => ({
        ...prev,
        [selectedExtrasItem.id]: chosenSize.id,
      }));
    }

    addToCart(selectedExtrasItem, addons, chosenSize);
    setSelectedExtrasItem(null);
    setSelectedExtras({});
  };

  const modalSizesList = selectedExtrasItem ? availableSizesForItem(selectedExtrasItem) : [];
  const modalAddonsList = selectedExtrasItem ? availableAddonsForItem(selectedExtrasItem) : [];
  const modalExtraAddons = modalAddonsList.filter((o) => o.type !== 'sauce');
  const modalSauceAddons = modalAddonsList.filter((o) => o.type === 'sauce');

  const branchFilteredItems = useMemo(() => {
    return menuItems.filter(
      (item) =>
        !item.branch_ids ||
        item.branch_ids.length === 0 ||
        !selectedBranchId ||
        item.branch_ids.includes(selectedBranchId)
    );
  }, [menuItems, selectedBranchId]);

  const categoryCounts = useMemo(() => {
    const map: Record<string, number> = {};
    branchFilteredItems.forEach((item) => {
      map[item.category_id] = (map[item.category_id] || 0) + 1;
    });
    return map;
  }, [branchFilteredItems]);

  const visibleCategoryCount = useMemo(
    () => categories.filter((c) => (categoryCounts[c.id] || 0) > 0).length,
    [categories, categoryCounts]
  );

  const heroVisualDishes = useMemo(() => {
    const withPhotos = branchFilteredItems.filter(
      (item) => Boolean(item.image_url) && !brokenImages[item.id]
    );
    return withPhotos.slice(0, 3);
  }, [branchFilteredItems, brokenImages]);

  const discountedDishes = useMemo(() => {
    return branchFilteredItems.filter((item) => isDiscountCurrentlyActive(item)).slice(0, 6);
  }, [branchFilteredItems]);

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const matchingFilteredCount = useMemo(() => {
    return branchFilteredItems.filter((item) => {
      const sizes = availableSizesForItem(item);
      const matchesCategory =
        selectedCategory === 'all' || item.category_id === selectedCategory;
      const matchesSearch =
        !normalizedQuery ||
        item.name.toLowerCase().includes(normalizedQuery) ||
        (item.description || '').toLowerCase().includes(normalizedQuery) ||
        sizes.some((s) => s.name.toLowerCase().includes(normalizedQuery));
      return matchesCategory && matchesSearch;
    }).length;
  }, [branchFilteredItems, selectedCategory, normalizedQuery, availableSizesForItem]);

  const activeBranch = useMemo(
    () => branches.find((b) => b.id === selectedBranchId) || null,
    [branches, selectedBranchId]
  );

  // ==================================================
  // DESIGN-DRIVEN STYLING TOKENS
  // ==================================================

  const hasHeroCover = Boolean(design.cover_image_url && !brokenImages['hero-cover']);
  const heroContrast = hasHeroCover
    ? '#FFFFFF'
    : ensureReadableTextColor(design.text_color, design.hero_bg_color);
  const heroIsDark = hasHeroCover || !isLightColor(design.hero_bg_color);
  const heroMutedColor = heroIsDark ? 'rgba(255,255,255,0.78)' : 'rgba(20,23,32,0.72)';
  const heroGlassBg = heroIsDark ? 'rgba(255,255,255,0.10)' : 'rgba(255,255,255,0.78)';
  const heroGlassBorder = heroIsDark ? 'rgba(255,255,255,0.20)' : 'rgba(20,23,32,0.14)';
  const heroAccent = hasHeroCover
    ? ensureReadableAccentColor(design.accent_color, '#141720')
    : ensureReadableAccentColor(design.accent_color, design.hero_bg_color);
  const heroOverlayAccent = ensureReadableAccentColor(design.accent_color, '#10141E');

  const pageText = ensureReadableTextColor(design.text_color, design.bg_color);
  const pageMuted = ensureReadableMutedColor(design.muted_text_color, design.bg_color);
  const pageAccent = ensureReadableAccentColor(design.accent_color, design.bg_color);

  const surfaceBgForText =
    design.card_style === 'minimal-luxe' ? design.bg_color : design.surface_color;
  const surfaceText = ensureReadableTextColor(design.text_color, surfaceBgForText);
  const surfaceMuted = ensureReadableMutedColor(design.muted_text_color, surfaceBgForText);
  const surfaceAccent = ensureReadableAccentColor(design.accent_color, surfaceBgForText);

  const solidSurfaceText = ensureReadableTextColor(design.text_color, design.surface_color);
  const solidSurfaceMuted = ensureReadableMutedColor(design.muted_text_color, design.surface_color);
  const solidSurfaceAccent = ensureReadableAccentColor(design.accent_color, design.surface_color);

  const footerContrast = getContrastTextColor(design.hero_bg_color);

  const buttonText = ensureReadableTextColor(
    design.button_text_color || getContrastTextColor(design.accent_color),
    design.accent_color
  );
  const accentSoftBg = `${design.accent_color}1C`;
  const accentGradient = `linear-gradient(135deg, ${design.accent_color}, ${design.secondary_accent_color})`;

  const headingFont =
    design.font_pairing === 'serif-editorial'
      ? 'var(--font-display-serif), Georgia, serif'
      : 'var(--font-public-sans), system-ui, sans-serif';

  const headingWeightClass =
    design.font_pairing === 'bold-display' ? 'font-black uppercase tracking-tight' : 'font-black';

  const cardRadius =
    design.card_corner_radius === 'soft'
      ? '14px'
      : design.card_corner_radius === 'pill'
      ? '30px'
      : '22px';

  const innerRadius =
    design.card_corner_radius === 'soft'
      ? '10px'
      : design.card_corner_radius === 'pill'
      ? '22px'
      : '16px';

  const gridColumnsClass =
    design.menu_columns === 1
      ? 'grid-cols-1 max-w-4xl mx-auto'
      : design.menu_columns === 3
      ? 'grid-cols-1 md:grid-cols-2 xl:grid-cols-3'
      : 'grid-cols-1 md:grid-cols-2';

  const cardPresentationStyle = (highlighted = false) => ({
    borderRadius: cardRadius,
    background:
      design.card_style === 'glass'
        ? `${design.surface_color}D8`
        : design.card_style === 'minimal-luxe'
        ? 'transparent'
        : design.surface_color,
    borderColor:
      design.card_style === 'editorial-border'
        ? `${design.accent_color}55`
        : highlighted
        ? `${design.accent_color}88`
        : design.border_color,
    boxShadow:
      design.card_style === 'elevated'
        ? `0 22px 44px -18px ${design.accent_color}26`
        : design.card_style === 'glass'
        ? `0 16px 38px -18px rgba(0,0,0,0.35)`
        : undefined,
    backdropFilter: design.card_style === 'glass' ? 'blur(14px)' : undefined,
  });

  const isCinematic = design.animation_intensity === 'cinematic';
  const isLively = design.animation_intensity === 'lively' || isCinematic;
  const isSubtle = design.animation_intensity === 'subtle';

  const sectionSpacingStyle =
    design.section_spacing === 'compact'
      ? { blockPy: 'py-3 sm:py-4', cardGap: 'gap-3.5 sm:gap-4', listSpace: 'space-y-8' }
      : design.section_spacing === 'airy'
      ? { blockPy: 'py-7 sm:py-10', cardGap: 'gap-5 sm:gap-6', listSpace: 'space-y-14 sm:space-y-16' }
      : { blockPy: 'py-5 sm:py-6', cardGap: 'gap-4 sm:gap-5', listSpace: 'space-y-10 sm:space-y-12' };

  const heroResolvedCentered =
    design.hero_alignment === 'center'
      ? true
      : design.hero_alignment === 'left'
      ? false
      : design.layout_mode === 'magazine-stack';

  // ==================================================
  // LOADING & NOT FOUND
  // ==================================================

  if (loading) {
    return (
      <div
        className="min-h-screen flex items-center justify-center px-6"
        style={{
          background: design.bg_color,
          color: pageText,
          fontFamily: 'var(--font-public-sans), system-ui, sans-serif',
        }}
      >
        <motion.div
          initial={{ opacity: 0, scale: 0.94 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.35 }}
          className="text-center"
        >
          <div
            className="relative mx-auto w-24 h-24 rounded-full border flex items-center justify-center shadow-xl"
            style={{
              borderColor: `${design.accent_color}45`,
              background: design.surface_color,
            }}
          >
            <div
              className="absolute inset-1.5 rounded-full border-2 border-transparent animate-spin"
              style={{
                borderTopColor: design.accent_color,
                borderRightColor: design.secondary_accent_color,
              }}
            />
            <img
              src="/partnerlogo-icon.png"
              alt="Partner"
              referrerPolicy="no-referrer"
              className="relative h-14 w-14 rounded-full object-cover"
            />
          </div>
          <p className="mt-5 text-xs font-bold uppercase tracking-[0.26em] opacity-75">
            Preparing Menu
          </p>
        </motion.div>
      </div>
    );
  }

  if (!restaurant) {
    return (
      <div
        className="min-h-screen flex items-center justify-center px-6"
        style={{
          background: design.bg_color,
          color: pageText,
          fontFamily: 'var(--font-public-sans), system-ui, sans-serif',
        }}
      >
        <div className="text-center max-w-sm">
          <div
            className="w-16 h-16 mx-auto rounded-2xl border flex items-center justify-center"
            style={{
              borderColor: design.border_color,
              background: design.surface_color,
              color: solidSurfaceAccent,
            }}
          >
            <UtensilsCrossed className="w-7 h-7" />
          </div>
          <h1
            className="mt-5 text-2xl font-black"
            style={{ fontFamily: headingFont, color: pageText }}
          >
            Menu not found
          </h1>
          <p className="mt-2 text-sm" style={{ color: pageMuted }}>
            We could not find a restaurant menu at this address.
          </p>
        </div>
      </div>
    );
  }

  const handleFeedbackSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!restaurant?.email) return;
    const subject = encodeURIComponent(`${restaurant?.name || 'Restaurant'} menu feedback`);
    const body = encodeURIComponent(feedback.trim());
    window.location.href = `mailto:${restaurant.email}?subject=${subject}&body=${body}`;
    setFeedbackSent(true);
  };

  const hasActiveBanner =
    bannerConfig.enabled &&
    bannerConfig.slides.some((s) => s.isActive && (s.title.trim() || s.imageUrl));

  const renderHeroLogo = () => {
    if (!design.show_logo) return null;
    return (
      <div className="relative shrink-0">
        {isLively && (
          <motion.div
            aria-hidden="true"
            animate={{ rotate: 360 }}
            transition={{ duration: 24, repeat: Infinity, ease: 'linear' }}
            className="absolute -inset-2 rounded-full border border-dashed opacity-55 will-change-transform"
            style={{ borderColor: design.accent_color }}
          />
        )}
        <div
          className="relative h-20 w-20 sm:h-24 sm:w-24 rounded-full overflow-hidden border-2 p-1 shadow-2xl"
          style={{
            background: design.surface_color,
            borderColor: design.accent_color,
          }}
        >
          <div className="h-full w-full rounded-full overflow-hidden flex items-center justify-center">
            {restaurant.logo_url && !brokenImages['restaurant-logo'] ? (
              <img
                src={restaurant.logo_url}
                alt={restaurant.name}
                referrerPolicy="no-referrer"
                onError={() =>
                  setBrokenImages((prev) => ({
                    ...prev,
                    'restaurant-logo': true,
                  }))
                }
                className="h-full w-full object-cover"
              />
            ) : (
              <span
                className="text-3xl sm:text-4xl font-black"
                style={{
                  fontFamily: headingFont,
                  color: design.accent_color,
                }}
              >
                {restaurant.name.charAt(0).toUpperCase()}
              </span>
            )}
          </div>
        </div>
      </div>
    );
  };

  const renderContactLinks = (centered = false) => {
    if (!design.show_contact_links) return null;
    const hasAny =
      restaurant.phone_number ||
      restaurant.mobile_number ||
      restaurant.whatsapp_number ||
      restaurant.website_url ||
      restaurant.email;

    if (!hasAny) return null;

    return (
      <motion.div
        initial={isSubtle ? false : { opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.45, delay: 0.22 }}
        className={`mt-6 flex flex-wrap items-center gap-2 ${
          centered ? 'justify-center' : 'justify-center lg:justify-start'
        }`}
      >
        {restaurant.phone_number && (
          <a
            href={`tel:${restaurant.phone_number}`}
            className="inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-bold whitespace-nowrap backdrop-blur-md transition hover:-translate-y-0.5"
            style={{
              borderColor: heroGlassBorder,
              background: heroGlassBg,
              color: heroContrast,
            }}
          >
            <Phone className="h-3.5 w-3.5 shrink-0" style={{ color: heroAccent }} />
            <span>Call</span>
          </a>
        )}

        {restaurant.mobile_number && (
          <a
            href={`tel:${restaurant.mobile_number}`}
            className="inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-bold whitespace-nowrap backdrop-blur-md transition hover:-translate-y-0.5"
            style={{
              borderColor: heroGlassBorder,
              background: heroGlassBg,
              color: heroContrast,
            }}
          >
            <Smartphone className="h-3.5 w-3.5 shrink-0" style={{ color: heroAccent }} />
            <span>Mobile</span>
          </a>
        )}

        {restaurant.whatsapp_number && (
          <a
            href={`https://wa.me/${restaurant.whatsapp_number.replace(/[^0-9]/g, '')}`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-bold whitespace-nowrap backdrop-blur-md transition hover:-translate-y-0.5"
            style={{
              borderColor: `${design.accent_color}75`,
              background: `${design.accent_color}26`,
              color: heroContrast,
            }}
          >
            <MessageCircle className="h-3.5 w-3.5 shrink-0" style={{ color: heroAccent }} />
            <span>WhatsApp</span>
          </a>
        )}

        {restaurant.website_url && (
          <a
            href={
              restaurant.website_url.startsWith('http')
                ? restaurant.website_url
                : `https://${restaurant.website_url}`
            }
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-bold whitespace-nowrap backdrop-blur-md transition hover:-translate-y-0.5"
            style={{
              borderColor: heroGlassBorder,
              background: heroGlassBg,
              color: heroContrast,
            }}
          >
            <Globe className="h-3.5 w-3.5 shrink-0" style={{ color: heroAccent }} />
            <span>Website</span>
          </a>
        )}

        {restaurant.email && (
          <a
            href={`mailto:${restaurant.email}`}
            className="inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-bold whitespace-nowrap backdrop-blur-md transition hover:-translate-y-0.5"
            style={{
              borderColor: heroGlassBorder,
              background: heroGlassBg,
              color: heroContrast,
            }}
          >
            <Mail className="h-3.5 w-3.5 shrink-0" style={{ color: heroAccent }} />
            <span>Email</span>
          </a>
        )}
      </motion.div>
    );
  };

  const renderHeroCtas = (centered = false) => (
    <motion.div
      initial={isSubtle ? false : { opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.45, delay: 0.26 }}
      className={`mt-7 flex flex-wrap items-center gap-3 ${
        centered ? 'justify-center' : 'justify-center lg:justify-start'
      }`}
    >
      <motion.button
        whileHover={{ y: -2, scale: 1.03 }}
        whileTap={{ scale: 0.96 }}
        type="button"
        onClick={() =>
          document
            .getElementById('menu-interface')
            ?.scrollIntoView({ behavior: 'smooth' })
        }
        className="group relative overflow-hidden inline-flex items-center gap-2.5 rounded-xl px-6 py-3.5 text-xs sm:text-sm font-black tracking-wide whitespace-nowrap shadow-xl"
        style={{
          background: accentGradient,
          color: buttonText,
          boxShadow: `0 18px 40px -12px ${design.accent_color}85`,
        }}
      >
        <span className="relative z-10">{design.hero_cta_text || 'Explore Full Menu'}</span>
        <ArrowDown className="relative z-10 h-4 w-4 shrink-0" />
        <span className="pointer-events-none absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-white/30 to-transparent transition-transform duration-700 group-hover:translate-x-full" />
      </motion.button>

      {design.show_specials && discountedDishes.length > 0 && (
        <motion.button
          whileHover={{ y: -2 }}
          whileTap={{ scale: 0.97 }}
          type="button"
          onClick={() =>
            document
              .getElementById('specials-anchor')
              ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
          }
          className="inline-flex items-center gap-2 rounded-xl border px-4 py-3.5 text-xs font-black whitespace-nowrap backdrop-blur-md transition hover:opacity-90"
          style={{
            borderColor: heroGlassBorder,
            background: heroGlassBg,
            color: heroContrast,
          }}
        >
          <Sparkles className="h-3.5 w-3.5 shrink-0" style={{ color: heroAccent }} />
          <span>Specials</span>
        </motion.button>
      )}
    </motion.div>
  );

  const renderHeroElement = (elementId: HeroElementId, centered: boolean) => {
    switch (elementId) {
      case 'logo': {
        if (!design.show_logo) return null;
        return (
          <motion.div
            key="hero-el-logo"
            initial={isSubtle ? false : { opacity: 0, scale: 0.88 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ type: 'spring', stiffness: 280, damping: 22 }}
            className="mb-3"
          >
            {renderHeroLogo()}
          </motion.div>
        );
      }

      case 'badge': {
        if (!design.hero_badge_text.trim()) return null;
        return (
          <motion.span
            key="hero-el-badge"
            initial={isSubtle ? false : { opacity: 0, y: 12, scale: 0.94 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: 0.4 }}
            className="mt-2 inline-flex items-center gap-2 rounded-lg px-3 py-1.5 text-[10px] font-black uppercase tracking-[0.2em] shadow-lg"
            style={{
              background: accentGradient,
              color: buttonText,
            }}
          >
            {isLively ? (
              <motion.span
                animate={{ scale: [1, 1.35, 1], opacity: [0.85, 1, 0.85] }}
                transition={{ duration: 1.8, repeat: Infinity, ease: 'easeInOut' }}
                className="h-1.5 w-1.5 rounded-full bg-current shrink-0"
              />
            ) : (
              <Sparkles className="h-3 w-3 shrink-0" />
            )}
            <span>{design.hero_badge_text}</span>
          </motion.span>
        );
      }

      case 'headline':
        return (
          <motion.h1
            key="hero-el-headline"
            initial={isSubtle ? false : { opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, delay: 0.06, ease: [0.22, 1, 0.36, 1] }}
            className={`mt-3 max-w-3xl text-4xl sm:text-5xl lg:text-[62px] tracking-tight leading-[1.01] ${headingWeightClass}`}
            style={{
              fontFamily: headingFont,
              color: heroContrast,
            }}
          >
            {restaurant.name}
          </motion.h1>
        );

      case 'description': {
        const text =
          design.show_description && restaurant.description
            ? restaurant.description
            : design.hero_tagline;
        if (!text?.trim()) return null;
        return (
          <motion.p
            key="hero-el-description"
            initial={isSubtle ? false : { opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.12, ease: [0.22, 1, 0.36, 1] }}
            className="mt-4 max-w-xl text-sm sm:text-base leading-relaxed whitespace-pre-line"
            style={{ color: heroMutedColor }}
          >
            {text}
          </motion.p>
        );
      }

      case 'address': {
        if (!design.show_address || !restaurant.address) return null;
        return (
          <motion.a
            key="hero-el-address"
            initial={isSubtle ? false : { opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, delay: 0.16 }}
            whileHover={isSubtle ? undefined : { x: 2 }}
            href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
              restaurant.address
            )}`}
            target="_blank"
            rel="noreferrer"
            className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold hover:underline"
            style={{ color: heroMutedColor }}
          >
            <MapPin className="h-3.5 w-3.5 shrink-0" style={{ color: design.accent_color }} />
            <span>{restaurant.address}</span>
            <ArrowUpRight className="h-3 w-3 shrink-0 opacity-65" />
          </motion.a>
        );
      }

      case 'contacts':
        return (
          <div key="hero-el-contacts" className="w-full">
            {renderContactLinks(centered)}
          </div>
        );

      case 'ctas':
        return (
          <div key="hero-el-ctas" className="w-full">
            {renderHeroCtas(centered)}
          </div>
        );

      case 'stats': {
        if (!design.show_stats) return null;
        return (
          <motion.div
            key="hero-el-stats"
            initial={isSubtle ? false : { opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, delay: 0.28 }}
            className={`mt-6 grid grid-cols-3 gap-2 sm:gap-5 rounded-2xl border px-3 sm:px-5 py-3.5 backdrop-blur-md overflow-hidden ${
              centered ? 'mx-auto max-w-md w-full' : 'max-w-md w-full'
            }`}
            style={{
              borderColor: heroGlassBorder,
              background: heroGlassBg,
              color: heroContrast,
            }}
          >
            <div className="min-w-0">
              <p className="text-base sm:text-xl font-black tabular-nums break-words" style={{ color: heroAccent }}>
                {branchFilteredItems.length}
              </p>
              <p className="text-[10px] font-bold uppercase tracking-wider opacity-70 truncate">Dishes</p>
            </div>
            <div className="min-w-0">
              <p className="text-base sm:text-xl font-black tabular-nums break-words" style={{ color: heroAccent }}>
                {visibleCategoryCount}
              </p>
              <p className="text-[10px] font-bold uppercase tracking-wider opacity-70 truncate">Sections</p>
            </div>
            <div className="min-w-0">
              <p className="text-base sm:text-xl font-black tabular-nums break-words" style={{ color: heroAccent }}>
                {discountedDishes.length}
              </p>
              <p className="text-[10px] font-bold uppercase tracking-wider opacity-70 truncate">Specials</p>
            </div>
          </motion.div>
        );
      }

      default:
        return null;
    }
  };

  const renderSection = (sectionId: PublicMenuSectionId) => {
    switch (sectionId) {
      case 'hero': {
        const alignClasses =
          design.hero_alignment === 'center'
            ? 'items-center text-center'
            : design.hero_alignment === 'left'
            ? 'items-start text-left'
            : design.layout_mode === 'magazine-stack'
            ? 'items-center text-center'
            : 'items-center lg:items-start text-center lg:text-left';

        return (
          <section
            key="section-hero"
            className="relative overflow-hidden border-b"
            style={{
              background: design.hero_bg_color,
              borderColor: `${design.accent_color}30`,
            }}
          >
            {/* Optional Custom Cover Backdrop + Parallax */}
            {hasHeroCover && (
              <motion.div
                style={isCinematic ? { scale: heroCoverScale } : undefined}
                className="pointer-events-none absolute inset-0 overflow-hidden will-change-transform"
              >
                <img
                  src={design.cover_image_url!}
                  alt={`${restaurant.name} cover`}
                  referrerPolicy="no-referrer"
                  onError={() =>
                    setBrokenImages((prev) => ({
                      ...prev,
                      'hero-cover': true,
                    }))
                  }
                  className="h-full w-full object-cover"
                />
                <div
                  className="absolute inset-0"
                  style={{
                    background: `linear-gradient(180deg, rgba(8,10,16,${Math.max(
                      0.35,
                      (design.cover_overlay_opacity - 12) / 100
                    )}) 0%, rgba(8,10,16,${design.cover_overlay_opacity / 100}) 55%, rgba(8,10,16,${Math.min(
                      0.96,
                      (design.cover_overlay_opacity + 22) / 100
                    )}) 100%)`,
                  }}
                />
              </motion.div>
            )}

            {/* Dual-Gradient Animated Aura Orbs */}
            <div className="pointer-events-none absolute inset-0 overflow-hidden">
              {isLively ? (
                <>
                  <motion.div
                    animate={{
                      x: [0, 46, -26, 0],
                      y: [0, -30, 24, 0],
                      scale: [1, 1.08, 0.96, 1],
                    }}
                    transition={{ duration: 14, repeat: Infinity, ease: 'easeInOut' }}
                    className="absolute -top-36 left-1/5 h-[440px] w-[600px] rounded-full blur-[125px] opacity-40 will-change-transform"
                    style={{ background: design.accent_color }}
                  />
                  <motion.div
                    animate={{
                      x: [0, -38, 28, 0],
                      y: [0, 30, -24, 0],
                      scale: [1, 0.94, 1.07, 1],
                    }}
                    transition={{ duration: 18, repeat: Infinity, ease: 'easeInOut' }}
                    className="absolute -bottom-40 right-1/6 h-[380px] w-[520px] rounded-full blur-[135px] opacity-35 will-change-transform"
                    style={{ background: design.secondary_accent_color }}
                  />
                </>
              ) : (
                <div
                  className="absolute inset-0 opacity-30"
                  style={{
                    background: `radial-gradient(circle at 20% 15%, ${design.accent_color}55, transparent 48%), radial-gradient(circle at 82% 85%, ${design.secondary_accent_color}45, transparent 48%)`,
                  }}
                />
              )}
            </div>

            <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-8">
              {/* Compact Top Navigation Header */}
              <header
                className="flex items-center justify-between gap-3 py-4 border-b"
                style={{ borderColor: heroGlassBorder }}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div
                    className="h-8 w-8 rounded-xl overflow-hidden border shrink-0 shadow-sm"
                    style={{ borderColor: `${design.accent_color}65` }}
                  >
                    <img
                      src="/partnerlogo-icon.png"
                      alt="Partner"
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                  </div>
                  <div className="leading-tight min-w-0">
                    <p
                      className="text-xs font-black tracking-[0.18em] uppercase truncate"
                      style={{ color: heroContrast }}
                    >
                      {restaurant.name}
                    </p>
                    <p className="text-[10px] font-medium truncate" style={{ color: heroMutedColor }}>
                      {activeBranch ? `${activeBranch.name} · Digital Menu` : 'Digital Dining Menu'}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {branches.length > 1 && activeBranch && (
                    <button
                      type="button"
                      onClick={() => {
                        document
                          .getElementById('branch-selector-anchor')
                          ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                      }}
                      className="hidden sm:inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold whitespace-nowrap backdrop-blur-md transition hover:opacity-90"
                      style={{
                        background: heroGlassBg,
                        borderColor: heroGlassBorder,
                        color: heroContrast,
                      }}
                    >
                      <Store className="h-3.5 w-3.5 shrink-0" style={{ color: heroAccent }} />
                      <span>{activeBranch.name}</span>
                    </button>
                  )}

                  {activeCart.length > 0 && (
                    <motion.button
                      key={`hero-cart-${totalItems}`}
                      initial={{ scale: 0.9 }}
                      animate={{ scale: 1 }}
                      transition={{ type: 'spring', stiffness: 450, damping: 20 }}
                      type="button"
                      onClick={() => setShowOrderPopup(true)}
                      className="inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-black whitespace-nowrap shadow-lg"
                      style={{
                        background: accentGradient,
                        color: buttonText,
                      }}
                    >
                      <ShoppingBag className="h-3.5 w-3.5 shrink-0" />
                      <span className="tabular-nums">
                        {totalItems} · {restaurant.currency}
                        {formatPrice(totalPrice)}
                      </span>
                    </motion.button>
                  )}
                </div>
              </header>

              {/* HERO BODY DRIVEN BY `design.layout_mode` + `design.hero_elements_order` */}
              {design.layout_mode === 'magazine-stack' ? (
                <div className="py-12 sm:py-16 lg:py-20 max-w-4xl mx-auto">
                  <motion.div
                    style={isCinematic ? { y: heroTextY } : undefined}
                    className={`flex flex-col will-change-transform ${alignClasses}`}
                  >
                    {design.hero_elements_order.map((el) =>
                      renderHeroElement(el, heroResolvedCentered)
                    )}

                    {heroVisualDishes.length > 0 && (
                      <div className="mt-10 grid grid-cols-1 sm:grid-cols-3 gap-3.5 w-full">
                        {heroVisualDishes.map((dish, idx) => (
                          <motion.button
                            key={dish.id}
                            type="button"
                            onClick={() => scrollToDish(dish.id)}
                            initial={isSubtle ? false : { opacity: 0, y: 20 }}
                            animate={
                              isLively
                                ? { opacity: 1, y: [0, idx % 2 === 0 ? -5 : 5, 0] }
                                : { opacity: 1, y: 0 }
                            }
                            transition={
                              isLively
                                ? {
                                    opacity: { duration: 0.45, delay: 0.1 + idx * 0.08 },
                                    y: {
                                      duration: 4.8 + idx * 0.9,
                                      repeat: Infinity,
                                      ease: 'easeInOut',
                                    },
                                  }
                                : { duration: 0.45, delay: 0.1 + idx * 0.08 }
                            }
                            whileHover={{ y: -6, scale: 1.02 }}
                            className="group relative aspect-[4/3] overflow-hidden rounded-2xl border text-left shadow-2xl"
                            style={{
                              borderColor: `${design.accent_color}45`,
                              background: design.surface_color,
                            }}
                          >
                            <img
                              src={dish.image_url!}
                              alt={dish.name}
                              referrerPolicy="no-referrer"
                              onError={() =>
                                setBrokenImages((prev) => ({
                                  ...prev,
                                  [dish.id]: true,
                                }))
                              }
                              className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-108"
                            />
                            <div
                              className="absolute inset-0"
                              style={{
                                background:
                                  'linear-gradient(180deg, transparent 30%, rgba(10,12,20,0.9) 100%)',
                              }}
                            />
                            <div className="absolute inset-x-0 bottom-0 p-3.5 text-white">
                              <p className="text-sm font-black line-clamp-1">{dish.name}</p>
                              <p className="text-xs font-black tabular-nums break-words [overflow-wrap:anywhere]" style={{ color: heroOverlayAccent }}>
                                {restaurant.currency}
                                {formatPrice(getDiscountedPrice(dish, getActiveSizeForItem(dish)))}
                              </p>
                            </div>
                          </motion.button>
                        ))}
                      </div>
                    )}
                  </motion.div>
                </div>
              ) : design.layout_mode === 'full-bleed-cover' ? (
                <div className="py-14 sm:py-20 lg:py-24">
                  <motion.div
                    style={isCinematic ? { y: heroTextY } : undefined}
                    className={`max-w-3xl flex flex-col will-change-transform ${
                      design.hero_alignment === 'center'
                        ? 'mx-auto items-center text-center'
                        : 'items-start text-left'
                    }`}
                  >
                    {design.hero_elements_order.map((el) =>
                      renderHeroElement(el, heroResolvedCentered)
                    )}
                  </motion.div>
                </div>
              ) : (
                /* EDITORIAL SPLIT WITH FLOATING SIGNATURE COLLAGE */
                <div className="py-10 sm:py-14 lg:py-16 grid grid-cols-1 lg:grid-cols-[1.12fr_0.88fr] items-center gap-10 lg:gap-12">
                  <motion.div
                    style={isCinematic ? { y: heroTextY } : undefined}
                    className={`flex flex-col will-change-transform ${alignClasses}`}
                  >
                    {design.hero_elements_order.map((el) =>
                      renderHeroElement(el, heroResolvedCentered)
                    )}
                  </motion.div>

                  <motion.div
                    style={isCinematic ? { y: heroArtY } : undefined}
                    initial={isSubtle ? false : { opacity: 0, y: 24, scale: 0.97 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    transition={{ duration: 0.65, delay: 0.14, ease: [0.22, 1, 0.36, 1] }}
                    className="relative will-change-transform"
                  >
                    {heroVisualDishes.length > 0 ? (
                      <div className="grid grid-cols-2 gap-3 sm:gap-4">
                        {heroVisualDishes[0] && (
                          <motion.button
                            type="button"
                            onClick={() => scrollToDish(heroVisualDishes[0].id)}
                            animate={isLively ? { y: [0, -5, 0] } : undefined}
                            transition={{ duration: 6.2, repeat: Infinity, ease: 'easeInOut' }}
                            whileHover={{ y: -7, scale: 1.02 }}
                            className={`group relative overflow-hidden border text-left shadow-2xl ${
                              heroVisualDishes.length === 1
                                ? 'col-span-2 aspect-[16/10]'
                                : heroVisualDishes.length === 2
                                ? 'aspect-[4/5]'
                                : 'row-span-2 aspect-[4/5] sm:aspect-auto sm:h-full'
                            }`}
                            style={{
                              borderRadius: cardRadius,
                              borderColor: `${design.accent_color}48`,
                              background: design.surface_color,
                            }}
                          >
                            <img
                              src={heroVisualDishes[0].image_url!}
                              alt={heroVisualDishes[0].name}
                              referrerPolicy="no-referrer"
                              onError={() =>
                                setBrokenImages((prev) => ({
                                  ...prev,
                                  [heroVisualDishes[0].id]: true,
                                }))
                              }
                              className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-108"
                            />
                            <div
                              className="absolute inset-0"
                              style={{
                                background:
                                  'linear-gradient(180deg, transparent 35%, rgba(10,14,24,0.90) 100%)',
                              }}
                            />
                            <div className="absolute inset-x-0 bottom-0 p-4 text-white">
                              <p className="text-[10px] font-black uppercase tracking-[0.18em] text-white/75">
                                Signature Dish
                              </p>
                              <p
                                className="mt-0.5 text-base sm:text-lg font-black leading-tight line-clamp-1"
                                style={{ fontFamily: headingFont }}
                              >
                                {heroVisualDishes[0].name}
                              </p>
                              <p
                                className="mt-1 text-xs font-black tabular-nums break-words [overflow-wrap:anywhere]"
                                style={{ color: heroOverlayAccent }}
                              >
                                {restaurant.currency}
                                {formatPrice(
                                  getDiscountedPrice(
                                    heroVisualDishes[0],
                                    getActiveSizeForItem(heroVisualDishes[0])
                                  )
                                )}
                              </p>
                            </div>
                          </motion.button>
                        )}

                        {heroVisualDishes.slice(1, 3).map((dish, idx) => (
                          <motion.button
                            key={dish.id}
                            type="button"
                            onClick={() => scrollToDish(dish.id)}
                            animate={
                              isLively
                                ? { y: idx === 0 ? [0, -7, 0] : [0, 7, 0] }
                                : undefined
                            }
                            transition={{
                              duration: 5.2 + idx * 1.1,
                              repeat: Infinity,
                              ease: 'easeInOut',
                            }}
                            whileHover={{ scale: 1.04 }}
                            className={`group relative overflow-hidden border text-left shadow-xl will-change-transform ${
                              heroVisualDishes.length === 2 ? 'aspect-[4/5]' : 'aspect-[4/3]'
                            }`}
                            style={{
                              borderRadius: cardRadius,
                              borderColor: `${design.accent_color}38`,
                              background: design.surface_color,
                            }}
                          >
                            <img
                              src={dish.image_url!}
                              alt={dish.name}
                              referrerPolicy="no-referrer"
                              onError={() =>
                                setBrokenImages((prev) => ({
                                  ...prev,
                                  [dish.id]: true,
                                }))
                              }
                              className="h-full w-full object-cover transition-transform duration-700 group-hover:scale-108"
                            />
                            <div
                              className="absolute inset-0"
                              style={{
                                background:
                                  'linear-gradient(180deg, transparent 32%, rgba(10,14,24,0.88) 100%)',
                              }}
                            />
                            <div className="absolute inset-x-0 bottom-0 p-3.5 text-white">
                              <p
                                className="text-sm font-black leading-tight line-clamp-1"
                                style={{ fontFamily: headingFont }}
                              >
                                {dish.name}
                              </p>
                              <p
                                className="mt-0.5 text-xs font-black tabular-nums break-words [overflow-wrap:anywhere]"
                                style={{ color: heroOverlayAccent }}
                              >
                                {restaurant.currency}
                                {formatPrice(
                                  getDiscountedPrice(dish, getActiveSizeForItem(dish))
                                )}
                              </p>
                            </div>
                          </motion.button>
                        ))}
                      </div>
                    ) : (
                      <motion.div
                        animate={isLively ? { y: [0, -6, 0] } : undefined}
                        transition={{ duration: 6, repeat: Infinity, ease: 'easeInOut' }}
                        className="relative overflow-hidden border p-6 sm:p-8 shadow-2xl backdrop-blur-md"
                        style={{
                          borderRadius: cardRadius,
                          background: heroGlassBg,
                          borderColor: heroGlassBorder,
                          color: heroContrast,
                        }}
                      >
                        <div className="flex items-center gap-3 mb-5">
                          <span
                            className="flex h-11 w-11 items-center justify-center rounded-2xl"
                            style={{
                              background: accentGradient,
                              color: buttonText,
                            }}
                          >
                            <UtensilsCrossed className="h-5 w-5" />
                          </span>
                          <div>
                            <p
                              className="text-[10px] font-black uppercase tracking-[0.2em]"
                              style={{ color: heroAccent }}
                            >
                              Fresh From Kitchen
                            </p>
                            <h2
                              className="text-lg font-black"
                              style={{ fontFamily: headingFont }}
                            >
                              Crafted to Order
                            </h2>
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-3">
                          <div
                            className="rounded-2xl border p-4 min-w-0"
                            style={{ borderColor: heroGlassBorder }}
                          >
                            <p className="text-[11px] font-bold opacity-70">Available Dishes</p>
                            <p
                              className="mt-1 text-2xl font-black tabular-nums break-words"
                              style={{ color: heroAccent }}
                            >
                              {branchFilteredItems.length}
                            </p>
                          </div>

                          <div
                            className="rounded-2xl border p-4"
                            style={{ borderColor: heroGlassBorder }}
                          >
                            <p className="text-[11px] font-bold opacity-70">Ordering</p>
                            <p className="mt-1 text-sm font-black leading-snug">
                              {availableOrderingOptions.includes('dine_in') &&
                              availableOrderingOptions.includes('delivery')
                                ? 'Dine-in & Delivery'
                                : availableOrderingOptions.includes('delivery')
                                ? 'Delivery'
                                : 'Dine-in'}
                            </p>
                          </div>
                        </div>
                      </motion.div>
                    )}
                  </motion.div>
                </div>
              )}
            </div>
          </section>
        );
      }

      case 'categories_nav':
        return (
          <div
            key="section-categories-nav"
            className="sticky top-0 z-30 border-b backdrop-blur-xl"
            style={{
              background: `${design.bg_color}EB`,
              borderColor: design.border_color,
            }}
          >
            <div className="max-w-7xl mx-auto px-4 sm:px-8">
              <div className="flex items-center gap-2 py-2.5">
                <div className="flex-1 flex items-center gap-1.5 overflow-x-auto no-scrollbar py-0.5">
                  <button
                    type="button"
                    onClick={() => scrollToCategory('all')}
                    className="relative shrink-0 rounded-xl px-3.5 py-2 text-xs font-black whitespace-nowrap transition-colors"
                    style={{
                      color:
                        selectedCategory === 'all'
                          ? buttonText
                          : pageText,
                    }}
                  >
                    {selectedCategory === 'all' && (
                      <motion.span
                        layoutId="public-cat-pill"
                        transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                        className="absolute inset-0 rounded-xl"
                        style={{ background: accentGradient }}
                      />
                    )}
                    <span className="relative z-10">All</span>
                  </button>

                  {categories.map((category) => {
                    const isSelected = selectedCategory === category.id;
                    const count = categoryCounts[category.id] || 0;
                    if (count === 0) return null;

                    return (
                      <button
                        key={category.id}
                        type="button"
                        onClick={() => scrollToCategory(category.id)}
                        className="relative shrink-0 inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold whitespace-nowrap transition-colors"
                        style={{
                          color: isSelected ? buttonText : pageText,
                        }}
                      >
                        {isSelected && (
                          <motion.span
                            layoutId="public-cat-pill"
                            transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                            className="absolute inset-0 rounded-xl"
                            style={{ background: accentGradient }}
                          />
                        )}
                        <span className="relative z-10">{category.name}</span>
                        <span className="relative z-10 text-[10px] font-black tabular-nums opacity-70">
                          {count}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {activeCart.length > 0 && (
                  <motion.button
                    key={`nav-cart-${totalItems}`}
                    initial={{ scale: 0.9 }}
                    animate={{ scale: 1 }}
                    transition={{ type: 'spring', stiffness: 440, damping: 22 }}
                    type="button"
                    onClick={() => setShowOrderPopup(true)}
                    className="hidden sm:inline-flex shrink-0 items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-black whitespace-nowrap shadow-sm"
                    style={{
                      background: accentGradient,
                      color: buttonText,
                    }}
                  >
                    <ShoppingBag className="h-3.5 w-3.5 shrink-0" />
                    <span className="tabular-nums">
                      {totalItems} · {restaurant.currency}
                      {formatPrice(grandTotal)}
                    </span>
                  </motion.button>
                )}

                {design.show_search && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowSearchBar((prev) => {
                        if (prev) setSearchQuery('');
                        return !prev;
                      });
                    }}
                    aria-label="Search menu"
                    className="shrink-0 h-9 w-9 rounded-xl border flex items-center justify-center transition"
                    style={{
                      borderColor: showSearchBar ? design.accent_color : design.border_color,
                      background: showSearchBar ? accentSoftBg : design.surface_color,
                      color: showSearchBar ? pageAccent : solidSurfaceText,
                    }}
                  >
                    {showSearchBar ? <X className="h-4 w-4" /> : <Search className="h-4 w-4" />}
                  </button>
                )}
              </div>

              <AnimatePresence>
                {design.show_search && showSearchBar && (
                  <motion.div
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: 'auto', opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    transition={{ duration: 0.2 }}
                    className="overflow-hidden"
                  >
                    <div className="pb-3">
                      <div className="relative">
                        <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 opacity-50" style={{ color: solidSurfaceText }} />
                        <input
                          type="search"
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                          placeholder="Search dishes, ingredients, or sizes..."
                          className="w-full rounded-xl border pl-10 pr-4 py-2.5 text-sm outline-none"
                          style={{
                            background: design.surface_color,
                            borderColor: design.border_color,
                            color: solidSurfaceText,
                          }}
                        />
                      </div>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
        );

      case 'branches': {
        if (branches.length <= 1) return null;
        return (
          <div
            key="section-branches"
            className={`max-w-7xl mx-auto px-4 sm:px-8 ${sectionSpacingStyle.blockPy}`}
          >
            <motion.div
              id="branch-selector-anchor"
              initial={isSubtle ? false : { opacity: 0, y: 12 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.3 }}
              transition={{ duration: 0.35 }}
              className="flex flex-col gap-2.5 border p-4 sm:flex-row sm:items-center sm:justify-between"
              style={{ ...cardPresentationStyle(false), color: surfaceText }}
            >
              <div className="flex items-center gap-2.5">
                <span
                  className="flex h-8 w-8 items-center justify-center rounded-xl shrink-0"
                  style={{
                    background: accentSoftBg,
                    color: surfaceAccent,
                  }}
                >
                  <Store className="h-4 w-4" />
                </span>
                <label
                  htmlFor="public-menu-branch"
                  className="text-xs font-bold"
                  style={{ color: surfaceText }}
                >
                  Ordering from branch
                </label>
              </div>

              <select
                id="public-menu-branch"
                value={selectedBranchId}
                onChange={(event) => {
                  setBranchManuallySelected(true);
                  setBranchRoutingMessage('');
                  setSelectedBranchId(event.target.value);
                }}
                className="min-w-0 rounded-xl border px-3 py-2 text-sm font-semibold sm:min-w-64 outline-none"
                style={{
                  background: design.bg_color,
                  color: pageText,
                  borderColor: design.border_color,
                }}
              >
                {branches.map((branch) => (
                  <option key={branch.id} value={branch.id}>
                    {branch.name}
                  </option>
                ))}
              </select>
            </motion.div>
          </div>
        );
      }

      case 'banners': {
        if (!hasActiveBanner) return null;
        return (
          <motion.div
            key="section-banners"
            initial={isSubtle ? false : { opacity: 0, y: 18 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.2 }}
            transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
            className={`max-w-7xl mx-auto px-4 sm:px-8 ${sectionSpacingStyle.blockPy}`}
          >
            <PublicMenuBanner
              config={bannerConfig}
              design={design}
              onSelectCategory={(catId) => scrollToCategory(catId)}
            />
          </motion.div>
        );
      }

      case 'specials': {
        if (
          !design.show_specials ||
          discountedDishes.length === 0 ||
          selectedCategory !== 'all' ||
          normalizedQuery
        ) {
          return null;
        }
        return (
          <section
            key="section-specials"
            id="specials-anchor"
            className={`scroll-mt-24 max-w-7xl mx-auto px-4 sm:px-8 ${sectionSpacingStyle.blockPy}`}
          >
            <motion.div
              initial={isSubtle ? false : { opacity: 0, y: 12 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.3 }}
              transition={{ duration: 0.4 }}
              className="mb-4 flex items-end justify-between gap-4"
            >
              <div>
                <p
                  className="text-[11px] font-black uppercase tracking-[0.2em]"
                  style={{ color: pageAccent }}
                >
                  Limited Offers
                </p>
                <h2
                  className={`mt-0.5 text-2xl sm:text-3xl tracking-tight ${headingWeightClass}`}
                  style={{
                    fontFamily: headingFont,
                    color: pageText,
                  }}
                >
                  {design.specials_title || 'Chef Specials & Active Offers'}
                </h2>
              </div>
            </motion.div>

            <div className="flex gap-4 overflow-x-auto no-scrollbar pb-2 snap-x snap-mandatory sm:grid sm:grid-cols-2 lg:grid-cols-3 sm:overflow-visible">
              {discountedDishes.slice(0, 3).map((item, idx) => {
                const activeSize = getActiveSizeForItem(item);
                const originalPrice = getBasePriceForSize(item, activeSize);
                const finalPrice = getDiscountedPrice(item, activeSize);
                const discountLabel = getDiscountLabel(item);
                const addons = availableAddonsForItem(item);
                const hasBroken = Boolean(brokenImages[item.id]);

                return (
                  <motion.article
                    key={`special-${item.id}`}
                    initial={isSubtle ? false : { opacity: 0, y: 20, scale: 0.98 }}
                    whileInView={{ opacity: 1, y: 0, scale: 1 }}
                    viewport={{ once: true, amount: 0.15 }}
                    transition={{ duration: 0.42, delay: idx * 0.08 }}
                    whileHover={isSubtle ? undefined : { y: -6, scale: 1.015 }}
                    className="group min-w-[270px] sm:min-w-0 snap-start flex flex-col overflow-hidden border transition-shadow hover:shadow-2xl"
                    style={{ ...cardPresentationStyle(true), color: surfaceText }}
                  >
                    {design.show_item_images && (
                      <div
                        className="relative aspect-[16/10] w-full overflow-hidden border-b"
                        style={{
                          background: design.bg_color,
                          borderColor: design.border_color,
                        }}
                      >
                        {item.image_url && !hasBroken ? (
                          <img
                            src={item.image_url}
                            alt={item.name}
                            referrerPolicy="no-referrer"
                            onError={() =>
                              setBrokenImages((prev) => ({
                                ...prev,
                                [item.id]: true,
                              }))
                            }
                            className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-108"
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center">
                            <UtensilsCrossed
                              className="h-8 w-8 opacity-30"
                              style={{ color: pageAccent }}
                            />
                          </div>
                        )}
                        <motion.span
                          animate={isLively ? { scale: [1, 1.05, 1] } : undefined}
                          transition={{ duration: 2.6, repeat: Infinity, ease: 'easeInOut' }}
                          className="absolute top-3 left-3 rounded-lg px-2.5 py-1 text-[10px] font-black uppercase tracking-wider shadow whitespace-nowrap"
                          style={{
                            background: accentGradient,
                            color: buttonText,
                          }}
                        >
                          {discountLabel}
                        </motion.span>
                      </div>
                    )}

                    <div className="flex-1 flex flex-col p-4 min-w-0">
                      <div className="min-w-0">
                        {!design.show_item_images && (
                          <span
                            className="mb-1.5 inline-block rounded-lg px-2 py-0.5 text-[10px] font-black uppercase tracking-wider"
                            style={{
                              background: accentSoftBg,
                              color: surfaceAccent,
                            }}
                          >
                            {discountLabel}
                          </span>
                        )}
                        <h3
                          className={`min-w-0 text-base font-black leading-snug break-words ${headingWeightClass}`}
                          style={{ fontFamily: headingFont, color: surfaceText }}
                        >
                          {item.name}
                        </h3>
                      </div>

                      {item.description && (
                        <p
                          className="mt-1.5 text-xs leading-relaxed line-clamp-2"
                          style={{ color: surfaceMuted }}
                        >
                          {item.description}
                        </p>
                      )}

                      <div
                        className="mt-auto pt-3.5 border-t flex flex-wrap items-center justify-between gap-2.5"
                        style={{ borderColor: `${design.border_color}99` }}
                      >
                        <div className="min-w-0 max-w-full tabular-nums">
                          <span
                            className="block text-[11px] line-through opacity-55 break-words [overflow-wrap:anywhere]"
                            style={{ color: surfaceMuted }}
                          >
                            {restaurant.currency}
                            {formatPrice(originalPrice)}
                          </span>
                          <span
                            className="block text-sm sm:text-base font-black leading-tight break-words [overflow-wrap:anywhere]"
                            style={{ color: surfaceAccent }}
                          >
                            {restaurant.currency}
                            {formatPrice(finalPrice)}
                          </span>
                        </div>

                        <motion.button
                          whileHover={isSubtle ? undefined : { scale: 1.02 }}
                          whileTap={{ scale: 0.97 }}
                          type="button"
                          onClick={() => openExtrasSelector(item)}
                          className="inline-flex shrink-0 min-h-[40px] items-center justify-center gap-1.5 px-4 py-2 text-xs font-black whitespace-nowrap shadow-sm transition hover:opacity-95"
                          style={{
                            borderRadius: innerRadius,
                            background: accentGradient,
                            color: buttonText,
                          }}
                        >
                          <Plus className="h-3.5 w-3.5 shrink-0" />
                          <span>{addons.length > 0 ? 'Customize & Add' : 'Add Special'}</span>
                        </motion.button>
                      </div>
                    </div>
                  </motion.article>
                );
              })}
            </div>
          </section>
        );
      }

      case 'menu_grid':
        return (
          <main
            key="section-menu-grid"
            id="menu-interface"
            className={`relative z-10 max-w-7xl mx-auto px-4 sm:px-8 ${sectionSpacingStyle.blockPy} pb-24`}
          >
            {/* MENU CATEGORIES & DISH GRID */}
            <div id="menu-grid-anchor" className={`scroll-mt-20 ${sectionSpacingStyle.listSpace}`}>
              {categories.map((category) => {
                const items = branchFilteredItems.filter((item) => {
                  if (item.category_id !== category.id) return false;
                  if (selectedCategory !== 'all' && selectedCategory !== category.id) return false;
                  if (!normalizedQuery) return true;
                  const sizes = availableSizesForItem(item);
                  return (
                    item.name.toLowerCase().includes(normalizedQuery) ||
                    (item.description || '').toLowerCase().includes(normalizedQuery) ||
                    sizes.some((s) => s.name.toLowerCase().includes(normalizedQuery))
                  );
                });

                if (items.length === 0) return null;

                return (
                  <section
                    key={category.id}
                    id={`category-${category.id}`}
                    className="scroll-mt-20"
                  >
                    <motion.div
                      initial={isSubtle ? false : { opacity: 0, x: -10 }}
                      whileInView={{ opacity: 1, x: 0 }}
                      viewport={{ once: true, amount: 0.35 }}
                      transition={{ duration: 0.35 }}
                      className="mb-5 flex items-baseline justify-between gap-4 border-b pb-3"
                      style={{ borderColor: design.border_color }}
                    >
                      <div className="flex items-center gap-3">
                        <span
                          className="h-5 w-1.5 rounded-full"
                          style={{ background: accentGradient }}
                        />
                        <h2
                          className={`text-2xl sm:text-3xl tracking-tight ${headingWeightClass}`}
                          style={{
                            fontFamily: headingFont,
                            color: pageText,
                          }}
                        >
                          {category.name}
                        </h2>
                      </div>
                      <span
                        className="text-xs font-bold tabular-nums shrink-0"
                        style={{ color: pageMuted }}
                      >
                        {items.length} {items.length === 1 ? 'dish' : 'dishes'}
                      </span>
                    </motion.div>

                    <div className={`grid ${sectionSpacingStyle.cardGap} ${gridColumnsClass}`}>
                      {items.map((item, idx) => {
                        const sizes = availableSizesForItem(item);
                        const addons = availableAddonsForItem(item);
                        const activeSize = getActiveSizeForItem(item);

                        const discounted = isDiscountCurrentlyActive(item);
                        const originalPrice = getBasePriceForSize(item, activeSize);
                        const finalPrice = getDiscountedPrice(item, activeSize);
                        const discountLabel = getDiscountLabel(item);

                        const activeSizeQty = getActiveSizeQuantity(item);
                        const totalQty = getTotalItemQuantity(item.id);
                        const hasBroken = Boolean(brokenImages[item.id]);

                        return (
                          <motion.article
                            key={item.id}
                            id={`dish-${item.id}`}
                            initial={
                              isSubtle
                                ? false
                                : { opacity: 0, y: isCinematic ? 22 : 14, scale: 0.985 }
                            }
                            whileInView={{ opacity: 1, y: 0, scale: 1 }}
                            viewport={{ once: true, amount: 0.12 }}
                            transition={{
                              duration: isCinematic ? 0.44 : 0.3,
                              delay: Math.min((idx % 4) * 0.05, 0.18),
                              ease: [0.22, 1, 0.36, 1],
                            }}
                            whileHover={isSubtle ? undefined : { y: -4, scale: 1.01 }}
                            className="group relative overflow-hidden border p-4 sm:p-5 transition-all"
                            style={{ ...cardPresentationStyle(totalQty > 0), color: surfaceText }}
                          >
                            {isLively && (
                              <span
                                aria-hidden="true"
                                className="pointer-events-none absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-white/[0.05] to-transparent transition-transform duration-700 group-hover:translate-x-full"
                              />
                            )}

                            <div
                              className={`relative h-full min-w-0 grid gap-y-3 ${
                                design.show_item_images
                                  ? 'grid-cols-[84px_minmax(0,1fr)] sm:grid-cols-[112px_minmax(0,1fr)] gap-x-3.5 sm:gap-x-4 content-between'
                                  : 'grid-cols-1 content-between'
                              }`}
                            >
                              {design.show_item_images && (
                                <div
                                  className="relative col-start-1 row-start-1 sm:row-span-2 h-[84px] w-[84px] sm:h-28 sm:w-28 shrink-0 overflow-hidden border"
                                  style={{
                                    borderRadius: innerRadius,
                                    background: design.bg_color,
                                    borderColor: design.border_color,
                                  }}
                                >
                                  {item.image_url && !hasBroken ? (
                                    <img
                                      src={item.image_url}
                                      alt={item.name}
                                      referrerPolicy="no-referrer"
                                      onError={() =>
                                        setBrokenImages((prev) => ({
                                          ...prev,
                                          [item.id]: true,
                                        }))
                                      }
                                      className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-108"
                                    />
                                  ) : (
                                    <div className="flex h-full w-full items-center justify-center">
                                      <UtensilsCrossed
                                        className="h-6 w-6 opacity-25"
                                        style={{ color: pageAccent }}
                                      />
                                    </div>
                                  )}

                                  {discounted && (
                                    <span
                                      className="absolute top-1.5 left-1.5 rounded-lg px-2 py-0.5 text-[9px] font-black uppercase tracking-wider shadow whitespace-nowrap"
                                      style={{
                                        background: accentGradient,
                                        color: buttonText,
                                      }}
                                    >
                                      {discountLabel}
                                    </span>
                                  )}
                                </div>
                              )}

                              <div
                                className={`min-w-0 ${
                                  design.show_item_images
                                    ? 'col-start-2 row-start-1'
                                    : ''
                                }`}
                              >
                                {!design.show_item_images && discounted && (
                                  <span
                                    className="mb-1 inline-block rounded-md px-2 py-0.5 text-[9px] font-black uppercase tracking-wider"
                                    style={{
                                      background: accentSoftBg,
                                      color: surfaceAccent,
                                    }}
                                  >
                                    {discountLabel}
                                  </span>
                                )}
                                <h3
                                  className={`text-base sm:text-lg leading-snug break-words ${headingWeightClass}`}
                                  style={{
                                    fontFamily: headingFont,
                                    color: surfaceText,
                                  }}
                                >
                                  {item.name}
                                </h3>

                                {item.description && (
                                  <p
                                    className="mt-1.5 text-xs sm:text-[13px] leading-relaxed line-clamp-2"
                                    style={{ color: surfaceMuted }}
                                  >
                                    {item.description}
                                  </p>
                                )}
                              </div>

                              <div
                                className={`min-w-0 flex flex-col justify-end ${
                                  design.show_item_images
                                    ? 'col-span-2 sm:col-span-1 sm:col-start-2 sm:row-start-2'
                                    : ''
                                }`}
                              >
                                {/* Interactive Size Picker with spring layoutId highlight */}
                                {sizes.length > 0 && (
                                  <div className="mb-3 flex flex-wrap gap-1.5">
                                    {sizes.map((size) => {
                                      const isSelectedSize = activeSize?.id === size.id;
                                      const sizePrice = getDiscountedPrice(item, {
                                        id: size.id,
                                        name: size.name,
                                        price: Number(size.price) || 0,
                                      });
                                      return (
                                        <button
                                          key={size.id}
                                          type="button"
                                          onClick={() =>
                                            setSelectedSizesByItem((prev) => ({
                                              ...prev,
                                              [item.id]: size.id,
                                            }))
                                          }
                                          className="relative max-w-full inline-flex flex-wrap items-center gap-1 rounded-xl border px-2.5 py-1.5 text-[11px] font-bold tabular-nums transition-colors text-left"
                                          style={{
                                            borderColor: isSelectedSize
                                              ? design.accent_color
                                              : design.border_color,
                                            background: isSelectedSize
                                              ? 'transparent'
                                              : design.bg_color,
                                            color: isSelectedSize
                                              ? surfaceAccent
                                              : pageText,
                                          }}
                                        >
                                          {isSelectedSize && (
                                            <motion.span
                                              layoutId={`card-size-${item.id}`}
                                              transition={{
                                                type: 'spring',
                                                stiffness: 420,
                                                damping: 32,
                                              }}
                                              className="absolute inset-0 rounded-[11px]"
                                              style={{ background: accentSoftBg }}
                                            />
                                          )}
                                          <span className="relative z-10">{size.name}</span>
                                          <span className="relative z-10 opacity-80 break-words [overflow-wrap:anywhere]">
                                            · {restaurant.currency}
                                            {formatPrice(sizePrice)}
                                          </span>
                                        </button>
                                      );
                                    })}
                                  </div>
                                )}

                                {/* Price beside Morphing Add / Quantity Stepper */}
                                <div
                                  className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-t pt-2.5 sm:border-t-0 sm:pt-1"
                                  style={{ borderColor: `${design.border_color}88` }}
                                >
                                  <motion.div
                                    key={`${item.id}-price-${activeSize?.id || 'base'}`}
                                    initial={{ opacity: 0.6, y: -3 }}
                                    animate={{ opacity: 1, y: 0 }}
                                    transition={{ duration: 0.18 }}
                                    className="min-w-0 max-w-full tabular-nums"
                                  >
                                    {discounted && (
                                      <span
                                        className="block text-[11px] line-through opacity-60 break-words [overflow-wrap:anywhere]"
                                        style={{ color: surfaceMuted }}
                                      >
                                        {restaurant.currency}
                                        {formatPrice(originalPrice)}
                                      </span>
                                    )}
                                    <span
                                      className="block text-sm sm:text-base font-black leading-tight break-words [overflow-wrap:anywhere]"
                                      style={{ color: surfaceAccent }}
                                    >
                                      {restaurant.currency}
                                      {formatPrice(finalPrice)}
                                    </span>
                                  </motion.div>

                                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                                    {totalQty > activeSizeQty && (
                                      <span
                                        className="text-[11px] font-bold tabular-nums"
                                        style={{ color: surfaceAccent }}
                                      >
                                        {totalQty} in order
                                      </span>
                                    )}

                                    <AnimatePresence mode="wait" initial={false}>
                                      {activeSizeQty === 0 ? (
                                        <motion.button
                                          key="add-btn"
                                          initial={{ opacity: 0, scale: 0.94 }}
                                          animate={{ opacity: 1, scale: 1 }}
                                          exit={{ opacity: 0, scale: 0.94 }}
                                          whileTap={{ scale: 0.96 }}
                                          transition={{ duration: 0.16 }}
                                          type="button"
                                          onClick={() => openExtrasSelector(item)}
                                          className="inline-flex min-h-[38px] items-center gap-1.5 px-4 py-2 text-xs font-black whitespace-nowrap shadow-sm"
                                          style={{
                                            borderRadius: innerRadius,
                                            background: accentGradient,
                                            color: buttonText,
                                          }}
                                        >
                                          <Plus className="h-3.5 w-3.5 shrink-0" />
                                          <span>
                                            {addons.length > 0
                                              ? 'Customize & Add'
                                              : activeSize
                                              ? `Add ${activeSize.name}`
                                              : 'Add'}
                                          </span>
                                        </motion.button>
                                      ) : (
                                        <motion.div
                                          key="stepper-ctrl"
                                          initial={{ opacity: 0, scale: 0.94 }}
                                          animate={{ opacity: 1, scale: 1 }}
                                          exit={{ opacity: 0, scale: 0.94 }}
                                          transition={{ duration: 0.16 }}
                                          className="flex items-center gap-2"
                                        >
                                          <div
                                            className="inline-flex items-center border p-0.5"
                                            style={{
                                              borderRadius: innerRadius,
                                              borderColor: `${design.accent_color}55`,
                                              background: accentSoftBg,
                                            }}
                                          >
                                            <button
                                              type="button"
                                              aria-label={`Remove one ${item.name}`}
                                              onClick={() =>
                                                decreaseQuantity(item.id, [], activeSize)
                                              }
                                              className="flex h-8 w-8 items-center justify-center rounded-lg transition hover:opacity-80"
                                              style={{ color: surfaceAccent }}
                                            >
                                              <Minus className="h-3.5 w-3.5" />
                                            </button>
                                            <motion.span
                                              key={activeSizeQty}
                                              initial={{ scale: 0.8 }}
                                              animate={{ scale: 1 }}
                                              className="min-w-[26px] text-center text-xs font-black tabular-nums"
                                              style={{ color: surfaceText }}
                                            >
                                              {activeSizeQty}
                                            </motion.span>
                                            <button
                                              type="button"
                                              aria-label={`Add one more ${item.name}`}
                                              onClick={() => addToCart(item, [], activeSize)}
                                              className="flex h-8 w-8 items-center justify-center rounded-lg transition hover:opacity-80"
                                              style={{ color: surfaceAccent }}
                                            >
                                              <Plus className="h-3.5 w-3.5" />
                                            </button>
                                          </div>

                                          {addons.length > 0 && (
                                            <button
                                              type="button"
                                              onClick={() => openCustomizeModal(item)}
                                              className="inline-flex min-h-[38px] items-center gap-1 border px-3 py-2 text-[11px] font-bold whitespace-nowrap transition hover:opacity-85"
                                              style={{
                                                borderRadius: innerRadius,
                                                borderColor: design.border_color,
                                                color: surfaceText,
                                              }}
                                            >
                                              <SlidersHorizontal className="h-3 w-3 shrink-0" />
                                              <span>Extras</span>
                                            </button>
                                          )}
                                        </motion.div>
                                      )}
                                    </AnimatePresence>
                                  </div>
                                </div>
                              </div>
                            </div>
                          </motion.article>
                        );
                      })}
                    </div>
                  </section>
                );
              })}

              {menuItems.length > 0 && matchingFilteredCount === 0 && (
                <div
                  className="border py-14 px-6 text-center"
                  style={{ ...cardPresentationStyle(false), color: surfaceText }}
                >
                  <Search
                    className="mx-auto h-7 w-7 opacity-40"
                    style={{ color: surfaceAccent }}
                  />
                  <p className="mt-3 text-base font-black">No matching dishes found</p>
                  <p className="mt-1 text-xs" style={{ color: surfaceMuted }}>
                    Try another dish name, ingredient, or reset your filter.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setSelectedCategory('all');
                    }}
                    className="mt-4 inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-black whitespace-nowrap"
                    style={{
                      background: accentGradient,
                      color: buttonText,
                    }}
                  >
                    Show All Dishes
                  </button>
                </div>
              )}

              {menuItems.length === 0 && (
                <div
                  className="border py-16 text-center"
                  style={{ ...cardPresentationStyle(false), color: surfaceText }}
                >
                  <UtensilsCrossed
                    className="mx-auto h-8 w-8 opacity-40"
                    style={{ color: surfaceAccent }}
                  />
                  <p className="mt-3 text-base font-black">Menu is being updated</p>
                  <p className="mt-1 text-xs" style={{ color: surfaceMuted }}>
                    Check back shortly for dishes.
                  </p>
                </div>
              )}
            </div>
          </main>
        );

      case 'footer':
        if (!design.show_footer_branding) return null;
        return (
          <footer
            key="section-footer"
            className="border-t py-12"
            style={{
              background: design.hero_bg_color,
              borderColor: `${design.accent_color}28`,
              color: footerContrast,
            }}
          >
            <div className="max-w-7xl mx-auto px-6 flex flex-col sm:flex-row items-center justify-between gap-5 text-center sm:text-left">
              <div className="inline-flex items-center gap-3">
                {restaurant.logo_url && !brokenImages['restaurant-logo'] ? (
                  <img
                    src={restaurant.logo_url}
                    alt={restaurant.name}
                    referrerPolicy="no-referrer"
                    className="h-10 w-10 rounded-xl object-cover border"
                    style={{ borderColor: `${design.accent_color}65` }}
                  />
                ) : (
                  <div
                    className="h-10 w-10 rounded-xl overflow-hidden border"
                    style={{ borderColor: `${design.accent_color}65` }}
                  >
                    <img
                      src="/partnerlogo-icon.png"
                      alt="Partner"
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover"
                    />
                  </div>
                )}
                <div>
                  <span className="block text-sm font-black tracking-wide">
                    {restaurant.name}
                  </span>
                  {design.footer_note.trim() ? (
                    <span className="block text-xs opacity-75 mt-0.5 max-w-md">
                      {design.footer_note}
                    </span>
                  ) : (
                    <span className="block text-[11px] opacity-65">
                      Freshly prepared digital dining menu
                    </span>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-center gap-2.5">
                {restaurant.instagram_url && (
                  <a
                    href={restaurant.instagram_url}
                    target="_blank"
                    rel="noreferrer"
                    aria-label="Instagram"
                    className="inline-flex h-9 items-center gap-1 rounded-xl border px-3 text-xs font-bold opacity-85 hover:opacity-100 transition whitespace-nowrap"
                    style={{ borderColor: `${design.accent_color}45` }}
                  >
                    <span>Instagram</span>
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </a>
                )}
                {restaurant.facebook_url && (
                  <a
                    href={restaurant.facebook_url}
                    target="_blank"
                    rel="noreferrer"
                    aria-label="Facebook"
                    className="inline-flex h-9 items-center gap-1 rounded-xl border px-3 text-xs font-bold opacity-85 hover:opacity-100 transition whitespace-nowrap"
                    style={{ borderColor: `${design.accent_color}45` }}
                  >
                    <span>Facebook</span>
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </a>
                )}
                {restaurant.website_url && (
                  <a
                    href={
                      restaurant.website_url.startsWith('http')
                        ? restaurant.website_url
                        : `https://${restaurant.website_url}`
                    }
                    target="_blank"
                    rel="noreferrer"
                    aria-label="Website"
                    className="flex h-9 w-9 items-center justify-center rounded-xl border opacity-80 hover:opacity-100 transition"
                    style={{ borderColor: `${design.accent_color}45` }}
                  >
                    <Globe className="h-4 w-4" />
                  </a>
                )}
                <span className="text-xs opacity-65 pl-1">
                  Powered by Partner
                </span>
              </div>
            </div>
          </footer>
        );

      default:
        return null;
    }
  };

  return (
    <MotionConfig reducedMotion="user">
      <div
        className="relative min-h-screen overflow-x-clip"
        style={{
          background: design.bg_color,
          color: pageText,
          fontFamily: 'var(--font-public-sans), system-ui, sans-serif',
        }}
      >
        {/* ==================================================
            SCROLL PROGRESS RIBBON (GPU COMPOSITED)
        ================================================== */}
        <motion.div
          aria-hidden="true"
          style={{
            scaleX: smoothProgress,
            background: accentGradient,
          }}
          className="fixed top-0 inset-x-0 z-[95] h-[3px] origin-left will-change-transform"
        />

        {/* Ambient floating glow layers across the page when lively/cinematic */}
        {isLively && (
          <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
            <motion.div
              animate={{ x: [0, 30, -20, 0], y: [0, 40, -15, 0] }}
              transition={{ duration: 22, repeat: Infinity, ease: 'easeInOut' }}
              className="absolute top-1/3 -left-32 h-80 w-80 rounded-full blur-[130px] opacity-[0.09] will-change-transform"
              style={{ background: design.accent_color }}
            />
            <motion.div
              animate={{ x: [0, -28, 22, 0], y: [0, -35, 25, 0] }}
              transition={{ duration: 26, repeat: Infinity, ease: 'easeInOut' }}
              className="absolute bottom-1/4 -right-32 h-96 w-96 rounded-full blur-[140px] opacity-[0.08] will-change-transform"
              style={{ background: design.secondary_accent_color }}
            />
          </div>
        )}

        {/* ==================================================
            TRANSIENT ORDER TOAST
        ================================================== */}
        <AnimatePresence>
          {orderNotice && (
            <motion.div
              initial={{ opacity: 0, y: -20, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -18, scale: 0.96 }}
              transition={{ type: 'spring', stiffness: 360, damping: 28 }}
              className="fixed top-4 left-1/2 -translate-x-1/2 z-[90] w-[min(calc(100vw-2rem),460px)]"
            >
              <div
                className="flex items-center gap-3 rounded-2xl border px-4 py-3.5 shadow-2xl backdrop-blur-xl"
                style={{
                  background: design.surface_color,
                  borderColor:
                    orderNotice.type === 'success' ? design.accent_color : '#EF4444',
                  color: solidSurfaceText,
                }}
              >
                {orderNotice.type === 'success' ? (
                  <CheckCircle2 className="h-5 w-5 shrink-0" style={{ color: solidSurfaceAccent }} />
                ) : (
                  <AlertCircle className="h-5 w-5 shrink-0 text-red-500" />
                )}
                <p className="flex-1 text-xs sm:text-sm font-bold leading-snug">
                  {orderNotice.message}
                </p>
                <button
                  type="button"
                  onClick={() => setOrderNotice(null)}
                  className="rounded-lg p-1 opacity-60 hover:opacity-100"
                  aria-label="Dismiss notification"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* ==================================================
            FEEDBACK FLOATING WIDGET
        ================================================== */}
        {restaurant?.email && (
          <div
            className={`fixed right-4 sm:right-6 z-40 flex flex-col items-end gap-3 transition-all ${
              activeCart.length > 0 && !showOrderPopup ? 'bottom-22 sm:bottom-24' : 'bottom-5 sm:bottom-6'
            }`}
          >
            <AnimatePresence>
              {showFeedback && (
                <motion.div
                  initial={{ opacity: 0, y: 14, scale: 0.95 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 12, scale: 0.95 }}
                  transition={{ type: 'spring', stiffness: 340, damping: 28 }}
                  className="w-[min(calc(100vw-2rem),350px)] rounded-3xl border p-5 shadow-2xl backdrop-blur-xl"
                  style={{
                    background: design.surface_color,
                    borderColor: design.border_color,
                    color: solidSurfaceText,
                  }}
                >
                  <div className="mb-3 flex items-start justify-between gap-4">
                    <div>
                      <p
                        className="text-[10px] font-black uppercase tracking-[0.18em]"
                        style={{ color: solidSurfaceAccent }}
                      >
                        Guest Feedback
                      </p>
                      <h2 className="mt-1 text-base font-black">How was your experience?</h2>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowFeedback(false)}
                      aria-label="Close feedback"
                      className="rounded-full p-1.5 opacity-60 hover:opacity-100"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                  <form onSubmit={handleFeedbackSubmit}>
                    <textarea
                      value={feedback}
                      onChange={(event) => {
                        setFeedback(event.target.value);
                        setFeedbackSent(false);
                      }}
                      required
                      rows={3}
                      placeholder="Share your feedback with us..."
                      className="w-full resize-none rounded-2xl border px-3.5 py-2.5 text-sm outline-none"
                      style={{
                        background: design.bg_color,
                        borderColor: design.border_color,
                        color: pageText,
                      }}
                    />
                    <button
                      type="submit"
                      className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-black uppercase tracking-[0.12em] whitespace-nowrap"
                      style={{
                        background: accentGradient,
                        color: buttonText,
                      }}
                    >
                      <Mail className="h-4 w-4 shrink-0" />
                      {feedbackSent ? 'Opening email app' : 'Send feedback'}
                    </button>
                  </form>
                </motion.div>
              )}
            </AnimatePresence>

            <motion.button
              whileHover={{ y: -2 }}
              whileTap={{ scale: 0.96 }}
              type="button"
              onClick={() => setShowFeedback((current) => !current)}
              className="inline-flex items-center gap-2 rounded-full border px-4 py-2.5 text-xs font-black shadow-xl backdrop-blur-md whitespace-nowrap"
              style={{
                background: `${design.surface_color}EE`,
                borderColor: design.border_color,
                color: solidSurfaceText,
              }}
            >
              <MessageCircle className="h-4 w-4 shrink-0" style={{ color: solidSurfaceAccent }} />
              <span>Feedback</span>
            </motion.button>
          </div>
        )}

        {/* ==================================================
            DYNAMIC DRAG-AND-DROP SECTION STACK
        ================================================== */}
        {design.section_order.map((sec) => renderSection(sec))}

        {/* ==================================================
            PERSONALIZE MODAL (SIZE + EXTRAS + SAUCES)
        ================================================== */}
        <AnimatePresence>
          {selectedExtrasItem && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center bg-black/65 backdrop-blur-sm sm:p-4"
            >
              <motion.div
                initial={{ y: 36, opacity: 0, scale: 0.97 }}
                animate={{ y: 0, opacity: 1, scale: 1 }}
                exit={{ y: 32, opacity: 0, scale: 0.97 }}
                transition={{ type: 'spring', stiffness: 360, damping: 30 }}
                className="relative w-full max-w-lg rounded-t-3xl sm:rounded-3xl border overflow-hidden shadow-2xl"
                style={{
                  background: design.surface_color,
                  borderColor: design.border_color,
                  color: solidSurfaceText,
                }}
              >
                <div
                  className="flex items-start justify-between gap-4 border-b p-5 sm:p-6"
                  style={{ borderColor: design.border_color }}
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    {design.show_item_images &&
                      selectedExtrasItem.image_url &&
                      !brokenImages[selectedExtrasItem.id] && (
                        <img
                          src={selectedExtrasItem.image_url}
                          alt={selectedExtrasItem.name}
                          referrerPolicy="no-referrer"
                          className="h-14 w-14 rounded-2xl object-cover border shrink-0"
                          style={{ borderColor: design.border_color }}
                        />
                      )}
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 mb-1">
                        <Sparkles className="h-3.5 w-3.5 shrink-0" style={{ color: solidSurfaceAccent }} />
                        <span
                          className="text-[10px] font-black uppercase tracking-[0.2em]"
                          style={{ color: solidSurfaceAccent }}
                        >
                          Customize Dish
                        </span>
                      </div>
                      <h3
                        className="text-xl sm:text-2xl font-black truncate"
                        style={{ fontFamily: headingFont }}
                      >
                        {selectedExtrasItem.name}
                      </h3>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setSelectedExtrasItem(null);
                      setSelectedExtras({});
                    }}
                    className="h-9 w-9 shrink-0 rounded-xl border flex items-center justify-center"
                    style={{
                      borderColor: design.border_color,
                      background: design.bg_color,
                      color: pageText,
                    }}
                    aria-label="Close customization modal"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="max-h-[58svh] overflow-y-auto p-5 sm:p-6 space-y-6">
                  {modalSizesList.length > 0 && (
                    <div>
                      <p className="text-xs font-black uppercase tracking-[0.16em] mb-3" style={{ color: solidSurfaceMuted }}>
                        Choose Size
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {modalSizesList.map((size) => {
                          const isSelected = modalSizeId === size.id;
                          const sizePrice = getDiscountedPrice(selectedExtrasItem, {
                            id: size.id,
                            name: size.name,
                            price: Number(size.price) || 0,
                          });

                          return (
                            <button
                              key={size.id}
                              type="button"
                              onClick={() => setModalSizeId(size.id)}
                              className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border px-4 py-3 text-left transition min-w-0"
                              style={{
                                borderColor: isSelected
                                  ? design.accent_color
                                  : design.border_color,
                                background: isSelected
                                  ? accentSoftBg
                                  : design.bg_color,
                                color: isSelected ? solidSurfaceText : pageText,
                              }}
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <span
                                  className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full border"
                                  style={{
                                    borderColor: isSelected
                                      ? design.accent_color
                                      : design.border_color,
                                    background: isSelected ? design.accent_color : 'transparent',
                                    color: buttonText,
                                  }}
                                >
                                  {isSelected && <Check className="h-2.5 w-2.5" />}
                                </span>
                                <span className="text-sm font-black truncate">{size.name}</span>
                              </div>
                              <span
                                className="text-sm font-black tabular-nums break-words [overflow-wrap:anywhere] ml-auto"
                                style={{ color: isSelected ? solidSurfaceAccent : pageAccent }}
                              >
                                {restaurant.currency}
                                {formatPrice(sizePrice)}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {modalExtraAddons.length > 0 && (
                    <div>
                      <p className="text-xs font-black uppercase tracking-[0.16em] mb-3" style={{ color: solidSurfaceMuted }}>
                        Extras
                      </p>
                      <div className="space-y-2.5">
                        {modalExtraAddons.map((extra) => {
                          const qty = selectedExtras[extra.id] || 0;
                          return (
                            <div
                              key={extra.id}
                              className="flex items-center justify-between gap-3 rounded-2xl border px-4 py-3 transition min-w-0"
                              style={{
                                borderColor:
                                  qty > 0 ? design.accent_color : design.border_color,
                                background:
                                  qty > 0 ? accentSoftBg : design.bg_color,
                                color: qty > 0 ? solidSurfaceText : pageText,
                              }}
                            >
                              <div className="min-w-0">
                                <p className="text-sm font-bold truncate">{extra.name}</p>
                                <p className="text-xs font-semibold opacity-75 tabular-nums break-words [overflow-wrap:anywhere]">
                                  +{restaurant.currency}
                                  {formatPrice(Number(extra.price || 0))}
                                </p>
                              </div>

                              <div
                                className="flex items-center gap-1 rounded-xl border p-0.5 shrink-0"
                                style={{
                                  borderColor: design.border_color,
                                  background: design.surface_color,
                                  color: solidSurfaceText,
                                }}
                              >
                                <button
                                  type="button"
                                  disabled={qty === 0}
                                  onClick={() => decreaseSelectedExtra(extra.id)}
                                  className="h-8 w-8 rounded-lg flex items-center justify-center disabled:opacity-30"
                                  style={{ color: solidSurfaceAccent }}
                                >
                                  <Minus className="h-3.5 w-3.5" />
                                </button>
                                <span className="w-6 text-center text-xs font-black tabular-nums">
                                  {qty}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => increaseSelectedExtra(extra.id)}
                                  className="h-8 w-8 rounded-lg flex items-center justify-center"
                                  style={{ color: solidSurfaceAccent }}
                                >
                                  <Plus className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {modalSauceAddons.length > 0 && (
                    <div>
                      <p className="text-xs font-black uppercase tracking-[0.16em] mb-3" style={{ color: solidSurfaceMuted }}>
                        Sauces
                      </p>
                      <div className="space-y-2.5">
                        {modalSauceAddons.map((sauce) => {
                          const qty = selectedExtras[sauce.id] || 0;
                          return (
                            <div
                              key={sauce.id}
                              className="flex items-center justify-between gap-3 rounded-2xl border px-4 py-3 transition min-w-0"
                              style={{
                                borderColor:
                                  qty > 0 ? design.accent_color : design.border_color,
                                background:
                                  qty > 0 ? accentSoftBg : design.bg_color,
                                color: qty > 0 ? solidSurfaceText : pageText,
                              }}
                            >
                              <div className="min-w-0">
                                <p className="text-sm font-bold truncate">{sauce.name}</p>
                                <p className="text-xs font-semibold opacity-75 tabular-nums break-words [overflow-wrap:anywhere]">
                                  {Number(sauce.price || 0) > 0
                                    ? `+${restaurant.currency}${formatPrice(Number(sauce.price))}`
                                    : 'Included'}
                                </p>
                              </div>

                              <div
                                className="flex items-center gap-1 rounded-xl border p-0.5 shrink-0"
                                style={{
                                  borderColor: design.border_color,
                                  background: design.surface_color,
                                  color: solidSurfaceText,
                                }}
                              >
                                <button
                                  type="button"
                                  disabled={qty === 0}
                                  onClick={() => decreaseSelectedExtra(sauce.id)}
                                  className="h-8 w-8 rounded-lg flex items-center justify-center disabled:opacity-30"
                                  style={{ color: solidSurfaceAccent }}
                                >
                                  <Minus className="h-3.5 w-3.5" />
                                </button>
                                <span className="w-6 text-center text-xs font-black tabular-nums">
                                  {qty}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => increaseSelectedExtra(sauce.id)}
                                  className="h-8 w-8 rounded-lg flex items-center justify-center"
                                  style={{ color: solidSurfaceAccent }}
                                >
                                  <Plus className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>

                <div
                  className="border-t p-5 sm:p-6"
                  style={{
                    borderColor: design.border_color,
                    background: design.bg_color,
                    color: pageText,
                  }}
                >
                  {(() => {
                    const chosenSize = getActiveSizeForItem(selectedExtrasItem, modalSizeId);
                    const baseItemPrice = getDiscountedPrice(selectedExtrasItem, chosenSize);
                    const extrasSum = modalAddonsList.reduce(
                      (sum, extra) =>
                        sum + Number(extra.price || 0) * Number(selectedExtras[extra.id] || 0),
                      0
                    );
                    const unitTotal = baseItemPrice + extrasSum;

                    return (
                      <div className="flex flex-wrap items-baseline justify-between gap-2 mb-4">
                        <span className="text-xs font-bold uppercase tracking-[0.16em]" style={{ color: pageMuted }}>
                          Item Total
                        </span>
                        <span
                          className="text-lg sm:text-xl font-black tabular-nums break-words [overflow-wrap:anywhere] ml-auto"
                          style={{ color: pageAccent }}
                        >
                          {restaurant.currency}
                          {formatPrice(unitTotal)}
                        </span>
                      </div>
                    );
                  })()}

                  <div className="flex gap-2.5">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedExtrasItem(null);
                        setSelectedExtras({});
                      }}
                      className="flex-1 min-h-[44px] rounded-xl border px-4 py-2.5 text-xs font-black uppercase tracking-wider whitespace-nowrap"
                      style={{
                        borderColor: design.border_color,
                        background: design.surface_color,
                        color: solidSurfaceText,
                      }}
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={confirmSelectedExtras}
                      className="flex-1 min-h-[44px] rounded-xl px-4 py-2.5 text-xs font-black uppercase tracking-wider whitespace-nowrap shadow-md"
                      style={{
                        background: accentGradient,
                        color: buttonText,
                      }}
                    >
                      Add to Order
                    </button>
                  </div>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* ==================================================
            COLLAPSED FLOATING CART BAR
        ================================================== */}
        <AnimatePresence>
          {activeCart.length > 0 && !showOrderPopup && (
            <motion.div
              initial={{ y: 80, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 80, opacity: 0 }}
              transition={{ type: 'spring', stiffness: 340, damping: 28 }}
              className="fixed bottom-4 inset-x-4 z-50 flex justify-center pointer-events-none"
            >
              <motion.button
                key={`float-cart-${totalItems}`}
                whileHover={{ y: -2 }}
                whileTap={{ scale: 0.985 }}
                type="button"
                onClick={() => setShowOrderPopup(true)}
                className="pointer-events-auto flex w-full max-w-md items-center justify-between gap-4 rounded-2xl px-4 py-3.5 shadow-2xl"
                style={{
                  background: accentGradient,
                  color: buttonText,
                  boxShadow: `0 18px 42px -10px ${design.accent_color}90`,
                }}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <motion.span
                    key={`badge-${totalItems}`}
                    initial={{ scale: 0.7 }}
                    animate={{ scale: 1 }}
                    transition={{ type: 'spring', stiffness: 500, damping: 20 }}
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-black/15 text-xs font-black tabular-nums"
                  >
                    {totalItems}
                  </motion.span>
                  <span className="text-sm font-black whitespace-nowrap">View Your Order</span>
                </div>

                <div className="flex items-center gap-1.5 min-w-0 max-w-[55%] justify-end">
                  <span className="text-xs sm:text-base font-black tabular-nums break-words [overflow-wrap:anywhere] text-right">
                    {restaurant.currency}
                    {formatPrice(grandTotal)}
                  </span>
                  <ChevronRight className="h-4 w-4 shrink-0" />
                </div>
              </motion.button>
            </motion.div>
          )}
        </AnimatePresence>

        {/* ==================================================
            SPACIOUS SLIDE-OVER CART & ORDER DRAWER
        ================================================== */}
        <AnimatePresence>
          {activeCart.length > 0 && showOrderPopup && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-[70] flex items-end sm:items-stretch sm:justify-end bg-black/60 backdrop-blur-sm"
              onClick={() => setShowOrderPopup(false)}
            >
              <motion.div
                initial={{ y: 40, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                exit={{ y: 40, opacity: 0 }}
                transition={{ type: 'spring', stiffness: 340, damping: 32 }}
                onClick={(e) => e.stopPropagation()}
                className="flex w-full sm:max-w-[440px] max-h-[92svh] sm:max-h-screen sm:h-full flex-col rounded-t-3xl sm:rounded-none sm:rounded-l-3xl border shadow-2xl overflow-hidden"
                style={{
                  background: design.surface_color,
                  borderColor: design.border_color,
                  color: solidSurfaceText,
                }}
              >
                <div
                  className="flex items-center justify-between gap-3 border-b px-5 py-4 shrink-0"
                  style={{ borderColor: design.border_color }}
                >
                  <div className="flex items-center gap-2.5">
                    <span
                      className="flex h-9 w-9 items-center justify-center rounded-xl"
                      style={{
                        background: accentSoftBg,
                        color: solidSurfaceAccent,
                      }}
                    >
                      <ShoppingBag className="h-4 w-4" />
                    </span>
                    <div>
                      <h2 className="text-base font-black leading-tight">Your Order</h2>
                      <p className="text-xs tabular-nums" style={{ color: solidSurfaceMuted }}>
                        {totalItems} {totalItems === 1 ? 'item' : 'items'}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setShowOrderPopup(false)}
                    aria-label="Close order drawer"
                    className="flex h-9 w-9 items-center justify-center rounded-xl border transition"
                    style={{
                      borderColor: design.border_color,
                      background: design.bg_color,
                      color: pageText,
                    }}
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="flex-1 overflow-y-auto p-5 space-y-5">
                  <div className="space-y-3">
                    {activeCart.map((item) => {
                      const sig = getCartLineSignature(item.selectedSize, item.selectedExtras);
                      return (
                        <div
                          key={`${item.id}-${sig}`}
                          className="rounded-2xl border p-3.5 min-w-0"
                          style={{
                            borderColor: design.border_color,
                            background: design.bg_color,
                            color: pageText,
                          }}
                        >
                          <div className="flex items-start justify-between gap-3 min-w-0">
                            <div className="min-w-0 flex-1">
                              <p className="text-sm font-black leading-snug break-words">
                                {item.name}
                                {item.selectedSize && (
                                  <span
                                    className="ml-1.5 inline-block rounded-md px-1.5 py-0.5 text-[11px] font-bold"
                                    style={{
                                      background: accentSoftBg,
                                      color: pageAccent,
                                    }}
                                  >
                                    {item.selectedSize.name}
                                  </span>
                                )}
                              </p>

                              {item.selectedExtras.length > 0 && (
                                <div className="mt-2 space-y-1.5">
                                  {item.selectedExtras.map((extra) => (
                                    <div
                                      key={extra.id}
                                      className="flex items-center justify-between gap-2 text-xs"
                                    >
                                      <span className="truncate" style={{ color: pageMuted }}>+ {extra.name}</span>
                                      <div className="flex items-center gap-1 shrink-0">
                                        <button
                                          type="button"
                                          onClick={() =>
                                            changeExtraQuantity(
                                              item.id,
                                              item.selectedSize,
                                              item.selectedExtras,
                                              extra.id,
                                              -1
                                            )
                                          }
                                          className="h-6 w-6 rounded-lg border flex items-center justify-center"
                                          style={{
                                            borderColor: design.border_color,
                                            color: pageAccent,
                                          }}
                                        >
                                          <Minus className="h-3 w-3" />
                                        </button>
                                        <span className="w-4 text-center text-[11px] font-bold tabular-nums">
                                          {extra.quantity}
                                        </span>
                                        <button
                                          type="button"
                                          onClick={() =>
                                            changeExtraQuantity(
                                              item.id,
                                              item.selectedSize,
                                              item.selectedExtras,
                                              extra.id,
                                              1
                                            )
                                          }
                                          className="h-6 w-6 rounded-lg border flex items-center justify-center"
                                          style={{
                                            borderColor: design.border_color,
                                            color: pageAccent,
                                          }}
                                        >
                                          <Plus className="h-3 w-3" />
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() =>
                                            removeExtraFromCart(
                                              item.id,
                                              item.selectedSize,
                                              item.selectedExtras,
                                              extra.id
                                            )
                                          }
                                          className="ml-0.5 h-6 w-6 rounded-lg border flex items-center justify-center opacity-60 hover:opacity-100"
                                          style={{ borderColor: design.border_color }}
                                        >
                                          <X className="h-3 w-3" />
                                        </button>
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>

                            <div className="min-w-0 max-w-[46%] text-right">
                              <p
                                className="text-xs sm:text-sm font-black tabular-nums break-words [overflow-wrap:anywhere]"
                                style={{ color: pageAccent }}
                              >
                                {restaurant.currency}
                                {formatPrice(getCartLinePrice(item) * item.quantity)}
                              </p>

                              <div
                                className="mt-2 inline-flex items-center rounded-xl border p-0.5"
                                style={{
                                  borderColor: design.border_color,
                                  background: design.surface_color,
                                  color: solidSurfaceText,
                                }}
                              >
                                <button
                                  type="button"
                                  onClick={() =>
                                    decreaseQuantity(
                                      item.id,
                                      item.selectedExtras,
                                      item.selectedSize
                                    )
                                  }
                                  className="h-7 w-7 rounded-lg flex items-center justify-center"
                                  style={{ color: solidSurfaceAccent }}
                                >
                                  <Minus className="h-3 w-3" />
                                </button>
                                <span className="w-6 text-center text-xs font-black tabular-nums">
                                  {item.quantity}
                                </span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    addToCart(item, item.selectedExtras, item.selectedSize)
                                  }
                                  className="h-7 w-7 rounded-lg flex items-center justify-center"
                                  style={{ color: solidSurfaceAccent }}
                                >
                                  <Plus className="h-3 w-3" />
                                </button>
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div>
                    <p className="text-xs font-black uppercase tracking-[0.16em] mb-2.5" style={{ color: solidSurfaceMuted }}>
                      Order Type
                    </p>
                    <div
                      className={`grid gap-2.5 ${
                        availableOrderingOptions.length > 1 ? 'grid-cols-2' : 'grid-cols-1'
                      }`}
                    >
                      {availableOrderingOptions.includes('dine_in') && (
                        <button
                          type="button"
                          onClick={() => setOrderType('Restaurant')}
                          className="flex min-h-[42px] items-center justify-center gap-2 rounded-xl border px-3 text-xs font-black whitespace-nowrap transition"
                          style={{
                            borderColor:
                              orderType === 'Restaurant'
                                ? design.accent_color
                                : design.border_color,
                            background:
                              orderType === 'Restaurant' ? accentSoftBg : design.bg_color,
                            color:
                              orderType === 'Restaurant'
                                ? solidSurfaceAccent
                                : pageText,
                          }}
                        >
                          <UtensilsCrossed className="h-3.5 w-3.5 shrink-0" />
                          <span>Inside Restaurant</span>
                        </button>
                      )}

                      {availableOrderingOptions.includes('delivery') && (
                        <button
                          type="button"
                          onClick={selectDeliveryOrderType}
                          className="flex min-h-[42px] items-center justify-center gap-2 rounded-xl border px-3 text-xs font-black whitespace-nowrap transition"
                          style={{
                            borderColor:
                              orderType === 'Delivery'
                                ? design.accent_color
                                : design.border_color,
                            background:
                              orderType === 'Delivery' ? accentSoftBg : design.bg_color,
                            color:
                              orderType === 'Delivery'
                                ? solidSurfaceAccent
                                : pageText,
                          }}
                        >
                          <Truck className="h-3.5 w-3.5 shrink-0" />
                          <span>Delivery</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {orderType === 'Delivery' && branches.length > 0 && (
                    <div
                      className="rounded-2xl border p-3.5"
                      style={{
                        borderColor: design.border_color,
                        background: design.bg_color,
                        color: pageText,
                      }}
                    >
                      <label
                        htmlFor="delivery-branch"
                        className="mb-1.5 block text-xs font-bold"
                        style={{ color: pageMuted }}
                      >
                        Delivery branch
                      </label>
                      <select
                        id="delivery-branch"
                        value={selectedBranchId}
                        onChange={(event) => {
                          setBranchManuallySelected(true);
                          setBranchRoutingMessage('');
                          setSelectedBranchId(event.target.value);
                        }}
                        className="h-10 w-full rounded-xl border px-3 text-sm font-semibold outline-none"
                        style={{
                          background: design.surface_color,
                          color: solidSurfaceText,
                          borderColor: design.border_color,
                        }}
                      >
                        {branches.map((branch) => (
                          <option key={branch.id} value={branch.id}>
                            {branch.name}
                            {branch.code ? ` · ${branch.code}` : ''}
                            {branch.is_main ? ' · Main' : ''}
                          </option>
                        ))}
                      </select>
                      <p className="mt-1.5 text-[11px]" style={{ color: pageMuted }}>
                        {findingNearestBranch
                          ? 'Finding nearest branch…'
                          : branchRoutingMessage || 'Select your preferred delivery branch.'}
                      </p>
                    </div>
                  )}

                  {orderType === 'Restaurant' ? (
                    <div>
                      <label className="block mb-1.5 text-xs font-bold" style={{ color: solidSurfaceMuted }}>
                        Table Number
                      </label>
                      <input
                        value={tableNumber}
                        onChange={(e) => setTableNumber(e.target.value)}
                        placeholder="e.g. Table 4"
                        inputMode="numeric"
                        className="w-full h-11 px-3.5 rounded-xl border outline-none text-sm"
                        style={{
                          background: design.bg_color,
                          color: pageText,
                          borderColor: design.border_color,
                        }}
                      />
                    </div>
                  ) : (
                    <div className="space-y-3">
                      <div>
                        <label className="block mb-1.5 text-xs font-bold" style={{ color: solidSurfaceMuted }}>
                          Full Name
                        </label>
                        <input
                          value={customerName}
                          onChange={(e) => setCustomerName(e.target.value)}
                          placeholder="Enter your full name"
                          autoComplete="name"
                          className="w-full h-11 px-3.5 rounded-xl border outline-none text-sm"
                          style={{
                            background: design.bg_color,
                            color: pageText,
                            borderColor: design.border_color,
                          }}
                        />
                      </div>

                      <div>
                        <label className="block mb-1.5 text-xs font-bold" style={{ color: solidSurfaceMuted }}>
                          Phone Number
                        </label>
                        <input
                          value={customerPhone}
                          onChange={(e) => setCustomerPhone(e.target.value)}
                          placeholder="Enter your phone number"
                          type="tel"
                          autoComplete="tel"
                          className="w-full h-11 px-3.5 rounded-xl border outline-none text-sm"
                          style={{
                            background: design.bg_color,
                            color: pageText,
                            borderColor: design.border_color,
                          }}
                        />
                      </div>

                      <div>
                        <label className="block mb-1.5 text-xs font-bold" style={{ color: solidSurfaceMuted }}>
                          Delivery Address
                        </label>
                        <textarea
                          value={customerAddress}
                          onChange={(e) => setCustomerAddress(e.target.value)}
                          placeholder="Street, building, floor, and notes..."
                          rows={2}
                          className="w-full px-3.5 py-2.5 rounded-xl border outline-none text-sm resize-none"
                          style={{
                            background: design.bg_color,
                            color: pageText,
                            borderColor: design.border_color,
                          }}
                        />
                      </div>
                    </div>
                  )}
                </div>

                {/* Drawer Footer — Single-line, spacious, unclipped buttons */}
                <div
                  className="shrink-0 border-t px-5 py-4 space-y-3"
                  style={{
                    borderColor: design.border_color,
                    background: design.bg_color,
                    color: pageText,
                  }}
                >
                  <div className="space-y-1 text-xs">
                    {activeDeliveryFee > 0 && (
                      <>
                        <div className="flex flex-wrap items-center justify-between gap-2" style={{ color: pageMuted }}>
                          <span>Subtotal</span>
                          <span className="font-bold tabular-nums break-words [overflow-wrap:anywhere] text-right">
                            {restaurant.currency}
                            {formatPrice(totalPrice)}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-2" style={{ color: pageMuted }}>
                          <span>Delivery Fee</span>
                          <span className="font-bold tabular-nums break-words [overflow-wrap:anywhere] text-right">
                            {restaurant.currency}
                            {formatPrice(activeDeliveryFee)}
                          </span>
                        </div>
                      </>
                    )}
                    <div className="flex flex-wrap items-baseline justify-between gap-2 pt-1">
                      <span className="text-sm font-black">Total</span>
                      <span
                        className="text-lg sm:text-xl font-black tabular-nums break-words [overflow-wrap:anywhere] text-right ml-auto"
                        style={{ color: pageAccent }}
                      >
                        {restaurant.currency}
                        {formatPrice(grandTotal)}
                      </span>
                    </div>
                  </div>

                  <div className="space-y-2.5">
                    {restaurant.whatsapp_number && (
                      <button
                        type="button"
                        disabled={submittingOrder}
                        onClick={handleWhatsAppOrder}
                        className="w-full min-h-[46px] rounded-xl px-4 py-3 flex items-center justify-center gap-2 text-sm font-black whitespace-nowrap shadow-lg transition hover:opacity-95 active:scale-[0.99] disabled:opacity-50"
                        style={{
                          background: accentGradient,
                          color: buttonText,
                        }}
                      >
                        <MessageCircle className="h-4 w-4 shrink-0" />
                        <span>
                          {submittingOrder ? 'Placing Order…' : 'Order via WhatsApp'}
                        </span>
                      </button>
                    )}

                    <div className="flex items-center gap-2.5">
                      <button
                        type="button"
                        disabled={submittingOrder}
                        onClick={handleSendToOrders}
                        className="flex-1 min-h-[44px] rounded-xl border px-4 py-2.5 flex items-center justify-center gap-2 text-xs sm:text-sm font-black whitespace-nowrap transition hover:opacity-90 disabled:opacity-50"
                        style={{
                          background: accentSoftBg,
                          borderColor: `${design.accent_color}65`,
                          color: pageAccent,
                        }}
                      >
                        <ShoppingBag className="h-4 w-4 shrink-0" />
                        <span>Send to Orders</span>
                      </button>

                      {(restaurant.phone_number || restaurant.mobile_number) && (
                        <a
                          href={`tel:${
                            restaurant.phone_number || restaurant.mobile_number || ''
                          }`}
                          aria-label="Call restaurant"
                          className="shrink-0 min-h-[44px] rounded-xl border px-3.5 py-2.5 inline-flex items-center justify-center gap-1.5 text-xs font-bold whitespace-nowrap transition hover:opacity-80"
                          style={{
                            borderColor: design.border_color,
                            background: design.surface_color,
                            color: solidSurfaceText,
                          }}
                        >
                          <Phone className="h-4 w-4 shrink-0" style={{ color: solidSurfaceAccent }} />
                          <span>Call</span>
                        </a>
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={clearCart}
                    className="w-full py-1.5 text-center text-xs font-bold opacity-65 hover:opacity-100 transition"
                    style={{ color: pageText }}
                  >
                    Clear Order
                  </button>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </MotionConfig>
  );
}