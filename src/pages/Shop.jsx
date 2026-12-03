import { useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { getProductDiscount } from '../lib/wixProducts';
import { storeCategories, allProducts } from '../data/shopData';
import { useWixProducts } from '../hooks/useWixProducts';
import SEO from '../components/SEO';
import { getCategorySEO, SEO_DATA } from '../data/seoConfig';
import './Shop.css';

function resolveFilterId(cat) {
  return cat === 'rituales' ? 'velas' : (cat || 'all');
}

export default function Shop({ onNavigate, initialCategory = 'all', initialSubcategory = null, onAddToCart }) {
  const { category: routeCat, subcategory: routeSub } = useParams();
  const navigate = useNavigate();

  const filter = resolveFilterId(routeCat || initialCategory);
  const subFilter = routeCat ? (routeSub || null) : (routeSub || initialSubcategory || null);
  const { products: wixProducts, loading: wixLoading } = useWixProducts();

  // Scroll to top when category parameters change
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [filter, subFilter]);

  const handleCategoryChange = (catId) => {
    const resolved = resolveFilterId(catId);
    if (resolved === 'all') {
      navigate('/tienda');
    } else {
      navigate(`/tienda/${resolved}`);
    }
  };

  const handleSubcategoryChange = (subId) => {
    if (!subId) {
      navigate('/tienda/accesorios');
    } else {
      navigate(`/tienda/accesorios/${subId}`);
    }
  };

  const handleProductClick = (product) => {
    if (product.category === 'suscripciones' || product.id?.includes('mystery')) {
      navigate('/mysterybox');
      return;
    }
    const slug = product.slug || product._wixId || product.id;
    if (onNavigate) onNavigate('product', product);
    navigate(`/producto/${slug}`);
  };

  // Dynamic catalog from Wix Stores: use authentic live products exclusively when connected, excluding hidden shop items
  const isLiveWixCatalog = Boolean(wixProducts && wixProducts.length > 0);
  const rawCatalog = isLiveWixCatalog ? wixProducts : allProducts;
  const catalog = rawCatalog.filter((p) => !p.hideFromShop);

  const matchesShopCategory = (product, catId, subId = null) => {
    const resolved = resolveFilterId(catId);
    if (resolved === 'all') return true;
    if (resolved === 'velas') {
      return isLiveWixCatalog ? Boolean(product.inRitualesCollection) : product.category === 'velas';
    }
    if (resolved === 'accesorios') {
      if (!subId) return product.category === 'accesorios';
      return product.category === 'accesorios' && product.subcategory === subId;
    }
    if (resolved === 'te' || resolved === 'tes') {
      return product.category === 'te' || product.category === 'tes';
    }
    return product.category === resolved;
  };

  // Filter products logic
  const filteredProducts = catalog.filter((product) => matchesShopCategory(product, filter, subFilter));

  const getCategoryCount = (catId) => {
    if (!catalog || catalog.length === 0) return 0;
    return catalog.filter((product) => matchesShopCategory(product, catId)).length;
  };

  const getCategoryTitle = () => {
    if (filter === 'all') return 'Todos los Productos';
    if (filter === 'velas') return 'Velas de Arena & Rituales';
    if (filter === 'aromas') return 'Esencias Aromáticas';
    if (filter === 'te' || filter === 'tes') return 'Té Rituales';
    if (filter === 'suscripciones') return 'Sutra Mystery Box · Suscripciones';
    if (filter === 'accesorios') {
      if (subFilter === 'jardin-zen') return 'Objetos Rituales · Jardín Zen';
      if (subFilter === 'cartas-rituales') return 'Objetos Rituales · Cartas de Rituales';
      if (subFilter === 'vasijas') return 'Objetos Rituales · Vasijas & Cerámica';
      return 'Objetos Rituales';
    }
    return 'La Colección';
  };

  const seoData = (routeCat === 'all')
    ? SEO_DATA.catalogo
    : (!routeCat ? SEO_DATA.tienda : getCategorySEO(filter, subFilter));

  return (
    <div className="shop-page fade-in">
      <SEO {...seoData} />
      <header className="shop-header">
        <span className="shop-tag">Tienda Sutra</span>
        <h1 className="shop-title">{getCategoryTitle()}</h1>
        <p className="shop-subtitle">
          Objetos y esencias creados para transformar momentos ordinarios en pausas extraordinarias.
        </p>
      </header>

      <div className="shop-layout">
        {/* Minimalist Sidebar Filters */}
        <aside className="shop-filters">
          <span className="filters-heading">Categorías</span>
          <ul className="filters-list">
            {storeCategories
              .filter((cat) => cat.id !== 'suscripciones' || wixLoading || getCategoryCount('suscripciones') > 0)
              .map((cat) => (
              <li key={cat.id} className="filter-item">
                <button
                  className={`filter-btn ${(filter === cat.id || ((cat.id === 'te' || cat.id === 'tes') && (filter === 'te' || filter === 'tes'))) ? 'active' : ''}`}
                  onClick={() => handleCategoryChange(cat.id)}
                >
                  <span className="filter-btn-label">{cat.label}</span>
                  {!wixLoading && catalog.length > 0 && (
                    <span className="filter-count-badge">({getCategoryCount(cat.id)})</span>
                  )}
                </button>

                {/* Subcategories for Accesorios */}
                {cat.id === 'accesorios' && filter === 'accesorios' && (
                  <ul className="subfilters-list">
                    <li>
                      <button
                        className={`subfilter-btn ${subFilter === null ? 'active' : ''}`}
                        onClick={() => handleSubcategoryChange(null)}
                      >
                        Todos los Objetos de Ritual
                      </button>
                    </li>
                    {cat.subcategories
                      .filter((sub) => catalog.some((p) => p.category === 'accesorios' && p.subcategory === sub.id))
                      .map((sub) => (
                        <li key={sub.id}>
                          <button
                            className={`subfilter-btn ${subFilter === sub.id ? 'active' : ''}`}
                            onClick={() => handleSubcategoryChange(sub.id)}
                          >
                            {sub.label}
                          </button>
                        </li>
                      ))}
                  </ul>
                )}
              </li>
            ))}
          </ul>
        </aside>

        {/* Product Grid */}
        <main className="shop-grid-area">
          <div className="shop-grid-header">
            <span className="products-count">
              {wixLoading ? (
                'Sincronizando santuario...'
              ) : (
                `Mostrando ${filteredProducts.length} ${filteredProducts.length === 1 ? 'producto' : 'productos'}`
              )}
            </span>
          </div>

          {wixLoading ? (
            <div className="shop-skeleton-grid">
              {[1, 2, 3, 4, 5, 6].map((i) => (
                <div key={i} className="shop-skeleton-card">
                  <div className="skeleton-img-box shimmer" />
                  <div className="skeleton-info">
                    <div className="skeleton-line skeleton-tag shimmer" />
                    <div className="skeleton-line skeleton-title shimmer" />
                    <div className="skeleton-line skeleton-desc shimmer" />
                    <div className="skeleton-line skeleton-price shimmer" />
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="shop-grid">
              {filteredProducts.map((product) => {
                const { hasDiscount, discountPct, originalPriceFormatted } =
                  getProductDiscount(product.priceNum, product.originalPriceNum);
                return (
                  <article
                    className="shop-item"
                    key={product._wixId || product.id}
                    onClick={() => handleProductClick(product)}
                  >
                    <div className="shop-item-img-wrap">
                      {product.tag && <span className="product-badge">{product.tag}</span>}
                      {hasDiscount && (
                        <span className="product-sale-badge">-{discountPct}%</span>
                      )}
                      <img
                        src={product.img || product.images?.[0]?.src || product.images?.[0]}
                        alt={product.name}
                        loading="lazy"
                        onError={(e) => {
                          e.target.src = '/assets/images/cera-blanca.jpg';
                        }}
                      />
                      <div className="shop-item-hover">
                        <button
                          className="btn-quick-view"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleProductClick(product);
                          }}
                        >
                          Ver Ritual
                        </button>
                        {onAddToCart && (
                          <button
                            className="btn-quick-add"
                            onClick={(e) => {
                              e.stopPropagation();
                              onAddToCart(product);
                            }}
                          >
                            + Añadir
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="shop-item-info">
                      <span className="shop-item-mood">{product.emotionalName || 'Ritual Sutra'}</span>
                      <h3 className="shop-item-title">{product.name}</h3>
                      <p className="shop-item-desc">{product.shortDesc || product.description}</p>
                      <div className="shop-item-bottom">
                        <div className="shop-item-price-group">
                          <span className="shop-item-price">
                            {product.price || `$${Number(product.priceNum || 0).toLocaleString()} MXN`}
                          </span>
                          {hasDiscount && (
                            <span className="shop-item-original-price">
                              {originalPriceFormatted}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          {!wixLoading && filteredProducts.length === 0 && (
            <div className="no-products">
              <p>No se encontraron productos en esta categoría.</p>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
