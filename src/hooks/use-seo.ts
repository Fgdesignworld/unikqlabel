/**
 * useSeo — Injects dynamic meta tags into <head> for any page.
 * Usage: call useSeo({ pageType:'home' }) or useSeo({ pageType:'page', pageSlug:'about' })
 */
import { useEffect } from 'react';
import { seoService, type SeoRecord } from '@/services/seoService';

interface UseSeoOptions {
    pageType: 'home' | 'product' | 'category' | 'page';
    pageId?: number;
    pageSlug?: string;
    enabled?: boolean;
    fallbackTitle?: string;
    fallbackDescription?: string;
    fallbackImage?: string;
    ogType?: 'website' | 'article' | 'product';
}

function setMeta(name: string, content: string, property = false) {
    const attr = property ? 'property' : 'name';
    let el = document.querySelector(`meta[${attr}="${name}"]`) as HTMLMetaElement | null;
    if (!content) {
        if (el) el.remove();
        return;
    }
    if (!el) {
        el = document.createElement('meta');
        el.setAttribute(attr, name);
        document.head.appendChild(el);
    }
    el.content = content;
}

function setCanonical(href: string) {
    let link = document.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
    if (!link) {
        link = document.createElement('link');
        link.rel = 'canonical';
        document.head.appendChild(link);
    }
    link.href = href;
}

function toAbsoluteUrl(url: string): string {
    if (!url) return '';
    if (url.startsWith('http://') || url.startsWith('https://')) return url;
    if (url.startsWith('/')) return `${window.location.origin}${url}`;
    return url;
}

export function useSeo(options: UseSeoOptions) {
    const {
        pageType,
        pageId,
        pageSlug,
        enabled = true,
        fallbackTitle,
        fallbackDescription,
        fallbackImage,
        ogType,
    } = options;

    useEffect(() => {
        if (!enabled) return;
        let cancelled = false;

        const applyHead = (seo: SeoRecord | null) => {
            const title       = seo?.meta_title || fallbackTitle || document.title;
            const description = seo?.meta_description || fallbackDescription || '';
            const keywords    = seo?.meta_keywords || '';
            const rawImage    = seo?.og_image || fallbackImage || '';
            const absImage    = toAbsoluteUrl(rawImage);
            const canonical   = `${window.location.origin}${window.location.pathname}`;
            const type        = ogType || (pageType === 'product' ? 'product' : 'website');

            document.title = title;
            setCanonical(canonical);
            setMeta('description', description);
            setMeta('keywords', keywords);
            setMeta('og:title', title, true);
            setMeta('og:description', description, true);
            setMeta('og:url', window.location.href, true);
            setMeta('og:type', type, true);
            setMeta('og:image', absImage, true);
            setMeta('twitter:card', absImage ? 'summary_large_image' : 'summary');
            setMeta('twitter:title', title);
            setMeta('twitter:description', description);
            setMeta('twitter:image', absImage);
        };

        seoService.getForPage(pageType, pageId, pageSlug)
            .then((seo: SeoRecord | null) => {
                if (!cancelled) applyHead(seo);
            })
            .catch(() => {
                if (!cancelled) applyHead(null);
            });

        return () => { cancelled = true; };
    }, [pageType, pageId, pageSlug, enabled, fallbackTitle, fallbackDescription, fallbackImage, ogType]);
}
