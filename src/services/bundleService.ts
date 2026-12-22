import api from '@/lib/axios';
import type { CartItem } from '@/context/cart-context';
import { fetchDedupedPublic, invalidatePublicCache, peekPublicCache, setPublicCache } from '@/lib/publicCache';

export function resolveBundleMediaUrl(url?: string | null): string {
  if (!url) return '/images/placeholder.jpg';
  if (url.startsWith('http://') || url.startsWith('https://')) return url;
  if (url.startsWith('/uploads/')) return `/api${url}`;
  if (url.startsWith('/')) return url;
  return `/api/${url}`;
}

export function toBundleCartItem(bundle: Bundle, maxStock?: number): Omit<CartItem, 'quantity'> {
  const resolvedImage = resolveBundleMediaUrl(bundle.image || bundle.items[0]?.product_image);
  const effectiveMax = maxStock ?? (bundle.has_missing_inventory ? 0 : bundle.available_stock);
  return {
    id: `bundle-${bundle.id}`,
    name: bundle.name,
    price: bundle.effective_price,
    originalPrice: bundle.combined_price > bundle.effective_price ? bundle.combined_price : undefined,
    discountPercent: bundle.savings_percent > 0 ? bundle.savings_percent : undefined,
    weight: `${bundle.items.length} items`,
    size: 'Combo Pack',
    image: resolvedImage,
    category: bundle.category || 'combos',
    itemType: 'bundle',
    bundleId: bundle.id,
    allowCoupons: bundle.allow_coupons,
    maxStock: effectiveMax > 0 ? effectiveMax : undefined,
    bundleComponents: bundle.items.map((it) => ({
      productId: it.product_id,
      productName: it.product_name || 'Product',
      variantLabel: it.variant_label,
      qtyPerBundle: it.quantity_required,
    })),
  };
}

export interface BundleComponentItem {
  id?: number;
  bundle_id?: number;
  product_id: number;
  product_name?: string;
  product_slug?: string;
  product_image?: string | null;
  product_status?: 'active' | 'inactive';
  variant_label: string | null;
  quantity_required: number;
  display_order?: number;
  unit_price?: number;
  base_price?: number;
  line_total?: number;
  has_inventory?: boolean;
  inventory_id?: number | null;
  physical_stock?: number;
  reserved_stock?: number;
  available_stock?: number;
  possible_bundles?: number;
}

export interface Bundle {
  id: number;
  name: string;
  slug: string;
  description: string | null;
  category: string;
  brand_id?: number | null;
  brand_name?: string | null;
  brand_slug?: string | null;
  bundle_price: number;
  offer_price: number | null;
  effective_price: number;
  combined_price: number;
  compare_price: number;
  savings: number;
  savings_percent: number;
  allow_coupons: boolean;
  image: string | null;
  gallery_images: string[];
  bestseller: boolean;
  status: 'active' | 'inactive';
  meta_title: string | null;
  meta_description: string | null;
  sort_order: number;
  available_stock: number;
  has_missing_inventory?: boolean;
  has_inactive_product?: boolean;
  items: BundleComponentItem[];
  created_at?: string;
  updated_at?: string;
}

export interface BundleSavePayload {
  name: string;
  slug?: string;
  description?: string;
  category?: string;
  brand_id?: number | null;
  bundle_price: number;
  offer_price?: number | null;
  allow_coupons?: boolean;
  image?: string | null;
  gallery_images?: string[];
  bestseller?: boolean;
  status?: 'active' | 'inactive';
  meta_title?: string;
  meta_description?: string;
  sort_order?: number;
  items: Array<{
    product_id: number;
    variant_label: string | null;
    quantity_required: number;
    display_order?: number;
  }>;
}

export const bundleService = {
  /** Synchronous cache read for instant combo list render */
  peekPublicBundles(filters?: { category?: string; brand?: string; brand_id?: number; bestseller?: boolean }): Bundle[] | null {
    const key = `bundles:list:${filters?.category || ''}:${filters?.brand || ''}:${filters?.brand_id || ''}:${filters?.bestseller ? 1 : 0}`;
    return peekPublicCache<Bundle[]>(key);
  },

  /** Synchronous cache read for instant combo detail render */
  peekPublicBySlug(slug: string): Bundle | null {
    const direct = peekPublicCache<Bundle>(`bundle:slug:${slug}`);
    if (direct) return direct;
    const all = peekPublicCache<Bundle[]>('bundles:list::::0');
    return all?.find((b) => b.slug === slug) ?? null;
  },

  /** Public: list active bundles (deduplicated & cached) */
  async getPublicBundles(filters?: { category?: string; brand?: string; brand_id?: number; bestseller?: boolean }): Promise<Bundle[]> {
    const params: Record<string, string | number> = {};
    if (filters?.category) params.category = filters.category;
    if (filters?.brand) params.brand = filters.brand;
    if (filters?.brand_id) params.brand_id = filters.brand_id;
    if (filters?.bestseller) params.bestseller = 1;
    const key = `bundles:list:${filters?.category || ''}:${filters?.brand || ''}:${filters?.brand_id || ''}:${filters?.bestseller ? 1 : 0}`;
    return fetchDedupedPublic<Bundle[]>(key, async () => {
      const res = await api.get('/bundles', { params });
      return res.data.bundles ?? [];
    });
  },

  /** Public: get bundle detail by slug (deduplicated, always revalidates stock) */
  async getPublicBySlug(slug: string): Promise<Bundle> {
    return fetchDedupedPublic<Bundle>(`bundle:slug:${slug}`, async () => {
      const res = await api.get(`/bundles/${slug}`);
      const bundle = res.data.bundle as Bundle;
      setPublicCache(`bundle:slug:${slug}`, bundle);
      return bundle;
    }, 0);
  },

  /** Admin: list all bundles */
  async getAdminAll(): Promise<Bundle[]> {
    const res = await api.get('/admin/bundles');
    return res.data.bundles ?? [];
  },

  /** Admin: get bundle by ID */
  async getAdminById(id: number): Promise<Bundle> {
    const res = await api.get(`/admin/bundles/${id}`);
    return res.data.bundle;
  },

  /** Admin: create bundle */
  async create(payload: BundleSavePayload): Promise<Bundle> {
    const res = await api.post('/admin/bundles', payload);
    invalidatePublicCache('bundle');
    return res.data.bundle;
  },

  /** Admin: update bundle */
  async update(id: number, payload: Partial<BundleSavePayload>): Promise<Bundle> {
    const res = await api.put(`/admin/bundles/${id}`, payload);
    invalidatePublicCache('bundle');
    return res.data.bundle;
  },

  /** Admin: toggle status */
  async toggleStatus(id: number): Promise<Bundle> {
    const res = await api.put(`/admin/bundles/${id}/toggle`, {});
    invalidatePublicCache('bundle');
    return res.data.bundle;
  },

  /** Admin: delete bundle */
  async delete(id: number): Promise<void> {
    await api.delete(`/admin/bundles/${id}`);
    invalidatePublicCache('bundle');
  },

  /** Admin: explicit variant replacement */
  async replaceVariant(
    bundleId: number,
    payload: { product_id: number; old_variant_label: string | null; new_variant_label: string | null }
  ): Promise<Bundle> {
    const res = await api.post(`/admin/bundles/${bundleId}/replace-variant`, payload);
    invalidatePublicCache('bundle');
    return res.data.bundle;
  },

  /** Admin: upload bundle image */
  async uploadImage(file: File): Promise<{ url?: string; path?: string }> {
    const formData = new FormData();
    formData.append('image', file);
    const res = await api.post('/admin/bundles/upload-image', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return res.data;
  },
};
