import { useEffect } from 'react';
import { SEO_DATA, SITE_NAME, SITE_URL, DEFAULT_OG_IMAGE } from '../data/seoConfig';

function updateMetaTag(attribute, attributeValue, content) {
  if (!content) return;
  let element = document.querySelector(`meta[${attribute}="${attributeValue}"]`);
  if (!element) {
    element = document.createElement('meta');
    element.setAttribute(attribute, attributeValue);
    document.head.appendChild(element);
  }
  element.setAttribute('content', content);
}

function updateCanonical(url) {
  if (!url) return;
  const links = document.querySelectorAll('link[rel="canonical"]');
  if (links.length > 1) {
    links.forEach((el, idx) => {
      if (idx > 0) el.remove();
    });
  }
  let link = links[0] || null;
  if (!link) {
    link = document.createElement('link');
    link.setAttribute('rel', 'canonical');
    document.head.appendChild(link);
  }
  link.setAttribute('href', url);
}

function normalizeCanonicalUrl(rawUrl) {
  const fallback = `${SITE_URL}/`;
  if (!rawUrl || typeof rawUrl !== 'string') return fallback;
  const trimmed = rawUrl.trim();
  if (trimmed.startsWith('/')) {
    return trimmed === '/' ? `${SITE_URL}/` : `${SITE_URL}${trimmed.replace(/\/+$/, '')}`;
  }
  try {
    const parsed = new URL(trimmed);
    const cleanPath = parsed.pathname === '/' ? '/' : parsed.pathname.replace(/\/+$/, '');
    return `${SITE_URL}${cleanPath}`;
  } catch {
    return fallback;
  }
}

function updateJsonLd(schema) {
  const scriptId = 'sutra-jsonld-schema';
  let script = document.getElementById(scriptId);
  if (!schema) {
    if (script) script.remove();
    return;
  }
  if (!script) {
    script = document.createElement('script');
    script.id = scriptId;
    script.type = 'application/ld+json';
    document.head.appendChild(script);
  }
  script.textContent = JSON.stringify(schema, null, 2);
}

export default function SEO({
  pageKey,
  title: propTitle,
  description: propDesc,
  canonical: propCanonical,
  image: propImage,
  type: propType,
  robots: propRobots,
  productMeta = null,
  schema: propSchema,
}) {
  const base = pageKey && SEO_DATA[pageKey] ? SEO_DATA[pageKey] : {};

  const finalTitle = propTitle || base.title || `${SITE_NAME} | Velas en Polvo y Rituales de Bienestar`;
  const finalDesc = propDesc || base.description || 'Descubre Sutra México: velas en polvo, velas de arena, aromas y rituales únicos.';
  const finalCanonical = normalizeCanonicalUrl(propCanonical || base.canonical || `${SITE_URL}/`);
  const rawImage = propImage || base.image || DEFAULT_OG_IMAGE;
  const finalImage =
    typeof rawImage === 'string' && rawImage.startsWith('/')
      ? `${SITE_URL}${rawImage}`
      : rawImage || DEFAULT_OG_IMAGE;
  const finalType = propType || base.type || 'website';
  const finalRobots = propRobots || base.robots || 'index, follow';

  // Default Organization & WebSite schema if none provided
  const finalSchema = propSchema || {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: SITE_NAME,
    url: SITE_URL,
    sameAs: [
      'https://www.instagram.com/sutramexico?exln=aTE1NmpxejNoNHNn&utm_source=qr',
      'https://www.tiktok.com/@sutra.mx',
      'https://www.facebook.com/share/1JocX6bo7H/?mibextid=wwXIfr',
    ],
    potentialAction: {
      '@type': 'SearchAction',
      target: `${SITE_URL}/tienda?q={search_term_string}`,
      'query-input': 'required name=search_term_string',
    },
  };

  useEffect(() => {
    // 1. Title
    document.title = finalTitle;

    // 2. Standard Meta
    updateMetaTag('name', 'description', finalDesc);
    updateMetaTag('name', 'robots', finalRobots);
    updateCanonical(finalCanonical);

    // 3. OpenGraph
    updateMetaTag('property', 'og:title', finalTitle);
    updateMetaTag('property', 'og:description', finalDesc);
    updateMetaTag('property', 'og:url', finalCanonical);
    updateMetaTag('property', 'og:type', finalType);
    updateMetaTag('property', 'og:site_name', SITE_NAME);
    updateMetaTag('property', 'og:locale', 'es_MX');
    updateMetaTag('property', 'og:image', finalImage);

    // 4. Twitter Cards
    updateMetaTag('name', 'twitter:card', 'summary_large_image');
    updateMetaTag('name', 'twitter:title', finalTitle);
    updateMetaTag('name', 'twitter:description', finalDesc);
    updateMetaTag('name', 'twitter:image', finalImage);

    // 5. Meta Product Microdata (for Meta Catalog / Pixel matching)
    if (productMeta) {
      updateMetaTag('property', 'product:retailer_item_id', productMeta.retailerItemId);
      updateMetaTag('property', 'product:brand', productMeta.brand);
      updateMetaTag('property', 'product:availability', productMeta.availability);
      updateMetaTag('property', 'product:condition', productMeta.condition);
      updateMetaTag('property', 'product:price:amount', productMeta.priceAmount);
      updateMetaTag('property', 'product:price:currency', productMeta.priceCurrency);
    } else {
      document.querySelectorAll('meta[property^="product:"]').forEach((el) => el.remove());
    }

    // 6. JSON-LD
    updateJsonLd(finalSchema);
  }, [finalTitle, finalDesc, finalCanonical, finalImage, finalType, finalRobots, productMeta, finalSchema]);

  return null;
}
