import { KNOWN_SUBSCRIPTION_OPTIONS } from './wixClient.js';

export const HIDDEN_SHOP_COLLECTION_ID = 'a0789006-8b3b-44bb-8997-c1adb0d7cb03';
export const RITUALES_COLLECTION_ID = '25df3fbd-3104-4b99-9d76-d8235f4fb49b';
export const OBJETOS_RITUALES_COLLECTION_ID = '51e735c4-98b8-47f0-a215-e433c71d60f5';
export const TE_RITUALES_COLLECTION_ID = '8f7de5a9-27a4-4e54-83e4-ae41629db3e5';
export const ESENCIAS_COLLECTION_ID = 'd4005bb6-bc58-4bfd-9941-72878f865bea';

function createDefaultCollectionSets(hiddenOverride) {
  return {
    hiddenIds:
      hiddenOverride instanceof Set
        ? hiddenOverride
        : new Set([HIDDEN_SHOP_COLLECTION_ID]),
    ritualesIds: new Set([RITUALES_COLLECTION_ID]),
    objetosIds: new Set([OBJETOS_RITUALES_COLLECTION_ID]),
    teIds: new Set([TE_RITUALES_COLLECTION_ID]),
    esenciasIds: new Set([ESENCIAS_COLLECTION_ID]),
  };
}
export const VELA_DE_ARENA_SKU = 'S-VG-0001';
export const VELA_DE_ARENA_WIX_ID = '8f2638e1-9d93-43a0-ba82-f46b6d1dd212';
export const VELA_DE_ARENA_CANONICAL_SLUG = 'vela-de-arena-sutra';

export function resolveChoiceColorHex(rawVal = '') {
  const trimmed = String(rawVal || '').trim();
  if (trimmed.startsWith('#')) return trimmed;

  const normalized = trimmed
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  if (/\b(blanco|white)\b/.test(normalized)) return '#FAF7F2';
  if (/\b(negro|black|carbon)\b/.test(normalized)) return '#1C1917';
  if (/\b(dorado|gold|oro)\b/.test(normalized)) return '#D4A76A';
  if (/\b(arena|beige|sand)\b/.test(normalized)) return '#E8DFC8';
  if (/\b(rosa|rose)\b/.test(normalized)) return '#E8B4B8';
  if (/\b(verde|oliva|green)\b/.test(normalized)) return '#7B8A6E';
  if (/\b(terracota|barro)\b/.test(normalized)) return '#C27856';
  if (/\b(gris|gray|grey)\b/.test(normalized)) return '#9E9E9E';
  return '#D4A76A';
}

/**
 * Converts a raw Wix media URL (wix:image://v1/{fileId}/...) to a public Wix static CDN URL.
 * Also strips downscaled thumbnail parameters (/v1/fit/w_50... or /v1/fill/...) to return the full-resolution master.
 */
