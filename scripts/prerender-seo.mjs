/**
 * Post-build Static HTML Prerenderer for Sutra México (https://www.sutramexico.com)
 *
 * Pure Node ESM (zero Puppeteer). Reads dist/index.html after `vite build`,
 * strips all existing SEO head tags (<title>, <meta name="description">,
 * <meta name="robots">, <link rel="canonical">, og:*, twitter:*, product:*),
 * and writes unique static HTML files across dist/ for:
 *   1) Main, institutional, legal, links & private noindex routes
 *   2) Shop category & subcategory landings (/tienda/*)
 *   3) Dynamic product pages (/producto/<slug>) from live Wix Stores API + fallback catalog
 *   4) Dynamic community / blog articles (/comunidad/<slug> and /blog/<slug>)
 *   5) All programmatic SEO city landings (/ciudades/<slug>) & store landings (/tiendas/<slug>)
 *      from CSV + Supabase + fallback JSON, written concurrently in chunks of 80.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createClient, OAuthStrategy } from '@wix/sdk';
import { products, collections } from '@wix/stores';
import { items as wixDataItems } from '@wix/data';

import {
  SITE_URL,
  SITE_NAME,
  DEFAULT_OG_IMAGE,
  SEO_DATA,
  getCategorySEO,
  getProductSEO,
  getBlogPostSEO,
} from '../src/data/seoConfig.js';
import { LEGAL_POLICIES_CONFIG } from '../src/data/legalPoliciesData.js';
import { WIX_CLIENT_ID } from '../src/lib/wixClient.js';
import { fetchAllProducts } from '../src/lib/wixProducts.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const DIST_DIR = path.join(ROOT_DIR, 'dist');

const CSV_LANDINGS_PATH = path.join(ROOT_DIR, 'SUTRA SEO LANDING_rows.csv');
const CSV_TIENDAS_PATH = path.join(ROOT_DIR, 'SUTRA SEO TIENDA_rows.csv');
const FALLBACK_LANDINGS_PATH = path.join(ROOT_DIR, 'src', 'data', 'landingFallback.json');
const FALLBACK_TIENDAS_PATH = path.join(ROOT_DIR, 'src', 'data', 'tiendasFallback.json');

const DEFAULT_SUPABASE_URL = 'https://bmcjgldxpojmvvyofmwu.supabase.co';
const DEFAULT_SUPABASE_ANON_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImJtY2pnbGR4cG9qbXZ2eW9mbXd1Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTE0NzA2ODQsImV4cCI6MjEwNzA0NjY4NH0.FTDC8LBS1RFFpjMituYqLzMjUZ6edx0F634jQn03X0g';
const DEFAULT_LANDINGS_TABLE = 'SUTRA SEO LANDING';
const DEFAULT_TIENDAS_TABLE = 'SUTRA SEO TIENDA';

function loadEnvFile() {
  const envFile = path.join(ROOT_DIR, '.env');
  if (!fs.existsSync(envFile)) return;
  for (const line of fs.readFileSync(envFile, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx === -1) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    const val = trimmed
      .slice(eqIdx + 1)
      .trim()
      .replace(/^["']|["']$/g, '');
    if (key && process.env[key] === undefined) {
      process.env[key] = val;
    }
  }
}

// ─── Fallback Catalog & Blog Posts (mirrors generate-sitemaps.mjs & shopData.js) ──

const FALLBACK_PRODUCTS = [
  {
    id: '8f2638e1-9d93-43a0-ba82-f46b6d1dd212',
    _wixId: '8f2638e1-9d93-43a0-ba82-f46b6d1dd212',
    sku: 'S-VG-0001',
    slug: 'vela-de-arena-sutra',
    name: 'Vela de Arena Sutra',
    priceNum: 690,
    price: '$690 MXN',
    category: 'velas',
    shortDesc:
      'Kit de Vela en polvo + Contenedor + Esencias. 500g de cera vegetal en arena, 5 pabilos, aroma y cerillos largos.',
    description:
      'Kit de Vela en polvo + Contenedor + Esencias | Ritual Sutra. Crea una vela diferente cada vez con 500 g de cera vegetal en arena, 5 pabilos, aroma opcional y cerillos largos.',
    img: 'https://static.wixstatic.com/media/45119e_0103574325954391bd4cda1a23be17dd~mv2.png',
  },
  {
    id: '546f3049-5a01-4ae5-9410-67487195df08',
    _wixId: '546f3049-5a01-4ae5-9410-67487195df08',
    slug: 'vela-en-polvo-aroma-toronja-ritual-mente-clara',
    name: 'Vela en Polvo Aroma Toronja - Ritual Mente Clara',
    priceNum: 690,
    price: '$690 MXN',
    category: 'velas',
    shortDesc:
      'Toronja fresca, 500g cera vegetal en polvo y 5 pabilos. Despeja tu mente y encuentra claridad con cera vegetal perlada.',
    description:
      'Despeja tu mente y encuentra claridad en cada momento con el Kit de Vela en Polvo Sutra con esencia Mente Clara de Toronja.',
    img: 'https://static.wixstatic.com/media/45119e_bbf4162042e44913a8b3c074f6886a3a~mv2.png',
  },
  {
    id: '7ab800c8-f296-4901-9a69-e22e1de26f3b',
    _wixId: '7ab800c8-f296-4901-9a69-e22e1de26f3b',
    slug: 'vela-en-polvo-aroma-manzanilla-ritual-abrazo-de-calma',
    name: 'Vela en Polvo Aroma Manzanilla - Ritual Abrazo de Calma',
    priceNum: 690,
    price: '$690 MXN',
    category: 'velas',
    shortDesc:
      'Manzanilla suave, 500g cera vegetal en polvo y 5 pabilos. Transforma tus espacios en un refugio de serenidad.',
    description:
      'Regálate un momento de tranquilidad y transforma tus espacios en un refugio de serenidad con el Kit de Vela en Polvo Sutra Aroma Manzanilla.',
    img: 'https://static.wixstatic.com/media/45119e_3dcd6587d9c442a098762ac23c2f9d3c~mv2.png',
  },
  {
    id: 'd8a0c992-61ea-4747-8f5d-3206a66f1c41',
    _wixId: 'd8a0c992-61ea-4747-8f5d-3206a66f1c41',
    slug: 'vela-en-polvo-aroma-copal-ritual-limpia-aura',
    name: 'Vela en Polvo Aroma Copal - Ritual Limpia Aura',
    priceNum: 690,
    price: '$690 MXN',
    category: 'velas',
    shortDesc:
      'Copal sagrado, 500g cera vegetal en polvo y 5 pabilos. Renueva la energía de tus espacios soltando lo que ya no necesitas.',
    description:
      'Renueva la energía de tus espacios con el Kit de Vela en Polvo Sutra y su esencia Limpia Aura inspirada en el Copal ancestral.',
    img: 'https://static.wixstatic.com/media/45119e_566fd41b9cde44d78bcd744aac5eb39a~mv2.png',
  },
  {
    id: '2b336c91-50f0-4b92-831c-769add3af8e1',
    _wixId: '2b336c91-50f0-4b92-831c-769add3af8e1',
    slug: 'vela-en-polvo-aroma-mandarina-ritual-luz-alegre',
    name: 'Vela en Polvo Aroma Mandarina - Ritual Luz Alegre',
    priceNum: 690,
    price: '$690 MXN',
    category: 'velas',
    shortDesc:
      'Mandarina chispeante, 500g cera vegetal en polvo y 5 pabilos. Llena tus espacios de alegría y vitalidad.',
    description:
      'Llena tus espacios de alegría y frescura con el Kit de Vela en Polvo Sutra y su fragancia cítrica Luz Alegre de Mandarina.',
    img: 'https://static.wixstatic.com/media/45119e_ffb1d6fa94d9458e857658e6feea2b27~mv2.png',
  },
  {
    id: 'a12dd355-0d7c-435f-b3a2-2e3604e1eb56',
    _wixId: 'a12dd355-0d7c-435f-b3a2-2e3604e1eb56',
    slug: 'vela-en-polvo-aroma-lavanda-ritual-noche-serena',
    name: 'Vela en Polvo Aroma Lavanda - Ritual Noche Serena',
    priceNum: 690,
    price: '$690 MXN',
    category: 'velas',
    shortDesc:
      'Lavanda francesa, 500g cera vegetal en polvo y 5 pabilos. Prepara cuerpo y mente para un descanso profundo y reparador.',
    description:
      'Transforma tus noches en un refugio de tranquilidad con el Kit de Vela en Polvo Sutra Aroma Lavanda Ritual Noche Serena.',
    img: 'https://static.wixstatic.com/media/45119e_85bdfa4ac0d247c582270391db2b6422~mv2.png',
  },
  {
    id: '57f76a36-902d-47fe-b253-2b2e3988e94e',
    _wixId: '57f76a36-902d-47fe-b253-2b2e3988e94e',
    slug: 'vela-en-polvo-aroma-patchouli-ritual-raíz-profunda',
    name: 'Vela en Polvo Aroma Patchouli - Ritual Raíz Profunda',
    priceNum: 690,
    price: '$690 MXN',
    category: 'velas',
    shortDesc:
      'Patchouli terroso, 500g cera vegetal en polvo y 5 pabilos para una atmósfera de arraigo, claridad y presencia.',
    description:
      'Conecta con tu centro y despierta la calma de la naturaleza con el Kit de Vela en Polvo Sutra Aroma Patchouli Ritual Raíz Profunda.',
    img: 'https://static.wixstatic.com/media/45119e_54dda4ce067d4beab75a21e32c054bd3~mv2.png',
  },
  {
    id: '4076b535-bc9f-408d-872c-ef00548caedb',
    _wixId: '4076b535-bc9f-408d-872c-ef00548caedb',
    slug: 'vela-en-polvo-aroma-mandarina-y-toronja-ritual-amanecer-vivo',
    name: 'Vela en Polvo Aroma Mandarina y Toronja - Ritual Amanecer Vivo',
    priceNum: 690,
    price: '$690 MXN',
    category: 'velas',
    shortDesc:
      'Mandarina y toronja radiante, 500g cera vegetal en polvo y 5 pabilos para despertar energía suave y calidez.',
    description:
      'La luz de un nuevo día en tu hogar con el Kit de Vela en Polvo Sutra Aroma Mandarina y Toronja Ritual Amanecer Vivo.',
    img: 'https://static.wixstatic.com/media/45119e_d80d7c05f3154900b1609ce18a67d48a~mv2.png',
  },
  {
    id: 'afcbd886-0b32-465b-84c3-0bb75eb4b95d',
    _wixId: 'afcbd886-0b32-465b-84c3-0bb75eb4b95d',
    slug: 'vela-en-polvo-aroma-incienso-ritual-templo-interior',
    name: 'Vela en Polvo Aroma Incienso - Ritual Templo Interior',
    priceNum: 690,
    price: '$690 MXN',
    category: 'velas',
    shortDesc:
      'Incienso sagrado, 500g cera vegetal en polvo y 5 pabilos para meditación profunda, silencio interior e introspección.',
    description:
      'Convierte tu espacio en un santuario sagrado con el Kit de Vela en Polvo Sutra Aroma Incienso Ritual Templo Interior.',
    img: 'https://static.wixstatic.com/media/45119e_46efea28a0324a63a86ae21d650aa6fa~mv2.png',
  },
  {
    id: 'p-vela-1',
    slug: 'p-vela-1',
    name: 'Vela Ritual Noche Serena',
    priceNum: 980,
    price: '$980 MXN',
    category: 'velas',
    shortDesc:
      'Lavanda salvaje, sándalo y cera vegetal pura perlada. Hasta 120 horas de combustión limpia y reutilizable.',
    description:
      'Vela ritual vertida con cera vegetal pura de alta densidad aromática con lavanda francesa seleccionada y sándalo blanco.',
    img: `${SITE_URL}/assets/images/cera-blanca.jpg`,
  },
  {
    id: 'p-vela-2',
    slug: 'p-vela-2',
    name: 'Vela Ritual Luz de Luna',
    priceNum: 980,
    price: '$980 MXN',
    category: 'velas',
    shortDesc:
      'Jazmín blanco, madera de cedro y cera pura en vaso de vidrio soplado artesanal ámbar ahumado.',
    description:
      'Una atmósfera etérea inspirada en noches serenas donde el jazmín nocturno se entrelaza con maderas sagradas de cedro.',
    img: `${SITE_URL}/assets/images/cat-velas.png`,
  },
  {
    id: 'p-vela-3',
    slug: 'p-vela-3',
    name: 'Kit Ritual Candle Completo',
    priceNum: 1590,
    price: '$1,590 MXN',
    category: 'velas',
    shortDesc:
      '500g cera granulada botánica, vasija de cerámica artesanal, 30 mechas de algodón y esencia aromática.',
    description:
      'El set definitivo para dominar el arte de las velas infinitas con cera granulada botánica, vasija artesanal y esencia.',
    img: `${SITE_URL}/assets/images/category-candle.png`,
  },
  {
    id: 'kit-sensorial-jardin-zen',
    slug: 'kit-sensorial-jardin-zen',
    name: 'Kit Sensorial Jardín Zen',
    priceNum: 1690,
    price: '$1,690 MXN',
    category: 'accesorios',
    subcategory: 'jardin-zen',
    shortDesc:
      'Bandeja torneada en madera maciza, 1.2 kg arena de cuarzo mineral, piedras de río pulidas y rastrillo de bambú.',
    description:
      'Inspirado en los templos secos de Kioto: bandeja de madera maciza, arena fina de cuarzo blanco, piedras de río y rastrillo de bambú.',
    img: `${SITE_URL}/assets/images/cat-jardin-zen.jpg`,
  },
  {
    id: 'p-zen-1',
    slug: 'p-zen-1',
    name: 'Jardín Zen Artesanal 12"',
    priceNum: 1690,
    price: '$1,690 MXN',
    category: 'accesorios',
    subcategory: 'jardin-zen',
    shortDesc:
      'Bandeja de madera maciza torneada, 1.2 kg arena de cuarzo mineral, piedras de río y rastrillo de bambú.',
    description:
      'Bandeja de madera maciza torneada, 1.2 kg arena de cuarzo mineral, piedras de río y rastrillo de bambú para meditación activa.',
    img: `${SITE_URL}/assets/images/cat-jardin-zen.jpg`,
  },
  {
    id: 'p-cartas-1',
    slug: 'p-cartas-1',
    name: 'Baraja de Rituales Diarios "Pausa"',
    priceNum: 590,
    price: '$590 MXN',
    category: 'accesorios',
    subcategory: 'cartas-rituales',
    shortDesc:
      'Mazo de 30 cartas de intención con guía de meditación y libreto impreso de mindfulness.',
    description:
      'Mazo de 30 cartas de intención con guía de meditación y libreto impreso de mindfulness para orientar cada mañana.',
    img: `${SITE_URL}/assets/images/cartas-rituales.jpg`,
  },
  {
    id: 'p-vasijas-1',
    slug: 'p-vasijas-1',
    name: 'Vasija Wabi-Sabi en Cerámica Gres',
    priceNum: 650,
    price: '$650 MXN',
    category: 'accesorios',
    subcategory: 'vasijas',
    shortDesc:
      'Pieza escultórica modelada y esmaltada a mano por alfareros mexicanos horneada a 1,280°C.',
    description:
      'Pieza escultórica modelada y esmaltada a mano por alfareros mexicanos en cerámica de alta temperatura para velas de arena.',
    img: `${SITE_URL}/assets/images/vasijas.jpg`,
  },
  {
    id: '74ddbed9-4167-490b-9544-769a935ae79a',
    _wixId: '74ddbed9-4167-490b-9544-769a935ae79a',
    sku: 'S-AEN-001',
    slug: 'encendedor-eléctrico-de-plasma-negro-grafito-sutra',
    name: 'Encendedor Eléctrico de Plasma Negro Grafito – Sutra',
    priceNum: 385,
    price: '$385 MXN',
    category: 'accesorios',
    shortDesc:
      'Encendedor eléctrico recargable por USB de arco de plasma sin gas ni flama abierta para encender tus velas Sutra.',
    description:
      'Encendedor eléctrico de plasma en acabado negro grafito recargable por USB, ideal para encender mechas de velas de arena con precisión.',
    img: 'https://static.wixstatic.com/media/45119e_38ab930c00e1484cba470cd795690d4c~mv2.png',
  },
  {
    id: 'p-aroma-1',
    slug: 'p-aroma-1',
    name: 'Home Spray Amanecer Dorado',
    priceNum: 650,
    price: '$650 MXN',
    category: 'aromas',
    shortDesc:
      'Bruma ambiental botánica con bergamota de Calabria, flor de azahar y alcohol de caña orgánico.',
    description:
      'Bruma aromática de ambiente formulada con alcohol de caña orgánico y destilados botánicos puros de bergamota y azahar.',
    img: `${SITE_URL}/assets/images/cat-sprays.png`,
  },
  {
    id: 'p-esencia-rosewood',
    slug: 'esencia-madera-rosé-rosewood',
    name: 'Esencia "Madera Rosé" Rosewood',
    priceNum: 299,
    price: '$299 MXN',
    category: 'aromas',
    shortDesc:
      'Esencia pura concentrada para velas de arena de cera perlada con palo de rosa y cedro blanco.',
    description:
      'Envuelve tus espacios con Madera Rosé, una esencia amaderada floral diseñada para velas de cera perlada Sutra.',
    img: 'https://static.wixstatic.com/media/45119e_a0916ab2abfe4b5e879a34baaf7833a1~mv2.png',
  },
  {
    id: 'p-esencia-copal',
    slug: 'esencia-limpia-aura-copal',
    name: 'Esencia "Limpia Aura" Copal',
    priceNum: 299,
    price: '$299 MXN',
    category: 'aromas',
    shortDesc:
      'Esencia botánica para velas de arena con resina pura de copal blanco silvestre de Oaxaca.',
    description:
      'Renueva la atmósfera de tus espacios con Limpia Aura, esencia botánica con notas de resina de copal blanco silvestre de Oaxaca.',
    img: 'https://static.wixstatic.com/media/45119e_1cea18a09df44703897b7b7af038eade~mv2.png',
  },
  {
    id: '91943fb7-a6a9-4623-b032-8a3172ba52e5',
    _wixId: '91943fb7-a6a9-4623-b032-8a3172ba52e5',
    slug: 'esencia-noche-serena-lavanda',
    name: 'Esencia "Noche Serena" Lavanda',
    priceNum: 299,
    price: '$299 MXN',
    category: 'aromas',
    shortDesc:
      'Esencia aromática para velas de cera perlada con lavanda francesa para calma profunda y descanso.',
    description:
      'Lavanda reinterpretada para crear calma profunda y descanso emocional en tus velas de cera en polvo Sutra.',
    img: 'https://static.wixstatic.com/media/45119e_3b37ef9a5bc34be8b9f05071ec5c341d~mv2.png',
  },
  {
    id: '1d49a17b-4607-45a4-86d2-f27b56d0520e',
    _wixId: '1d49a17b-4607-45a4-86d2-f27b56d0520e',
    slug: 'esencia-raíz-profunda-patchouli',
    name: 'Esencia "Raíz Profunda" Patchouli',
    priceNum: 299,
    price: '$299 MXN',
    category: 'aromas',
    shortDesc:
      'Esencia aromática para velas de cera perlada con patchouli y notas de bosque para conexión terrenal.',
    description:
      'Un abrazo de naturaleza que despierta claridad y conexión terrenal en tus rituales con velas de arena Sutra.',
    img: 'https://static.wixstatic.com/media/45119e_2e65d91dc079434ca08816908c544bf2~mv2.png',
  },
  {
    id: '1b8a9448-011a-47eb-8d59-ac27092064ab',
    _wixId: '1b8a9448-011a-47eb-8d59-ac27092064ab',
    slug: 'esencia-amanecer-vivo-mandarina-toronja',
    name: 'Esencia "Amanecer Vivo" Mandarina & Toronja',
    priceNum: 299,
    price: '$299 MXN',
    category: 'aromas',
    shortDesc:
      'Esencia aromática para velas de cera perlada con mandarina y toronja fresca para energía suave.',
    description:
      'La luz de un nuevo día: energía suave envuelta en notas cítricas vibrantes para tus velas en polvo Sutra.',
    img: 'https://static.wixstatic.com/media/45119e_7a246ba73fa54f03a4b0030c34be4088~mv2.png',
  },
  {
    id: '4ab98939-d84a-4650-8617-6e7e615145fb',
    _wixId: '4ab98939-d84a-4650-8617-6e7e615145fb',
    slug: 'esencia-templo-interior-incienso',
    name: 'Esencia "Templo Interior" Incienso',
    priceNum: 299,
    price: '$299 MXN',
    category: 'aromas',
    shortDesc:
      'Esencia sagrada para velas de cera perlada con incienso ceremonial para meditación e introspección.',
    description:
      'Aromas ancestrales que invitan a la meditación y la introspección profunda junto a tu vela Sutra.',
    img: 'https://static.wixstatic.com/media/45119e_be7bf6e91c5c431bb232c191a4537eb6~mv2.png',
  },
  {
    id: 'p-aroma-2',
    slug: 'p-aroma-2',
    name: 'Difusor Mikado Bosque Interior',
    priceNum: 1200,
    price: '$1,200 MXN',
    category: 'aromas',
    shortDesc:
      'Difusor continuo con varillas de ratán natural con pino silvestre, cedro atlas y musgo húmedo.',
    description:
      'Difusor continuo con varillas de ratán natural en inmersión olfativa de pino silvestre, cedro atlas y eucalipto.',
    img: `${SITE_URL}/assets/images/cat-difusores.png`,
  },
  {
    id: 'p-aroma-3',
    slug: 'p-aroma-3',
    name: 'Aceite Esencial Templo de Humo',
    priceNum: 550,
    price: '$550 MXN',
    category: 'aromas',
    shortDesc:
      'Destilado puro grado terapéutico con sándalo australiano, mirra sagrada y copal blanco mexicano.',
    description:
      'Destilado puro grado terapéutico creado a partir de sándalo australiano, mirra sagrada, benjuí y copal blanco de Oaxaca.',
    img: `${SITE_URL}/assets/images/cat-aceites.png`,
  },
  {
    id: 'p-tea-1',
    slug: 'p-tea-1',
    name: 'Ritual Tea "Calma Oriental"',
    priceNum: 480,
    price: '$480 MXN',
    category: 'te',
    shortDesc:
      'Infusión botánica relajante libre de cafeína con flores enteras de manzanilla, lavanda y té blanco puro.',
    description:
      'Infusión botánica relajante libre de cafeína con manzanilla silvestre, lavanda de Provenza y brotes de té blanco Pai Mu Tan.',
    img: `${SITE_URL}/assets/images/cat-te-ceremonial.jpg`,
  },
  {
    id: 'p-tea-2',
    slug: 'p-tea-2',
    name: 'Ritual Tea "Despertar Zen"',
    priceNum: 480,
    price: '$480 MXN',
    category: 'te',
    shortDesc:
      'Té verde sencha orgánico de Japón con jazmín blanco y un toque de menta fresca piperita.',
    description:
      'Té verde sencha orgánico de primavera cultivado en Japón mezclado sutilmente con jazmín blanco y menta piperita.',
    img: `${SITE_URL}/assets/images/category-tea.png`,
  },
  {
    id: 'a9a00ce4-e102-4b47-8f45-da29e2579106',
    _wixId: 'a9a00ce4-e102-4b47-8f45-da29e2579106',
    slug: 'misterybox-ritual-completo-velas-flotantes-y-velas-de-arena',
    name: 'MisteryBox Ritual Completo | Velas Flotantes y Velas de Arena',
    priceNum: 1590,
    price: '$1,590 MXN',
    category: 'suscripciones',
    shortDesc:
      'Suscripción bimestral con entrega cada 2 meses. Incluye 500g cera en arena, vasija artesanal y 2 aromas sorpresa.',
    description:
      'Suscripción bimestral con entrega cada 2 meses. Incluye 500g de cera en arena Sutra, vasija de cerámica modelada a mano, 2 aromas botánicos sorpresa y 5 mechas.',
    img: 'https://static.wixstatic.com/media/45119e_0103574325954391bd4cda1a23be17dd~mv2.png',
  },
  {
    id: '6f22920a-ad94-43ca-baf5-4853d9d6dfd5',
    _wixId: '6f22920a-ad94-43ca-baf5-4853d9d6dfd5',
    slug: 'misterybox-esencial',
    name: 'MisteryBox Esencial | Velas Flotantes y Velas de Arena',
    priceNum: 690,
    price: '$690 MXN',
    category: 'suscripciones',
    shortDesc:
      'Suscripción bimestral de recarga con 500g cera en arena Sutra, 2 aromas botánicos y 5 mechas de 15 cm.',
    description:
      'Suscripción bimestral de recarga. Incluye 500g de cera en arena Sutra, 2 aromas botánicos y 5 mechas de 15 cm para usar en tus propias vasijas.',
    img: 'https://static.wixstatic.com/media/45119e_0103574325954391bd4cda1a23be17dd~mv2.png',
  },
];

const FALLBACK_BLOG_ARTICLES = [
  {
    id: 'arte-de-pausar',
    title: 'El arte de pausar: Cómo crear un santuario de descanso en tu hogar',
    excerpt:
      'En un mundo que glorifica la prisa constante, detenerte 15 minutos al día no es una pérdida de tiempo: es el acto supremo de autocuidado.',
    image: `${SITE_URL}/assets/images/cat-velas.png`,
  },
  {
    id: 'ritual-jardin-zen',
    title: 'Jardines Zen: Meditación activa a través del movimiento de la arena',
    excerpt:
      'Aprende cómo el trazado de líneas circulares y ondas en la arena puede reducir la sobrecarga mental en minutos.',
    image: `${SITE_URL}/assets/images/cat-jardin-zen.jpg`,
  },
  {
    id: 'ceremonia-del-te',
    title: 'La ceremonia del té: Cultivando presencia en cada sorbo',
    excerpt:
      'El agua caliente, las hojas expandiéndose y el aroma ascendente: un ancla inmediata al momento presente.',
    image: `${SITE_URL}/assets/images/cat-te-ceremonial.jpg`,
  },
  {
    id: 'cartas-de-intencion',
    title: 'Cartas de rituales: Cómo establecer una brújula emocional matutina',
    excerpt:
      'Antes de revisar tu teléfono o tu lista de pendientes, consulta una carta de intención para orientar tu día.',
    image: `${SITE_URL}/assets/images/cartas-rituales.jpg`,
  },
];

// ─── Escaping & Template Pre-Splitting ─────────────────────────────────────────

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function escapeAttr(str) {
  return escapeHtml(str).replace(/"/g, '&quot;');
}

function safeJsonForHtmlScript(obj) {
  return JSON.stringify(obj).replace(/</g, '\\u003c');
}

function stripExistingSeoHeadTags(html) {
  return html
    .replace(/<!--\s*(Open Graph \/ Facebook|Twitter)\s*-->\s*/gi, '')
    .replace(/<title\b[^>]*>[\s\S]*?<\/title>\s*/gi, '')
    .replace(
      /<meta\b[^>]*\bname=["'](description|keywords|robots|twitter:[^"']+)["'][^>]*>\s*/gi,
      ''
    )
    .replace(
      /<meta\b[^>]*\bproperty=["'](og:[^"']+|product:[^"']+)["'][^>]*>\s*/gi,
      ''
    )
    .replace(/<link\b[^>]*\brel=["']canonical["'][^>]*>\s*/gi, '')
    .replace(
      /<script\b[^>]*\bid=["'](sutra-jsonld-schema|sutra-prerender-data)["'][^>]*>[\s\S]*?<\/script>\s*/gi,
      ''
    );
}

function createTemplateAssembler(rawBaseHtml) {
  const cleaned = stripExistingSeoHeadTags(rawBaseHtml);

  const headCloseIdx = cleaned.indexOf('</head>');
  if (headCloseIdx === -1) {
    throw new Error('dist/index.html is missing </head>');
  }

  const rootMatch = cleaned.match(/<div\s+id=["']root["']\s*><\/div>/i);
  if (!rootMatch || rootMatch.index === undefined) {
    throw new Error('dist/index.html is missing <div id="root"></div>');
  }

  const beforeHeadClose = cleaned.slice(0, headCloseIdx);
  const betweenHeadAndRoot = cleaned.slice(headCloseIdx, rootMatch.index);
  const afterRoot = cleaned.slice(rootMatch.index + rootMatch[0].length);

  return function renderHtml({
    title,
    description,
    canonical,
    robots = 'index, follow',
    ogType = 'website',
    ogImage = DEFAULT_OG_IMAGE,
    productMeta = null,
    schema = null,
    prerenderData = null,
    rootFallbackHtml = '',
    noscriptHtml = '',
  }) {
    const resolvedImage =
      typeof ogImage === 'string' && ogImage.startsWith('/')
        ? `${SITE_URL}${ogImage}`
        : ogImage || DEFAULT_OG_IMAGE;

    const resolvedSchema = schema || {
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

    const headLines = [
      `    <title>${escapeHtml(title)}</title>`,
      `    <meta name="description" content="${escapeAttr(description)}" />`,
      `    <meta name="robots" content="${escapeAttr(robots)}" />`,
      `    <link rel="canonical" href="${escapeAttr(canonical)}" />`,
      `    <meta property="og:type" content="${escapeAttr(ogType)}" />`,
      `    <meta property="og:url" content="${escapeAttr(canonical)}" />`,
      `    <meta property="og:site_name" content="${escapeAttr(SITE_NAME)}" />`,
      `    <meta property="og:locale" content="es_MX" />`,
      `    <meta property="og:title" content="${escapeAttr(title)}" />`,
      `    <meta property="og:description" content="${escapeAttr(description)}" />`,
      `    <meta property="og:image" content="${escapeAttr(resolvedImage)}" />`,
      `    <meta name="twitter:card" content="summary_large_image" />`,
      `    <meta name="twitter:title" content="${escapeAttr(title)}" />`,
      `    <meta name="twitter:description" content="${escapeAttr(description)}" />`,
      `    <meta name="twitter:image" content="${escapeAttr(resolvedImage)}" />`,
    ];

    if (productMeta) {
      headLines.push(
        `    <meta property="product:retailer_item_id" content="${escapeAttr(productMeta.retailerItemId)}" />`,
        `    <meta property="product:brand" content="${escapeAttr(productMeta.brand)}" />`,
        `    <meta property="product:availability" content="${escapeAttr(productMeta.availability)}" />`,
        `    <meta property="product:condition" content="${escapeAttr(productMeta.condition)}" />`,
        `    <meta property="product:price:amount" content="${escapeAttr(productMeta.priceAmount)}" />`,
        `    <meta property="product:price:currency" content="${escapeAttr(productMeta.priceCurrency)}" />`
      );
    }

    headLines.push(
      `    <script id="sutra-jsonld-schema" type="application/ld+json">${safeJsonForHtmlScript(
        resolvedSchema
      )}</script>`
    );

    if (prerenderData) {
      headLines.push(
        `    <script id="sutra-prerender-data" type="application/json">${safeJsonForHtmlScript(
          prerenderData
        )}</script>`
      );
    }

    const noscriptBlock = noscriptHtml
      ? `\n    <noscript id="sutra-seo-noscript">${noscriptHtml}</noscript>`
      : '';

    return (
      beforeHeadClose +
      headLines.join('\n') +
      '\n  ' +
      betweenHeadAndRoot +
      `<div id="root">${rootFallbackHtml}</div>${noscriptBlock}` +
      afterRoot
    );
  };
}

// ─── File Writing & Batch Concurrency ──────────────────────────────────────────

function isSafeRouteSegment(seg) {
  if (!seg || seg === '.' || seg === '..') return false;
  return !/[<>:"/\\|?*\x00-\x1F]/.test(seg);
}

async function writeRouteHtmlAsync(routePath, html) {
  const clean = (routePath || '/').replace(/\/+$/, '') || '/';
  if (clean === '/') {
    await fs.promises.writeFile(path.join(DIST_DIR, 'index.html'), html, 'utf8');
    return true;
  }
  const segments = clean.slice(1).split('/').filter(Boolean);
  if (segments.length === 0 || !segments.every(isSafeRouteSegment)) {
    return false;
  }
  const outFile = path.join(DIST_DIR, ...segments, 'index.html');
  await fs.promises.mkdir(path.dirname(outFile), { recursive: true });
  await fs.promises.writeFile(outFile, html, 'utf8');
  return true;
}

async function runInBatches(items, batchSize, worker) {
  for (let i = 0; i < items.length; i += batchSize) {
    const chunk = items.slice(i, i + batchSize);
    await Promise.all(chunk.map(worker));
  }
}

// ─── Landing Normalization & CSV / Supabase Loaders ────────────────────────────

function sanitizeSlugInput(input) {
  if (!input) return '';
  let s = String(input).trim();
  try {
    s = decodeURIComponent(s);
  } catch {
    // ignore malformed escape
  }
  s = s.replace(/^https?:\/\/[^/]+\//i, '');
  s = s.replace(/^(ciudades|tiendas|zonas)\//i, '');
  s = s.replace(/^\/+|\/+$/g, '');
  return s.trim().toLowerCase();
}

function normalizeLandingRow(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const clean = (val) => (typeof val === 'string' ? val.trim() : val ? String(val).trim() : '');

  const slug = sanitizeSlugInput(raw.Slug || raw.slug || '');
  if (!slug || !isSafeRouteSegment(slug)) return null;

  const titulo = clean(raw.Titulo || raw.titulo || raw.title || '');
  const ciudad = clean(raw['Ciudad o Zona'] || raw.ciudad_o_zona || raw.ciudad || '');
  const estado = clean(raw.Estado || raw.estado || '');
  const tituloPagina = clean(
    raw['Título de página'] ||
      raw['Titulo de pagina'] ||
      raw.titulo_de_pagina ||
      raw.titulo_pagina ||
      titulo ||
      'Velas de Arena y Rituales'
  );
  const excerpt = clean(
    raw.Excerpt ||
      raw['Excerpt de página'] ||
      raw['Excerpt de pagina'] ||
      raw.excerpt ||
      raw.description ||
      'Descubre la colección de velas en polvo y velas de arena de Sutra México.'
  );
  const tituloSeo = clean(
    raw['Titulo de SEO'] ||
      raw['Título de SEO'] ||
      raw.titulo_de_seo ||
      raw.titulo_seo ||
      `${tituloPagina} | Sutra México`
  );
  const metadescripcion = clean(
    raw['Metadescripción'] ||
      raw['Metadescripcion'] ||
      raw.metadescripcion ||
      raw.meta_description ||
      excerpt ||
      'Explora las velas de arena de Sutra México con cera vegetal perlada y esencias naturales.'
  );
  const fraseBusqueda = clean(
    raw['Frase de búsqueda'] ||
      raw['Frase de busqueda'] ||
      raw.frase_de_busqueda ||
      raw.frase_busqueda ||
      'velas de arena'
  );
  const parrafoSeo = clean(
    raw['Párrafo SEO amplio'] ||
      raw['Parrafo SEO amplio'] ||
      raw.parrafo_seo_amplio ||
      raw.parrafo_seo ||
      ''
  );

  return {
    id: raw.id ?? slug,
    titulo,
    slug,
    ciudad,
    estado,
    tituloPagina,
    excerpt,
    tituloSeo,
    metadescripcion,
    fraseBusqueda,
    parrafoSeo,
  };
}

/**
 * Full RFC-4180 UTF-8 CSV parser (supports quoted fields, escaped "", commas, and multiline quotes).
 */
function parseCsvRecords(csvText) {
  const rows = [];
  let headers = null;
  let field = '';
  let record = [];
  let inQuotes = false;

  const text = csvText.charCodeAt(0) === 0xfeff ? csvText.slice(1) : csvText;
  const len = text.length;

  for (let i = 0; i < len; i++) {
    const ch = text[i];

    if (inQuotes) {
      if (ch === '"') {
        if (i + 1 < len && text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      record.push(field);
      field = '';
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && i + 1 < len && text[i + 1] === '\n') {
        i += 1;
      }
      record.push(field);
      field = '';
      if (!headers) {
        headers = record.map((h) => h.trim());
      } else if (record.length > 1 || (record.length === 1 && record[0].trim() !== '')) {
        const obj = {};
        for (let c = 0; c < headers.length; c++) {
          obj[headers[c]] = record[c] ?? '';
        }
        rows.push(obj);
      }
      record = [];
    } else {
      field += ch;
    }
  }

  if (field.length > 0 || record.length > 0) {
    record.push(field);
    if (headers && (record.length > 1 || record[0].trim() !== '')) {
      const obj = {};
      for (let c = 0; c < headers.length; c++) {
        obj[headers[c]] = record[c] ?? '';
      }
      rows.push(obj);
    }
  }

  return rows;
}

async function fetchSupabaseTableRows(supabaseUrl, supabaseKey, tableName) {
  const rows = [];
  const batchSize = 1000;
  let offset = 0;

  const headers = {
    apikey: supabaseKey,
    Accept: 'application/json',
  };
  if (!supabaseKey.startsWith('sb_publishable_')) {
    headers.Authorization = `Bearer ${supabaseKey}`;
  }

  while (offset < 50000) {
    const url = `${supabaseUrl}/rest/v1/${encodeURIComponent(
      tableName
    )}?select=*&limit=${batchSize}&offset=${offset}`;
    const res = await fetch(url, { headers });
    if (!res.ok) {
      throw new Error(`Supabase HTTP ${res.status} for table "${tableName}"`);
    }
    const batch = await res.json();
    if (!Array.isArray(batch) || batch.length === 0) break;
    rows.push(...batch);
    if (batch.length < batchSize) break;
    offset += batchSize;
  }

  return rows;
}

async function loadAllProgrammaticRows({
  label,
  csvPath,
  fallbackJsonPath,
  supabaseUrl,
  supabaseKey,
  tableName,
}) {
  const bySlug = new Map();

  // 1. Seed from fallback JSON
  if (fs.existsSync(fallbackJsonPath)) {
    try {
      const fallbackRows = JSON.parse(fs.readFileSync(fallbackJsonPath, 'utf8'));
      for (const raw of fallbackRows) {
        const norm = normalizeLandingRow(raw);
        if (norm) bySlug.set(norm.slug, norm);
      }
    } catch (err) {
      console.warn(`[prerender-seo] Fallback JSON warning (${label}):`, err.message);
    }
  }

  // 2. Load full local CSV export
  if (fs.existsSync(csvPath)) {
    const csvRows = parseCsvRecords(fs.readFileSync(csvPath, 'utf8'));
    for (const raw of csvRows) {
      const norm = normalizeLandingRow(raw);
      if (norm) bySlug.set(norm.slug, norm);
    }
    console.log(`[prerender-seo] Loaded ${bySlug.size} ${label} rows from local CSV/fallback`);
  }

  // 3. Overlay live Supabase rows (captures any new or edited rows in production)
  if (supabaseUrl && supabaseKey && !supabaseUrl.includes('TU_SUPABASE_URL')) {
    try {
      const liveRows = await fetchSupabaseTableRows(supabaseUrl, supabaseKey, tableName);
      let addedOrUpdated = 0;
      for (const raw of liveRows) {
        const norm = normalizeLandingRow(raw);
        if (norm) {
          bySlug.set(norm.slug, norm);
          addedOrUpdated += 1;
        }
      }
      console.log(
        `[prerender-seo] Synced ${addedOrUpdated} live ${label} rows from Supabase ("${tableName}") -> ${bySlug.size} unique slugs`
      );
    } catch (err) {
      console.warn(
        `[prerender-seo] Supabase sync note for ${label} (${err.message}); using ${bySlug.size} CSV/fallback rows.`
      );
    }
  }

  return Array.from(bySlug.values());
}

// ─── Wix Live Products & Blog Posts Loaders ────────────────────────────────────

async function loadMergedProducts() {
  const bySlug = new Map();

  for (const prod of FALLBACK_PRODUCTS) {
    if (prod.slug) {
      bySlug.set(prod.slug, prod);
    }
  }

  try {
    const wixClient = createClient({
      modules: { products, collections },
      auth: OAuthStrategy({ clientId: WIX_CLIENT_ID }),
    });
    await wixClient.auth.generateVisitorTokens();
    const liveProducts = await fetchAllProducts(wixClient);
    let liveCount = 0;
    for (const prod of liveProducts) {
      if (prod?.slug && isSafeRouteSegment(prod.slug)) {
        bySlug.set(prod.slug, prod);
        liveCount += 1;
      }
      if (
        prod?.wixSlug &&
        prod.wixSlug !== prod.slug &&
        isSafeRouteSegment(prod.wixSlug) &&
        !bySlug.has(prod.wixSlug)
      ) {
        // Also generate legacy wixSlug route pointing canonical to prod.slug
        bySlug.set(prod.wixSlug, { ...prod, routeSlugOverride: prod.wixSlug });
      }
    }
    console.log(
      `[prerender-seo] Synced ${liveCount} live Wix Stores products -> ${bySlug.size} total product routes`
    );
  } catch (err) {
    console.warn(
      `[prerender-seo] Wix Stores live fetch note (${err.message}); using ${bySlug.size} fallback products.`
    );
  }

  return Array.from(bySlug.values());
}

async function loadMergedBlogArticles() {
  const byId = new Map();
  for (const art of FALLBACK_BLOG_ARTICLES) {
    byId.set(art.id, art);
  }

  try {
    const wixClient = createClient({
      modules: { items: wixDataItems },
      auth: OAuthStrategy({ clientId: WIX_CLIENT_ID }),
    });
    await wixClient.auth.generateVisitorTokens();

    for (const collectionId of ['Blog/Posts', 'Comunidad']) {
      try {
        const res = await wixClient.items.query(collectionId).limit(100).find();
        for (const raw of res?.items || []) {
          const data = raw?.data || raw;
          const slug = sanitizeSlugInput(data?.slug || data?._id || '');
          const title = String(data?.title || '').trim();
          if (slug && title && isSafeRouteSegment(slug)) {
            byId.set(slug, {
              id: slug,
              title,
              excerpt:
                String(data?.excerpt || data?.plainContent || '').trim().slice(0, 165) ||
                SEO_DATA.comunidad.description,
              image: data?.coverImage || data?.heroImage || DEFAULT_OG_IMAGE,
            });
          }
        }
      } catch {
        // Collection may not exist in Wix site; fallback handles blog articles cleanly
      }
    }
  } catch {
    // Ignore visitor token errors
  }

  return Array.from(byId.values());
}

// ─── Main Prerender Pipeline ───────────────────────────────────────────────────

async function main() {
  const t0 = Date.now();
  loadEnvFile();

  const distIndexPath = path.join(DIST_DIR, 'index.html');
  if (!fs.existsSync(distIndexPath)) {
    throw new Error('dist/index.html not found. Run `vite build` before `prerender-seo.mjs`.');
  }

  const rawBaseHtml = fs.readFileSync(distIndexPath, 'utf8');
  const renderHtml = createTemplateAssembler(rawBaseHtml);

  const supabaseUrl = (
    process.env.VITE_SUPABASE_URL ||
    process.env.SUPABASE_URL ||
    DEFAULT_SUPABASE_URL
  ).trim().replace(/\/+$/, '');

  const supabaseKey = (
    process.env.VITE_SUPABASE_ANON_KEY ||
    process.env.SUPABASE_ANON_KEY ||
    DEFAULT_SUPABASE_ANON_KEY
  ).trim();

  const landingsTable = (
    process.env.VITE_SUPABASE_LANDINGS_TABLE || DEFAULT_LANDINGS_TABLE
  )
    .replace(/^"|"$/g, '')
    .trim();

  const tiendasTable = (
    process.env.VITE_SUPABASE_TIENDAS_TABLE || DEFAULT_TIENDAS_TABLE
  )
    .replace(/^"|"$/g, '')
    .trim();

  const buildMainBody = (h1, p, extraHtml = '') =>
    `<main class="sutra-seo-static" style="padding:6rem 1.5rem 3rem;max-width:920px;margin:0 auto"><h1>${escapeHtml(
      h1
    )}</h1><p>${escapeHtml(p)}</p>${extraHtml}</main>`;

  // ── 1. Static, Institutional, Legal, Links & Noindex Routes ──────────────────
  const staticRouteSpecs = [
    {
      routePath: '/',
      ...SEO_DATA.home,
      isHome: true,
    },
    {
      routePath: '/tienda',
      ...SEO_DATA.tienda,
    },
    {
      routePath: '/eventos',
      ...SEO_DATA.eventos,
    },
    {
      routePath: '/nosotros',
      ...SEO_DATA.nosotros,
    },
    {
      routePath: '/comunidad',
      ...SEO_DATA.comunidad,
    },
    {
      routePath: '/blog',
      ...SEO_DATA.comunidad, // /blog canonicalizes to https://www.sutramexico.com/comunidad
    },
    {
      routePath: '/mysterybox',
      ...SEO_DATA.mysterybox,
    },
    {
      routePath: '/zonas',
      ...SEO_DATA.zonas,
    },
    {
      routePath: '/contacto',
      ...SEO_DATA.contacto,
    },
    {
      routePath: '/links',
      ...SEO_DATA.links,
    },
    {
      routePath: '/cuenta',
      ...SEO_DATA.cuenta,
    },
    {
      routePath: '/admin-meta',
      ...SEO_DATA.adminMeta,
    },
  ];

  // Add the 4 official legal policies
  for (const pol of Object.values(LEGAL_POLICIES_CONFIG)) {
    staticRouteSpecs.push({
      routePath: pol.path,
      title: pol.metaTitle,
      description: pol.metaDesc,
      canonical: `${SITE_URL}${pol.path}`,
      type: 'website',
      schema: {
        '@context': 'https://schema.org',
        '@type': 'WebPage',
        name: pol.metaTitle,
        description: pol.metaDesc,
        url: `${SITE_URL}${pol.path}`,
        publisher: {
          '@type': 'Organization',
          name: SITE_NAME,
          url: SITE_URL,
        },
      },
    });
  }

  // ── 2. Category & Subcategory Shop Landings ─────────────────────────────────
  const categoryRoutes = [
    { routePath: '/tienda/all', cat: 'all', sub: null },
    { routePath: '/tienda/velas', cat: 'velas', sub: null },
    { routePath: '/tienda/aromas', cat: 'aromas', sub: null },
    { routePath: '/tienda/accesorios', cat: 'accesorios', sub: null },
    { routePath: '/tienda/accesorios/jardin-zen', cat: 'accesorios', sub: 'jardin-zen' },
    { routePath: '/tienda/accesorios/cartas-rituales', cat: 'accesorios', sub: 'cartas-rituales' },
    { routePath: '/tienda/accesorios/vasijas', cat: 'accesorios', sub: 'vasijas' },
    { routePath: '/tienda/te', cat: 'te', sub: null },
  ];

  for (const item of categoryRoutes) {
    const catSeo = item.cat === 'all' ? SEO_DATA.catalogo : getCategorySEO(item.cat, item.sub);
    staticRouteSpecs.push({
      routePath: item.routePath,
      ...catSeo,
      schema: {
        '@context': 'https://schema.org',
        '@type': 'CollectionPage',
        name: catSeo.title,
        description: catSeo.description,
        url: catSeo.canonical,
        isPartOf: {
          '@type': 'WebSite',
          name: SITE_NAME,
          url: SITE_URL,
        },
      },
    });
  }

  let staticWritten = 0;
  await runInBatches(staticRouteSpecs, 80, async (spec) => {
    const semanticBody = buildMainBody(
      spec.title,
      spec.description,
      `<p><a href="/tienda">Tienda Sutra México</a> · <a href="/zonas">Zonas y Cobertura</a></p>`
    );
    const html = renderHtml({
      title: spec.title,
      description: spec.description,
      canonical: spec.canonical,
      robots: spec.robots || 'index, follow',
      ogType: spec.type || 'website',
      ogImage: spec.image || DEFAULT_OG_IMAGE,
      schema: spec.schema || null,
      rootFallbackHtml: spec.isHome ? '' : semanticBody,
      noscriptHtml: semanticBody,
    });
    if (await writeRouteHtmlAsync(spec.routePath, html)) {
      staticWritten += 1;
    }
  });

  // ── 3. Dynamic Product Pages (/producto/<slug>) ─────────────────────────────
  const mergedProducts = await loadMergedProducts();
  let productsWritten = 0;

  await runInBatches(mergedProducts, 80, async (product) => {
    const routeSlug = product.routeSlugOverride || product.slug || product._wixId || product.id;
    if (!routeSlug) return;
    const prodSeo = getProductSEO(product);
    const semanticBody = buildMainBody(
      product.name || prodSeo.title,
      prodSeo.description,
      `<p>Precio: ${escapeHtml(
        product.price || `$${Number(product.priceNum || 690).toLocaleString('es-MX')} MXN`
      )} · <a href="/tienda">Explorar catálogo Sutra México</a></p>`
    );

    // Embed lightweight product payload so ProductPage hydrates immediately on mount
    const lightProductPayload = {
      id: product.id || product._wixId || routeSlug,
      _wixId: product._wixId || product.id,
      sku: product.sku || '',
      slug: product.slug || routeSlug,
      wixSlug: product.wixSlug || product.slug || routeSlug,
      name: product.name,
      emotionalName: product.emotionalName || 'Ritual Sutra',
      category: product.category || 'velas',
      subcategory: product.subcategory || null,
      price: product.price || `$${Number(product.priceNum || 690).toLocaleString()} MXN`,
      priceNum: Number(product.priceNum || 690),
      shortDesc: product.shortDesc || prodSeo.description,
      description: product.description || prodSeo.description,
      img: prodSeo.image,
      stock: product.stock || { inStock: true, inventoryStatus: 'IN_STOCK' },
    };

    const html = renderHtml({
      title: prodSeo.title,
      description: prodSeo.description,
      canonical: prodSeo.canonical,
      robots: 'index, follow',
      ogType: prodSeo.type || 'product',
      ogImage: prodSeo.image,
      productMeta: prodSeo.productMeta,
      schema: prodSeo.schema,
      prerenderData: {
        kind: 'product',
        slug: routeSlug,
        product: lightProductPayload,
      },
      rootFallbackHtml: semanticBody,
      noscriptHtml: semanticBody,
    });

    if (await writeRouteHtmlAsync(`/producto/${routeSlug}`, html)) {
      productsWritten += 1;
    }
  });

  // ── 4. Dynamic Blog / Comunidad Posts (/comunidad/<slug> & /blog/<slug>) ────
  const blogArticles = await loadMergedBlogArticles();
  let blogWritten = 0;

  await runInBatches(blogArticles, 80, async (article) => {
    const blogSeo = getBlogPostSEO(article);
    const semanticBody = buildMainBody(
      article.title,
      blogSeo.description,
      `<p><a href="/comunidad">Comunidad Sutra México</a> · <a href="/tienda">Ver rituales en tienda</a></p>`
    );

    const html = renderHtml({
      title: blogSeo.title,
      description: blogSeo.description,
      canonical: blogSeo.canonical,
      robots: 'index, follow',
      ogType: blogSeo.type || 'article',
      ogImage: blogSeo.image,
      schema: blogSeo.schema,
      rootFallbackHtml: semanticBody,
      noscriptHtml: semanticBody,
    });

    if (await writeRouteHtmlAsync(`/comunidad/${article.id}`, html)) {
      blogWritten += 1;
    }
    if (await writeRouteHtmlAsync(`/blog/${article.id}`, html)) {
      blogWritten += 1;
    }
  });

  // ── 5. Programmatic SEO City Landings (/ciudades/<slug>) & Store Landings (/tiendas/<slug>) ──
  const [cityLandings, tiendaLandings] = await Promise.all([
    loadAllProgrammaticRows({
      label: 'ciudades',
      csvPath: CSV_LANDINGS_PATH,
      fallbackJsonPath: FALLBACK_LANDINGS_PATH,
      supabaseUrl,
      supabaseKey,
      tableName: landingsTable,
    }),
    loadAllProgrammaticRows({
      label: 'tiendas',
      csvPath: CSV_TIENDAS_PATH,
      fallbackJsonPath: FALLBACK_TIENDAS_PATH,
      supabaseUrl,
      supabaseKey,
      tableName: tiendasTable,
    }),
  ]);

  let ciudadesWritten = 0;
  await runInBatches(cityLandings, 80, async (landing) => {
    const canonical = `${SITE_URL}/ciudades/${landing.slug}`;
    const title = landing.tituloSeo || `${landing.tituloPagina || landing.titulo} | Sutra México`;
    const description = landing.metadescripcion || landing.excerpt;
    const h1 = landing.tituloPagina || landing.titulo || title;

    const schema = {
      '@context': 'https://schema.org',
      '@type': 'WebPage',
      name: title,
      description,
      url: canonical,
      about: {
        '@type': 'Thing',
        name: landing.fraseBusqueda || 'Velas de arena',
        description: landing.parrafoSeo || landing.excerpt,
      },
      spatialCoverage: {
        '@type': 'Place',
        name: landing.ciudad || landing.estado || 'México',
        address: {
          '@type': 'PostalAddress',
          addressLocality: landing.ciudad || 'Ciudad de México',
          addressRegion: landing.estado || 'México',
          addressCountry: 'MX',
        },
      },
      publisher: {
        '@type': 'Organization',
        name: SITE_NAME,
        url: SITE_URL,
      },
    };

    const extraHtml = `${
      landing.parrafoSeo ? `<p>${escapeHtml(landing.parrafoSeo)}</p>` : ''
    }<p><a href="/tienda">Explorar tienda Sutra México</a> · <a href="/zonas">Ver zonas de cobertura</a></p>`;
    const semanticBody = buildMainBody(h1, landing.excerpt || description, extraHtml);

    const html = renderHtml({
      title,
      description,
      canonical,
      robots: 'index, follow',
      ogType: 'website',
      ogImage: DEFAULT_OG_IMAGE,
      schema,
      prerenderData: {
        kind: 'ciudad',
        slug: landing.slug,
        landing,
      },
      rootFallbackHtml: semanticBody,
      noscriptHtml: semanticBody,
    });

    if (await writeRouteHtmlAsync(`/ciudades/${landing.slug}`, html)) {
      ciudadesWritten += 1;
    }
  });

  let tiendasWritten = 0;
  await runInBatches(tiendaLandings, 80, async (landing) => {
    const canonical = `${SITE_URL}/tiendas/${landing.slug}`;
    const title = landing.tituloSeo || `${landing.tituloPagina || landing.titulo} | Sutra México`;
    const description = landing.metadescripcion || landing.excerpt;
    const h1 = landing.tituloPagina || landing.titulo || title;

    const schema = {
      '@context': 'https://schema.org',
      '@type': 'Store',
      name: h1,
      description,
      url: canonical,
      telephone: '+52 55 1234 5678',
      priceRange: '$$',
      address: {
        '@type': 'PostalAddress',
        addressLocality: landing.ciudad || 'Ciudad de México',
        addressRegion: landing.estado || 'México',
        addressCountry: 'MX',
      },
      currenciesAccepted: 'MXN',
      paymentAccepted: 'Credit Card, Debit Card, MercadoPago, PayPal',
      openingHoursSpecification: [
        {
          '@type': 'OpeningHoursSpecification',
          dayOfWeek: [
            'Monday',
            'Tuesday',
            'Wednesday',
            'Thursday',
            'Friday',
            'Saturday',
            'Sunday',
          ],
          opens: '00:00',
          closes: '23:59',
        },
      ],
    };

    const extraHtml = `${
      landing.parrafoSeo ? `<p>${escapeHtml(landing.parrafoSeo)}</p>` : ''
    }<p><a href="/tienda">Comprar velas de arena Sutra México</a> · <a href="/zonas">Ver tiendas oficiales</a></p>`;
    const semanticBody = buildMainBody(h1, landing.excerpt || description, extraHtml);

    const html = renderHtml({
      title,
      description,
      canonical,
      robots: 'index, follow',
      ogType: 'website',
      ogImage: DEFAULT_OG_IMAGE,
      schema,
      prerenderData: {
        kind: 'tienda',
        slug: landing.slug,
        landing,
      },
      rootFallbackHtml: semanticBody,
      noscriptHtml: semanticBody,
    });

    if (await writeRouteHtmlAsync(`/tiendas/${landing.slug}`, html)) {
      tiendasWritten += 1;
    }
  });

  const elapsedSec = ((Date.now() - t0) / 1000).toFixed(2);
  const totalWritten =
    staticWritten + productsWritten + blogWritten + ciudadesWritten + tiendasWritten;

  console.log(
    `[prerender-seo] Done in ${elapsedSec}s! Generated ${totalWritten} static HTML files in dist/ (` +
      `${staticWritten} main/legal/category, ${productsWritten} products, ${blogWritten} blog/comunidad, ` +
      `${ciudadesWritten} /ciudades/*, ${tiendasWritten} /tiendas/*)`
  );
}

main().catch((err) => {
  console.error('[prerender-seo] Fatal error:', err);
  process.exit(1);
});
