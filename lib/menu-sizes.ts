import type { SupabaseClient } from '@supabase/supabase-js';

export interface StoredMenuItemSize {
  id: string;
  menu_item_id: string;
  type: 'size';
  name: string;
  price: number;
  is_available: boolean;
  sort_order: number;
}

/**
 * Loads size options from Supabase `menu_item_sizes`.
 * Sizes stored directly in `menu_item_extras` (`type === 'size'`) are already
 * loaded with extras and take precedence when present.
 */
export async function loadFallbackMenuSizes(
  supabase: SupabaseClient,
  restaurantId: string
): Promise<StoredMenuItemSize[]> {
  if (!restaurantId) return [];

  const { data, error } = await supabase
    .from('menu_item_sizes')
    .select('id, menu_item_id, name, price, is_available, sort_order')
    .eq('restaurant_id', restaurantId)
    .order('sort_order', { ascending: true });

  if (error || !Array.isArray(data)) {
    return [];
  }

  return data.map((row, index) => ({
    id: String(row.id),
    menu_item_id: String(row.menu_item_id),
    type: 'size' as const,
    name: String(row.name),
    price: Number(row.price) || 0,
    is_available: row.is_available !== false,
    sort_order: typeof row.sort_order === 'number' ? row.sort_order : index,
  }));
}

/**
 * Persists sizes strictly into Supabase `menu_item_sizes` when `menu_item_extras`
 * excludes `'size'`, with explicit error reporting and zero local storage.
 */
export async function saveFallbackMenuItemSizes(
  supabase: SupabaseClient,
  restaurantId: string,
  menuItemId: string,
  sizes: Array<{
    id?: string;
    name: string;
    price: number;
    is_available: boolean;
    sort_order: number;
  }>
): Promise<{ sizes: StoredMenuItemSize[]; errorMessage: string | null }> {
  if (!restaurantId || !menuItemId) {
    return { sizes: [], errorMessage: 'Missing restaurant or dish ID.' };
  }

  const { error: deleteError } = await supabase
    .from('menu_item_sizes')
    .delete()
    .eq('menu_item_id', menuItemId);

  if (deleteError) {
    return {
      sizes: [],
      errorMessage: deleteError.message || 'Could not update sizes in Supabase.',
    };
  }

  const clean = sizes
    .filter((size) => size.name.trim())
    .map((size, index) => ({
      restaurant_id: restaurantId,
      menu_item_id: menuItemId,
      name: size.name.trim(),
      price: Number(size.price) || 0,
      is_available: size.is_available !== false,
      sort_order: index,
    }));

  if (clean.length === 0) {
    return { sizes: [], errorMessage: null };
  }

  const { data: inserted, error: insertError } = await supabase
    .from('menu_item_sizes')
    .insert(clean)
    .select('id, menu_item_id, name, price, is_available, sort_order');

  if (insertError || !Array.isArray(inserted)) {
    return {
      sizes: [],
      errorMessage: insertError?.message || 'Could not insert sizes in Supabase.',
    };
  }

  return {
    sizes: inserted.map((row, index) => ({
      id: String(row.id),
      menu_item_id: String(row.menu_item_id),
      type: 'size' as const,
      name: String(row.name),
      price: Number(row.price) || 0,
      is_available: row.is_available !== false,
      sort_order: typeof row.sort_order === 'number' ? row.sort_order : index,
    })),
    errorMessage: null,
  };
}