export function parseWixMediaUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return '';
  if (rawUrl.startsWith('http://') || rawUrl.startsWith('https://') || rawUrl.startsWith('/')) {
    // Strip Wix automatic thumbnail / downscaling parameters to return full master resolution!
    return rawUrl.replace(/\/v1\/(fit|fill)\/[^/]+\/[^/]+$/, '');
  }
  if (rawUrl.startsWith('wix:image://')) {
    // Regex matches fileId before slash or hash
    const match = rawUrl.match(/wix:image:\/\/v1\/([^/#]+)/);
    if (match && match[1]) {
      return `https://static.wixstatic.com/media/${match[1]}`;
    }
  }
  return rawUrl;
}

/**
 * Strips HTML tags and decodes common HTML entities from a string.
 */
export function stripHtml(html) {
  if (!html || typeof html !== 'string') return '';
  if (typeof DOMParser !== 'undefined') {
    try {
      const doc = new DOMParser().parseFromString(html, 'text/html');
      return doc.body.textContent || '';
    } catch {
      // Fallback
    }
  }
  return html
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Intelligently formats Wix rich text description into elegant HTML paragraphs, feature cards, and lists.
 */
export function formatDescriptionHtml(rawHtml, plainText) {
  let str = rawHtml || plainText;
  if (!str) return '';

  // 1. Separate sections: "¿Qué incluye..."
  const includesMatch = str.match(/<p>(¿Qué incluye[^<]+)<\/p>\s*<p>(.*?)<\/p>/i);
  if (includesMatch) {
    const title = includesMatch[1];
    const itemsRaw = includesMatch[2];
    const itemEmojis = ['📦', '🎁', '🏝️', '🌿', '🪮', '⚪', '🕯️', '🚚'];
    let items = [];
    
    let currentEmoji = '';
    let currentText = '';
    for (let i = 0; i < itemsRaw.length; i++) {
      const matchEmoji = itemEmojis.find((e) => itemsRaw.startsWith(e, i));
      if (matchEmoji) {
        if (currentEmoji) items.push({ emoji: currentEmoji, text: currentText.trim() });
        currentEmoji = matchEmoji;
        currentText = '';
        i += matchEmoji.length - 1;
      } else {
        currentText += itemsRaw[i];
      }
    }
    if (currentEmoji) items.push({ emoji: currentEmoji, text: currentText.trim() });

    const includesHtml = `
      <div class="pdp-included-box">
        <h4 class="pdp-included-title">✧ ${title}</h4>
        <ul class="pdp-included-list">
          ${items.map((it) => `<li><span class="incl-icon">${it.emoji}</span><span>${it.text}</span></li>`).join('\n')}
        </ul>
      </div>
    `;

    str = str.replace(includesMatch[0], includesHtml);
  }

  // 2. Section titles: "Las 4 Esferas Zen:" or subtitles
  str = str.replace(/<p>(Las 4 Esferas[^<]+)<\/p>/gi, '<div class="pdp-elements-header"><h3 class="pdp-desc-section-title">✧ $1</h3></div>');

  // 3. Shipping highlight: <p>🚚 Envíos a todo México.</p>
  str = str.replace(/<p>(🚚[^<]+)<\/p>/g, '<div class="pdp-shipping-highlight"><span>$1</span></div>');

  // 4. Split and structure feature blocks starting with emojis:
  // e.g. <p>🧘 Tu escape de calmaIdeal para... -> emoji + header + body
  const emojiStartRegex = /<p>((?:[\p{Extended_Pictographic}\uFE0F\u200D])+)\s*([^<]+)<\/p>/gu;
  str = str.replace(emojiStartRegex, (match, emoji, content) => {
    const splitIdx = content.search(/[a-zñáéíóú—\-][A-ZÁÉÍÓÚ]/u);
    if (splitIdx !== -1) {
      const header = content.slice(0, splitIdx + 1).trim();
      const body = content.slice(splitIdx + 1).trim();
      return `<div class="pdp-feature-card">
        <div class="pdp-feature-title-wrap">
          <span class="pdp-feature-icon">${emoji.trim()}</span>
          <strong class="pdp-feature-title">${header}</strong>
        </div>
        <p class="pdp-feature-body">${body}</p>
      </div>`;
    }
    return `<div class="pdp-feature-card">
      <div class="pdp-feature-title-wrap">
        <span class="pdp-feature-icon">${emoji.trim()}</span>
        <strong class="pdp-feature-title">${content.trim()}</strong>
      </div>
    </div>`;
  });

  // Clean any empty paragraphs
  str = str.replace(/<p>\s*<\/p>/g, '');

  return str;
}

/**
 * Computes normalized discount metadata when originalPriceNum strictly exceeds priceNum.
 * @param {number|string} priceNum
 * @param {number|string|null} originalPriceNum
 * @returns {{ hasDiscount: boolean, discountAmount: number, discountPct: number, originalPriceFormatted: string|null }}
 */
export function getProductDiscount(priceNum, originalPriceNum) {
  const current = Number(priceNum);
  const original = Number(originalPriceNum);
  const hasDiscount =
    Number.isFinite(current) &&
    Number.isFinite(original) &&
    current >= 0 &&
    original > current;
  if (!hasDiscount) {
    return {
      hasDiscount: false,
      discountAmount: 0,
      discountPct: 0,
      originalPriceFormatted: null,
    };
  }
  return {
    hasDiscount: true,
    discountAmount: Math.round(original - current),
    discountPct: Math.round(((original - current) / original) * 100),
    originalPriceFormatted: `$${original.toLocaleString()} MXN`,
  };
}

/**
 * Normalizes a Wix Stores product into the shape expected by Sutra components.
 */
export function normalizeProduct(wixProduct, collectionMeta, v3Product = null) {
  const {
    hiddenIds,
    ritualesIds,
    objetosIds,
    teIds,
    esenciasIds,
  } =
    collectionMeta && !(collectionMeta instanceof Set) && collectionMeta.hiddenIds
      ? collectionMeta
      : createDefaultCollectionSets(collectionMeta);
  const {
    _id,
    slug,
    name,
    description,
    priceData,
    media,
    productOptions,
    ribbon,
    numericId,
    collectionIds,
    variants: wixVariants,
  } = wixProduct;

  // Extract price & discount
  const rawDiscountedPrice = priceData?.discountedPrice;
  const rawOriginalPrice = priceData?.price;

  let priceNum;
  let originalPriceNum;

  if (rawDiscountedPrice !== undefined && rawOriginalPrice !== undefined && rawOriginalPrice > rawDiscountedPrice) {
    priceNum = Number(rawDiscountedPrice);
    originalPriceNum = Number(rawOriginalPrice);
  } else {
    priceNum = Number(rawOriginalPrice ?? rawDiscountedPrice ?? 0);
    originalPriceNum = null;
  }

  // Fallback to Catalog V3 pricing when V1 discount fields are absent
  const v3ActualMin = Number(v3Product?.actualPriceRange?.minValue?.amount);
  const v3CompareMin = Number(v3Product?.compareAtPriceRange?.minValue?.amount);
  if (!priceNum && Number.isFinite(v3ActualMin) && v3ActualMin > 0) {
    priceNum = v3ActualMin;
  }
  if (originalPriceNum === null && Number.isFinite(v3CompareMin) && v3CompareMin > priceNum) {
    originalPriceNum = v3CompareMin;
  }

  // Extract all media images and convert wix:image:// to cdn urls
  const rawImageUrls = [];
  if (media?.mainMedia?.image?.url) rawImageUrls.push(media.mainMedia.image.url);
  else if (media?.mainMedia?.thumbnail?.url) rawImageUrls.push(media.mainMedia.thumbnail.url);

  if (Array.isArray(media?.items)) {
    media.items.forEach((item) => {
      const u = item.image?.url || item.thumbnail?.url || item.url || item.src;
      if (u) rawImageUrls.push(u);
    });
  }

  const parsedUrls = [];
  rawImageUrls.forEach((raw) => {
    const parsed = parseWixMediaUrl(raw);
    if (parsed && !parsedUrls.includes(parsed)) {
      parsedUrls.push(parsed);
    }
  });

  const mainImage = parsedUrls[0] || '/assets/images/cera-blanca.jpg';

  const galleryImages = parsedUrls.map((url, idx) => ({
    id: `wix-img-${idx}`,
    src: url,
    label: '',
  }));

  // Clean and formatted description
  const cleanDescription = stripHtml(description);
  const formattedHtml = formatDescriptionHtml(description, cleanDescription);

  // Derive shortDesc for cards (under 12 words)
  let shortDesc = '';
  if (cleanDescription) {
    const firstSentence = cleanDescription.split(/[.!?]/)[0].trim();
    const words = firstSentence.split(/\s+/);
    shortDesc = words.length > 10 ? words.slice(0, 10).join(' ') + '...' : firstSentence;
  }

  // Deduce category dynamically from name & description with accent insensitivity
  const cleanStr = (s) => (s || '').toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const normName = cleanStr(name);
  const normDesc = cleanStr(cleanDescription);
  const colList = Array.isArray(collectionIds) ? collectionIds : [];
  const inRitualesCollection = colList.some((cid) => ritualesIds.has(cid));
  const inObjetosCollection = colList.some((cid) => objetosIds.has(cid));
  const inTeCollection = colList.some((cid) => teIds.has(cid));
  const inEsenciasCollection = colList.some((cid) => esenciasIds.has(cid));

  let category;
  let subcategory = null;

  // 1. Mystery Box / Subscriptions (checked first so it isn't overridden by 'velas' in subtitle)
  const isMysteryExplicit = normName.includes('mistery') || normName.includes('mystery') || normName.includes('suscripci');

  // 2. Explicit Tea checks (Té Rituales, Infusiones, Tisanas, Matcha, etc.)
  const isTeExplicit = !isMysteryExplicit && (
    normName.includes('te rituales') ||
    /\bte\b/i.test(normName) ||
    normName.includes('infusion') ||
    normName.includes('tisana') ||
    normName.includes('matcha') ||
    normName.includes('chawan')
  );

  // 3. Explicit Accessories checks (Jardín Zen, Cartas de rituales, Vasijas, Encendedor)
  const isZenExplicit = !isMysteryExplicit && !isTeExplicit && (normName.includes('zen') || normName.includes('jardin'));
  const isCartasExplicit = !isMysteryExplicit && !isTeExplicit && (normName.includes('carta') || normName.includes('baraja') || normDesc.includes('cartas de ritual'));
  const isVasijaExplicit = !isMysteryExplicit && !isTeExplicit && (normName.includes('vasija') || normName.includes('ceramica') || normDesc.includes('vasija wabi'));

  // 4. Explicit Vela checks (Candle kits, granular wax, vessels, refills)
  const isVelaExplicit = !isMysteryExplicit && !isTeExplicit && !isZenExplicit && !isCartasExplicit && !isVasijaExplicit && (
    normName.includes('vela') || normName.includes('cera en arena') || normName.includes('cera perlada') || normName.includes('kit vela') || normName.includes('cera granulada')
  );

  // 5. Aromas & Esencias
  const aromaKeywords = [
    'esencia', 'aroma', 'spray', 'bruma', 'mist', 'difusor', 'aceite', 
    'gotero', 'fragancia', 'rosewood', 'copal', 'patchouli', 'ylang',
    'amanecer vivo', 'noche serena', 'abrazo de calma', 'deseo dorado', 
    'luz alegre', 'sol interior', 'menta clara', 'raiz profunda', 'templo interior', 
    'limpia aura', 'madre rose', 'madre rosa'
  ];
  const hasAromaKw = aromaKeywords.some((kw) => normName.includes(kw));

  if (isMysteryExplicit) {
    category = 'suscripciones';
  } else if (inTeCollection || isTeExplicit) {
    category = 'te';
  } else if (
    inObjetosCollection ||
    normName.includes('encendedor') ||
    isZenExplicit ||
    isCartasExplicit ||
    isVasijaExplicit
  ) {
    category = 'accesorios';
    if (isZenExplicit) subcategory = 'jardin-zen';
    else if (isCartasExplicit) subcategory = 'cartas-rituales';
    else if (isVasijaExplicit) subcategory = 'vasijas';
  } else if (inEsenciasCollection) {
    category = 'aromas';
  } else if (inRitualesCollection || isVelaExplicit) {
    category = 'velas';
  } else if (hasAromaKw || normDesc.includes('esencia pura') || normDesc.includes('bruma bot')) {
    category = 'aromas';
  } else {
    category = 'velas';
  }

  const sku = String(wixProduct.sku || wixProduct.variants?.[0]?.variant?.sku || '').trim();
  const isVelaDeArenaHero =
    sku.toUpperCase() === VELA_DE_ARENA_SKU || _id === VELA_DE_ARENA_WIX_ID;

  // Extract dynamic options from Wix productOptions (variant options) + Catalog V3 modifiers
  const options = [];
  if (Array.isArray(productOptions) && productOptions.length > 0) {
    productOptions.forEach((pOpt) => {
      const optName = pOpt.name || 'Opción';
      const isColor = pOpt.optionType === 'COLOR' || optName.toLowerCase().includes('color');
      const isAromaExtraOpt = /aroma\s*2|aroma\s*extra|extra\s*aroma|segund.*aroma/i.test(optName);
      const isAromaOpt = !isAromaExtraOpt && /aroma|esencia/i.test(optName);
      const isVasijaOpt = /vasija|contenedor/i.test(optName);
      const isSelect = !isColor && ((pOpt.choices && pOpt.choices.length > 4) || isAromaOpt || isAromaExtraOpt);
      const optType = isColor ? 'color' : (isSelect ? 'select' : 'pills');
      const optKind = isColor ? 'color' : (isAromaExtraOpt ? 'aroma_extra' : (isAromaOpt ? 'aroma' : (isVasijaOpt ? 'vasija' : 'other')));
      const v3Opt = v3Product?.options?.find(
        (o) => o.name === pOpt.name || o.key === pOpt.name
      );

      let choices = (pOpt.choices || []).map((ch, idx) => {
        const val = ch.value || ch.description;
        const v3Ch = v3Opt?.choicesSettings?.choices?.find(
          (c) => c.key === val || c.name === val
        );
        const rawDirectImg =
          v3Ch?.linkedMedia?.[0]?.image ||
          v3Ch?.linkedMedia?.[0]?.thumbnail ||
          ch.media?.mainMedia?.image?.url ||
          ch.media?.items?.[0]?.image?.url ||
          ch.media?.mainMedia?.thumbnail?.url;
        let chImg = rawDirectImg ? parseWixMediaUrl(rawDirectImg) : undefined;

        const matchingVar = Array.isArray(wixVariants)
          ? wixVariants.find((v) => {
              return v.choices && (v.choices[pOpt.name] === val || Object.values(v.choices).includes(val));
            })
          : null;

        // If choice has no explicit linked media, look in wixVariants for a non-placeholder variant image
        if (!chImg && matchingVar) {
          const rawVarImg =
            matchingVar.variant?.media?.mainMedia?.image?.url ||
            matchingVar.variant?.media?.items?.[0]?.image?.url ||
            matchingVar.media?.mainMedia?.image?.url ||
            matchingVar.media?.items?.[0]?.image?.url ||
            matchingVar.image?.url;
          const parsedVarImg = rawVarImg ? parseWixMediaUrl(rawVarImg) : '';
          if (parsedVarImg && parsedVarImg !== mainImage) {
            chImg = parsedVarImg;
          }
        }

        let priceDelta;
        if (productOptions.length === 1 && matchingVar) {
          const varPrice =
            matchingVar.variant?.priceData?.discountedPrice ??
            matchingVar.variant?.priceData?.price;
          if (varPrice !== undefined && Number.isFinite(Number(varPrice))) {
            priceDelta = Number(varPrice) - priceNum;
          }
        }

        return {
          label: ch.description || ch.value || `Opción ${idx + 1}`,
          value: ch.value || ch.description || `opt-${idx}`,
          hex: isColor ? resolveChoiceColorHex(ch.value || ch.description) : undefined,
          priceDelta,
          isDefault: idx === 0,
          img: chImg,
        };
      });

      const isSinVasijaChoice = (c) =>
        /^sin\s*vasija$/i.test(String(c?.value || '').trim()) ||
        /^sin\s*vasija$/i.test(String(c?.label || '').trim());

      if (isVelaDeArenaHero && isVasijaOpt && !choices.some(isSinVasijaChoice)) {
        choices.unshift({ label: 'Sin Vasija', value: 'Sin Vasija', priceDelta: 0, isDefault: true });
      }

      if (isVasijaOpt) {
        const sinVasijaIdx = choices.findIndex(isSinVasijaChoice);
        if (sinVasijaIdx !== -1) {
          choices = choices.map((c, idx) => ({ ...c, isDefault: idx === sinVasijaIdx }));
        }
      }

      if (choices.length > 0) {
        options.push({
          id: pOpt.id || pOpt.name?.toLowerCase().replace(/\s+/g, '-') || `opt-${options.length}`,
          label: optName,
          wixKey: pOpt.name,
          isModifier: false,
          type: optType,
          optKind,
          choices,
        });
      }
    });
  }

  // Merge Catalog V3 Modifiers (e.g. Color:, Aroma 1:, Aroma 2: on Vela de Arena Sutra & Kits)
  if (v3Product && Array.isArray(v3Product.modifiers) && v3Product.modifiers.length > 0) {
    const normOptKey = (s = '') => String(s).toLowerCase().replace(/[:\s]+/g, '');
    const seenKeys = new Set(options.map((o) => normOptKey(o.wixKey || o.label)));

    v3Product.modifiers.forEach((mod) => {
      const modName = mod.name || mod.key || 'Opción';
      const wixKey = mod.key || mod.name || modName;
      if (seenKeys.has(normOptKey(wixKey))) return;
      seenKeys.add(normOptKey(wixKey));

      let optKind = 'other';
      if (/color/i.test(modName)) optKind = 'color';
      else if (/aroma\s*2|aroma\s*extra|extra\s*aroma|segund.*aroma/i.test(modName)) optKind = 'aroma_extra';
      else if (/aroma|esencia/i.test(modName)) optKind = 'aroma';
      else if (/vasija|contenedor/i.test(modName)) optKind = 'vasija';

      const rawChoices = mod.choicesSettings?.choices || [];
      const optType =
        optKind === 'color'
          ? 'color'
          : optKind === 'aroma' || optKind === 'aroma_extra' || rawChoices.length > 4
            ? 'select'
            : 'pills';

      const choices = rawChoices.map((ch, idx) => {
        const val = ch.key || ch.name || `mod-opt-${idx}`;
        const label = ch.name || ch.key || `Opción ${idx + 1}`;
        const rawLinked = ch.linkedMedia?.[0]?.image || ch.linkedMedia?.[0]?.thumbnail;
        const chImg = rawLinked ? parseWixMediaUrl(rawLinked) : undefined;
        return {
          label,
          value: val,
          hex: optKind === 'color' ? resolveChoiceColorHex(val) : undefined,
          isDefault: idx === 0,
          img: chImg,
        };
      });

      if (choices.length > 0) {
        options.push({
          id: mod._id || wixKey.toLowerCase().replace(/[^a-z0-9]+/g, '-') || `mod-${options.length}`,
          label: modName,
          wixKey,
          isModifier: true,
          mandatory: Boolean(mod.mandatory),
          type: optType,
          optKind,
          choices,
        });
      }
    });
  }

  const STEP_ORDER = { color: 0, aroma: 1, vasija: 2, aroma_extra: 3, other: 4 };
  options.sort((a, b) => (STEP_ORDER[a.optKind] ?? 4) - (STEP_ORDER[b.optKind] ?? 4));

  const wixSlug = slug || _id;
  const canonicalSlug =
    isVelaDeArenaHero && (!slug || slug.startsWith('copia-de-'))
      ? VELA_DE_ARENA_CANONICAL_SLUG
      : wixSlug;
  const hideFromShop = colList.some((cid) => hiddenIds.has(cid));

  return {
    id: _id,
    _wixId: _id,
    slug: canonicalSlug,
    wixSlug,
    sku,
    hideFromShop,
    inRitualesCollection,
    name: name || 'Producto SUTRA',
    emotionalName: ribbon || (subcategory === 'jardin-zen' ? 'Meditación & Enfoque' : 'Ritual Sutra'),
    price: `$${priceNum.toLocaleString()} MXN`,
    priceNum,
    originalPrice: originalPriceNum ? `$${originalPriceNum.toLocaleString()} MXN` : null,
    originalPriceNum,
    category,
    subcategory,
    shortDesc: shortDesc || 'Elemento ritual artesanal de bienestar y conexión.',
    description: cleanDescription,
    descriptionHtml: formattedHtml,
    img: mainImage,
    images: galleryImages.length > 0 ? galleryImages : [{ id: 'main', src: mainImage, label: '' }],
    options: options.length > 0 ? options : undefined,
    wixVariants: wixVariants || [],
    numericId: numericId || '',
    stock: wixProduct.stock || { inStock: true, inventoryStatus: 'IN_STOCK' },
    collectionIds: collectionIds || [],
    subscriptionOptionId: wixProduct.subscriptionDetails?.subscriptions?.[0]?._id
      || KNOWN_SUBSCRIPTION_OPTIONS[_id]
      || null,
    isWixProduct: true,
  };
}

/**
 * Fetch all products from Wix Stores, resolving "NO MOSTRAR EN TIENDA" collection IDs dynamically.
 */
export async function fetchAllProducts(wixClient) {
  try {
    const [result, collectionsRes, v3Res] = await Promise.all([
      wixClient.products.queryProducts().limit(100).find(),
      wixClient.collections?.queryCollections
        ? wixClient.collections.queryCollections().limit(100).find().catch(() => null)
        : Promise.resolve(null),
      wixClient.productsV3?.queryProducts
        ? wixClient.productsV3
            .queryProducts({ fields: ['VARIANT_OPTION_CHOICE_NAMES', 'MEDIA_ITEMS_INFO'] })
            .limit(100)
            .find()
            .catch(() => null)
        : Promise.resolve(null),
    ]);

    const collectionSets = createDefaultCollectionSets();
    const normalizeColKey = (val = '') =>
      String(val)
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .trim();

    (collectionsRes?.items || []).forEach((col) => {
      if (!col?._id) return;
      const normName = normalizeColKey(col.name);
      const normSlug = normalizeColKey(col.slug);
      if (normName === 'no mostrar en tienda' || normSlug === 'no-mostrar-en-tienda') {
        collectionSets.hiddenIds.add(col._id);
      } else if (normName === 'rituales' || normSlug === 'rituales') {
        collectionSets.ritualesIds.add(col._id);
      } else if (
        normName === 'objetos rituales' ||
        normSlug === 'objetos-rituales' ||
        normSlug === 'kits'
      ) {
        collectionSets.objetosIds.add(col._id);
      } else if (
        normName === 'te rituales' ||
        normSlug === 'tea-rituales' ||
        normSlug === 'te-rituales'
      ) {
        collectionSets.teIds.add(col._id);
      } else if (
        normName === 'esencias aromaticas' ||
        normSlug === 'esencias-aromaticas'
      ) {
        collectionSets.esenciasIds.add(col._id);
      }
    });

    const v3ById = new Map((v3Res?.items || []).map((p) => [p._id, p]));
    return (result.items || []).map((item) =>
      normalizeProduct(item, collectionSets, v3ById.get(item._id) || null)
    );
  } catch (error) {
    console.error('[Wix] Failed to fetch products:', error);
    const msg = error?.message
      || error?.details?.applicationError?.description
      || 'Error loading products from Wix';
    throw new Error(msg);
  }
}

/**
 * Fetch a single product by slug from Wix Stores.
 */
export async function fetchProductBySlug(wixClient, slug) {
  try {
    const result = await wixClient.products
      .queryProducts()
      .eq('slug', slug)
      .find();

    if (result.items && result.items.length > 0) {
      const item = result.items[0];
      let v3Item = null;
      if (wixClient.productsV3?.getProduct && item._id) {
        v3Item = await wixClient.productsV3
          .getProduct(item._id, {
            fields: ['VARIANT_OPTION_CHOICE_NAMES', 'MEDIA_ITEMS_INFO'],
          })
          .catch(() => null);
      }
      return normalizeProduct(item, undefined, v3Item);
    }
    return null;
  } catch (error) {
    console.error('[Wix] Failed to fetch product by slug:', error);
    const msg = error?.message
      || error?.details?.applicationError?.description
      || 'Error loading product from Wix';
    throw new Error(msg);
  }
}
