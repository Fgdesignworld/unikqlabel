import api from '@/lib/axios';
import type { ApiProduct } from '@/services/productService';
import type { Bundle } from '@/services/bundleService';
import { fetchDedupedPublic, invalidatePublicCache, peekPublicCache } from '@/lib/publicCache';

export interface Brand {
  id: number;
  name: string;
  slug: string;
  tagline: string | null;
  headline: string | null;
  description: string | null;
  logo_url: string | null;
  banner_image: string | null;
  theme_color: string | null;
  status: 'active' | 'inactive';
  sort_order: number;
  product_count: number;
  bundle_count: number;
  created_at?: string;
  updated_at?: string;
}

export interface BrandPayload {
  name: string;
  slug?: string;
  tagline?: string | null;
  headline?: string | null;
  description?: string | null;
  logo_url?: string | null;
  banner_image?: string | null;
  theme_color?: string | null;
  status?: 'active' | 'inactive';
  sort_order?: number;
}

export interface BrandDetailResponse {
  brand: Brand;
  products: ApiProduct[];
  bundles: Bundle[];
}

export function resolveBrandMediaUrl(path?: string | null): string {
  if (!path) return '/images/placeholder.jpg';
  if (path.startsWith('http://') || path.startsWith('https://')) return path;
  if (path.startsWith('/api/') || path.startsWith('/images/')) return path;
  if (path.startsWith('/uploads/')) return `/api${path}`;
  return path.startsWith('/') ? path : `/api/${path}`;
}

export const brandService = {
  /** Synchronous cache read for instant UI hydration */
  peekActive(): Brand[] | null {
    return peekPublicCache<Brand[]>('brands:active');
  },

  /** Public: all active brands (deduplicated & cached) */
  async getActive(): Promise<Brand[]> {
    return fetchDedupedPublic<Brand[]>('brands:active', async () => {
      const res = await api.get('/brands');
      return res.data.data?.brands ?? [];
    });
  },

  /** Public: single brand + active products & combos */
  async getPublicBySlug(slug: string): Promise<BrandDetailResponse> {
    const res = await api.get(`/brands/${slug}`);
    return res.data.data;
  },

  /** Admin: all brands */
  async getAll(): Promise<Brand[]> {
    const res = await api.get('/admin/brands');
    return res.data.data?.brands ?? [];
  },

  /** Admin: single brand */
  async getById(id: number): Promise<Brand> {
    const res = await api.get(`/admin/brands/${id}`);
    return res.data.data.brand;
  },

  /** Admin: create brand */
  async create(data: BrandPayload): Promise<Brand> {
    const res = await api.post('/admin/brands', data);
    invalidatePublicCache('brand');
    return res.data.data.brand;
  },

  /** Admin: update brand */
  async update(id: number, data: Partial<BrandPayload>): Promise<Brand> {
    const res = await api.put(`/admin/brands/${id}`, data);
    invalidatePublicCache('brand');
    return res.data.data.brand;
  },

  /** Admin: toggle status */
  async toggle(id: number): Promise<{ status: 'active' | 'inactive'; brand: Brand }> {
    const res = await api.put(`/admin/brands/${id}/toggle`, {});
    invalidatePublicCache('brand');
    return res.data.data;
  },

  /** Admin: delete brand */
  async delete(id: number): Promise<void> {
    await api.delete(`/admin/brands/${id}`);
    invalidatePublicCache('brand');
  },

  /** Admin: upload brand image (logo or banner) */
  async uploadImage(file: File): Promise<string> {
    const form = new FormData();
    form.append('image', file);
    const res = await api.post('/admin/brands/upload-image', form, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return res.data.data.url;
  },
};
