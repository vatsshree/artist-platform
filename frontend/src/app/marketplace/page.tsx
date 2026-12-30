'use client';

import { useState, useEffect, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import {
  getAllProductsApi,
  getUserInquiriesApi,
  updateInquiryStatusApi,
} from '@/lib/api';
import Sidebar from '@/components/Sidebar';
import TopHeader from '@/components/TopHeader';
import InquiryModal from '@/components/InquiryModal';
import ProductDetailModal from '@/components/ProductDetailModal';
import CreatePostModal from '@/components/CreatePostModal';
import AuthPromptModal from '@/components/AuthPromptModal';
import {
  ShoppingBag,
  MapPin,
  Clock,
  Package,
  Layers,
  CheckCircle2,
  Truck,
  CreditCard,
  XCircle,
  FileText,
  Info,
  Flame,
} from 'lucide-react';

function MarketplaceContent() {
  const { user, token } = useAuth();
  const searchParams = useSearchParams();
  const tabQuery = searchParams.get('tab');

  const [activeTab, setActiveTab] = useState<'catalog' | 'sales' | 'purchases'>('catalog');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [isLocalOnly, setIsLocalOnly] = useState(false);

  const [products, setProducts] = useState<any[]>([]);
  const [sales, setSales] = useState<any[]>([]);
  const [purchases, setPurchases] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');

  const [selectedProduct, setSelectedProduct] = useState<any | null>(null);
  const [detailProduct, setDetailProduct] = useState<any | null>(null);
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [isAuthPromptOpen, setIsAuthPromptOpen] = useState(false);

  // Shipping Modal State for Seller
  const [shippingModalInquiryId, setShippingModalInquiryId] = useState<string | null>(null);
  const [courierName, setCourierName] = useState('BlueDart');
  const [trackingNumber, setTrackingNumber] = useState('');

  useEffect(() => {
    if (tabQuery === 'sales') setActiveTab('sales');
    if (tabQuery === 'purchases') setActiveTab('purchases');
  }, [tabQuery]);

  const fetchCatalogData = async () => {
    setIsLoading(true);
    try {
      const locationQuery = isLocalOnly && user?.bio ? user.bio : isLocalOnly ? 'India' : undefined;
      const data = await getAllProductsApi(selectedCategory, locationQuery);
      setProducts(data);
    } catch (err) {
      console.error('Failed to load catalog products', err);
    } finally {
      setIsLoading(false);
    }
  };

  const fetchUserOrdersData = async () => {
    if (!token) return;
    try {
      const res = await getUserInquiriesApi(token);
      setSales(res.sales || []);
      setPurchases(res.purchases || []);
    } catch (err) {
      console.error('Failed to load orders', err);
    }
  };

  useEffect(() => {
    fetchCatalogData();
  }, [selectedCategory, isLocalOnly]);

  useEffect(() => {
    if (token) fetchUserOrdersData();
  }, [token, activeTab]);

  const handleBuyClick = (product: any) => {
    if (!user) {
      setIsAuthPromptOpen(true);
    } else {
      setSelectedProduct(product);
    }
  };

  const handleUpdateStatus = async (inquiryId: string, status: string, trackingData?: any) => {
    if (!token) return;
    try {
      await updateInquiryStatusApi(inquiryId, { status, ...trackingData }, token);
      fetchUserOrdersData();
      if (shippingModalInquiryId) {
        setShippingModalInquiryId(null);
        setTrackingNumber('');
      }
    } catch (err) {
      console.error('Failed to update status', err);
    }
  };

  const categories = ['All', 'Original Artwork', 'Digital Art', 'Commission'];

  return (
    <div className="min-h-screen bg-slate-100 flex text-[#3A1C0E]">

      {/* Left Sidebar */}
      <Sidebar onOpenCreatePost={() => setIsCreateModalOpen(true)} />

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        <TopHeader searchQuery={searchQuery} onSearchChange={setSearchQuery} />

        <main className="flex-1 p-4 md:p-6 pb-20 md:pb-6 max-w-7xl mx-auto w-full space-y-6">

          {/* Marketplace Title Header */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h1 className="text-xl font-bold tracking-tight text-[#3A1C0E] flex items-center gap-2">
                <ShoppingBag className="text-[#F26522]" size={22} />
                <span>Artwork Marketplace & Store</span>
              </h1>
              <p className="text-stone-500 text-xs mt-0.5 font-medium">
                Buy original artworks directly from independent artists with Cash on Delivery or 50/50 Split payment.
              </p>
            </div>
          </div>

          <div
            role="alert"
            className="rounded-sm border border-red-300 bg-red-50 px-4 py-3 text-xs font-medium leading-relaxed text-red-800">
            <strong className="font-bold">Demo Purpose Only:</strong> No live buying or selling is tested here due to real money transactions being involved. For now, major communication between buyer and seller happens via email. The platform is not responsible for any payment or delivery failure.
          </div>

          {/* Consolidated Marketplace Navigation Tabs */}
          <div className="flex items-center justify-between border-b border-stone-200 pb-px">
            <div className="flex gap-2">
              <button
                onClick={() => setActiveTab('catalog')}
                className={`flex items-center gap-2 px-5 py-3 text-xs font-bold transition-all border-b-2 cursor-pointer ${activeTab === 'catalog'
                  ? 'border-[#F26522] text-[#F26522] bg-white'
                  : 'border-transparent text-stone-500 hover:text-[#3A1C0E]'
                  }`}
              >
                <Layers size={16} />
                <span>Store Catalog ({products.length})</span>
              </button>

              {user && (
                <>
                  <button
                    onClick={() => setActiveTab('sales')}
                    className={`flex items-center gap-2 px-5 py-3 text-xs font-bold transition-all border-b-2 cursor-pointer ${activeTab === 'sales'
                      ? 'border-[#F26522] text-[#F26522] bg-white'
                      : 'border-transparent text-stone-500 hover:text-[#3A1C0E]'
                      }`}
                  >
                    <Package size={16} />
                    <span>My Sales & Inquiries ({sales.length})</span>
                  </button>

                  <button
                    onClick={() => setActiveTab('purchases')}
                    className={`flex items-center gap-2 px-5 py-3 text-xs font-bold transition-all border-b-2 cursor-pointer ${activeTab === 'purchases'
                      ? 'border-[#F26522] text-[#F26522] bg-white'
                      : 'border-transparent text-stone-500 hover:text-[#3A1C0E]'
                      }`}
                  >
                    <Truck size={16} />
                    <span>My Purchases & History ({purchases.length})</span>
                  </button>
                </>
              )}
            </div>
          </div>

          {/* TAB 1: Store Catalog (Tetrisly UI Cards!) */}
          {activeTab === 'catalog' && (
            <div className="space-y-6">

              {/* Category Tabs & Location Filter Bar */}
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white p-3 border border-stone-200 rounded-sm shadow-2xs">

                {/* Category Pills */}
                <div className="flex items-center gap-2 overflow-x-auto pb-1 md:pb-0">
                  {categories.map((cat) => (
                    <button
                      key={cat}
                      onClick={() => setSelectedCategory(cat)}
                      className={`px-3.5 py-1.5 rounded-sm text-xs font-semibold whitespace-nowrap transition-all cursor-pointer ${selectedCategory === cat
                        ? 'bg-[#F26522] text-white shadow-2xs'
                        : 'bg-stone-100 text-stone-600 hover:bg-stone-200'
                        }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>

                {/* Location Filter Toggle */}
                <button
                  onClick={() => setIsLocalOnly(!isLocalOnly)}
                  className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-sm text-xs font-bold transition-all border cursor-pointer ${isLocalOnly
                    ? 'bg-orange-50 text-[#F26522] border-[#F26522]'
                    : 'bg-stone-50 text-stone-600 border-stone-200 hover:bg-stone-100'
                    }`}
                >
                  <MapPin size={14} className="text-[#F26522]" />
                  <span>{isLocalOnly ? '📍 Showing Local Artists Near Me' : '🌐 Filter Local Artists Near Me'}</span>
                </button>

              </div>

              {/* Product Card Grid */}
              {isLoading ? (
                <div className="text-center py-20 text-stone-400 font-semibold text-xs">
                  Loading Marketplace Store Catalog...
                </div>
              ) : products.length === 0 ? (
                <div className="bg-white border border-stone-200 rounded-sm p-10 text-center space-y-3 max-w-md mx-auto shadow-2xs">
                  <ShoppingBag size={40} className="mx-auto text-stone-300" />
                  <h3 className="font-bold text-[#3A1C0E] text-sm">No products found</h3>
                  <p className="text-xs text-stone-500 font-medium">
                    No artworks currently listed matching your selected category or location.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-5">
                  {products.map((prod) => (
                    <article
                      key={prod.id}
                      onClick={() => setDetailProduct(prod)}
                      className="bg-white border border-stone-200 rounded-sm p-3.5 shadow-2xs hover:shadow-md transition-all duration-200 group flex flex-col justify-between space-y-3 text-[#3A1C0E] cursor-pointer"
                    >
                      <div className="bg-stone-900 rounded-none overflow-hidden h-[240px] w-full relative border border-stone-100">
                        <img
                          src={prod.imageUrl}
                          alt={prod.title}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        />
                        <div className="absolute top-2 right-2 bg-[#F26522] text-white text-xs font-black px-2.5 py-1 rounded-sm shadow-xs">
                          ₹{prod.price}
                        </div>

                        {/* Social Proof Badge (Total Orders / Sold) */}
                        {prod.ordersCount > 0 && (
                          <div className="absolute bottom-2 left-2 bg-slate-900/90 backdrop-blur-xs text-amber-400 text-[10px] font-black px-2 py-0.5 rounded-sm flex items-center gap-1">
                            <Flame size={12} className="fill-amber-400 text-amber-400" />
                            <span>{prod.ordersCount} Sold</span>
                          </div>
                        )}
                      </div>

                      <div className="space-y-2 flex-1 flex flex-col justify-between">
                        <div className="space-y-1">

                          <div className="flex items-center justify-between">
                            <span className="inline-flex items-center gap-1 text-[10px] font-extrabold text-stone-500 uppercase tracking-wider">
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-600" />
                              <span>{prod.category || 'Artwork'}</span>
                            </span>

                            {prod.seller?.location && (
                              <span className="text-[10px] text-stone-500 font-semibold flex items-center gap-0.5">
                                <MapPin size={10} className="text-[#F26522]" />
                                <span className="truncate max-w-[85px]">{prod.seller.location}</span>
                              </span>
                            )}
                          </div>

                          <h3 className="text-xs font-bold text-[#3A1C0E] line-clamp-2 leading-snug">
                            {prod.title}
                          </h3>

                          <div className="flex items-center justify-between text-[11px] text-stone-500 font-medium pt-0.5">
                            {prod.creationTime && (
                              <span className="flex items-center gap-1">
                                <Clock size={12} className="text-[#F26522]" />
                                <span>{prod.creationTime}</span>
                              </span>
                            )}
                            <span className="flex items-center gap-1 text-stone-600 font-bold">
                              <Package size={11} className="text-[#F26522]" />
                              <span>Stock: {prod.stock !== undefined ? prod.stock : 1}</span>
                            </span>
                          </div>
                        </div>

                        <div className="pt-2 border-t border-stone-100 flex items-center justify-between gap-2">
                          <Link
                            href={`/profile?username=${encodeURIComponent(prod.seller?.username || '')}`}
                            onClick={(e) => e.stopPropagation()}
                            className="text-[11px] font-semibold text-stone-600 hover:text-[#F26522] truncate max-w-[90px]"
                          >
                            @{prod.seller?.username || 'artist'}
                          </Link>

                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              handleBuyClick(prod);
                            }}
                            className="bg-[#F26522] hover:bg-[#D85416] text-white font-bold text-[11px] px-3.5 py-1.5 rounded-sm shadow-2xs flex items-center gap-1.5 transition-all cursor-pointer"
                          >
                            <ShoppingBag size={13} />
                            <span>Buy Artwork</span>
                          </button>
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TAB 2: My Sales & Inquiries (Seller View) */}
          {activeTab === 'sales' && (
            <div className="space-y-4">
              <h2 className="text-base font-bold text-[#3A1C0E] flex items-center gap-2">
                <Package size={18} className="text-[#F26522]" />
                <span>Incoming Artwork Orders & Sales Inquiries ({sales.length})</span>
              </h2>

              {sales.length === 0 ? (
                <div className="bg-white border border-stone-200 rounded-sm p-10 text-center space-y-2 max-w-md mx-auto shadow-2xs">
                  <Package size={36} className="mx-auto text-stone-300" />
                  <h4 className="font-bold text-sm text-[#3A1C0E]">No Incoming Orders Yet</h4>
                  <p className="text-xs text-stone-500">When buyers submit artwork orders on your products, they will appear here!</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {sales.map((order) => {
                    const title = order.product?.title || order.productTitle || 'Custom Artwork';
                    const price = order.product?.price || order.productPrice || 0;
                    const image = order.product?.imageUrl || order.productImageUrl || '/images/default_art.png';

                    return (
                      <div
                        key={order.id}
                        className="bg-white border border-stone-200 rounded-sm p-4 shadow-2xs flex flex-col md:flex-row md:items-center justify-between gap-4 text-[#3A1C0E]"
                      >
                        <div className="flex items-center gap-4">
                          <img
                            src={image}
                            alt="Product"
                            className="w-16 h-16 object-cover rounded-sm border border-stone-200 shrink-0"
                          />
                          <div className="space-y-1 text-xs">
                            <div className="flex items-center gap-2">
                              <span className="font-bold text-sm text-[#3A1C0E]">
                                {title}
                              </span>
                              <span className="bg-orange-50 text-[#F26522] px-2 py-0.5 rounded-sm font-extrabold text-[10px]">
                                ₹{price}
                              </span>
                              <span className="bg-stone-100 text-stone-600 px-2 py-0.5 rounded-sm font-bold text-[10px]">
                                {order.paymentMethod === 'SPLIT_50_50' ? '⚖️ 50/50 Split' : '🚚 Cash on Delivery (COD)'}
                              </span>
                              {!order.product && (
                                <span className="bg-stone-100 text-stone-400 px-2 py-0.5 rounded-sm font-medium text-[9px] uppercase">
                                  Unlisted from Shop
                                </span>
                              )}
                            </div>

                            <p className="text-stone-600 font-medium">
                              Buyer: <strong>@{order.buyer?.username}</strong> ({order.buyerEmail})
                            </p>

                            <p className="text-stone-500 font-medium flex items-center gap-1">
                              <MapPin size={12} className="text-[#F26522]" />
                              <span>Shipping Address: {order.shippingLocation}</span>
                            </p>

                            {order.extraRequirements && (
                              <p className="text-stone-700 bg-orange-50/50 p-2 rounded-sm border border-orange-100 flex items-start gap-1">
                                <FileText size={12} className="text-[#F26522] shrink-0 mt-0.5" />
                                <span><strong>Extra Notes:</strong> {order.extraRequirements}</span>
                              </p>
                            )}
                          </div>
                        </div>

                        {/* Status & Smart Seller Actions */}
                        <div className="flex flex-col items-end gap-2 shrink-0 border-t md:border-t-0 pt-3 md:pt-0 border-stone-100">
                          <span className="text-xs font-extrabold uppercase px-2.5 py-1 rounded-sm bg-stone-100 border border-stone-200">
                            Status: {order.status}
                          </span>

                          <div className="flex flex-wrap gap-2">
                            {/* 1. ACCEPT ORDER */}
                            {order.status === 'PENDING' && (
                              <button
                                onClick={() => handleUpdateStatus(order.id, 'ACCEPTED')}
                                className="bg-[#F26522] hover:bg-[#D85416] text-white font-bold text-xs px-3 py-1.5 rounded-sm shadow-2xs flex items-center gap-1 cursor-pointer"
                              >
                                <CheckCircle2 size={14} />
                                <span>Accept Order</span>
                              </button>
                            )}

                            {/* 2. FOR 50/50 SPLIT: CONFIRM DEPOSIT FIRST */}
                            {order.status === 'ACCEPTED' && order.paymentMethod === 'SPLIT_50_50' && (
                              <button
                                onClick={() => handleUpdateStatus(order.id, 'PAYMENT_RECEIVED')}
                                className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs px-3 py-1.5 rounded-sm shadow-2xs flex items-center gap-1 cursor-pointer"
                              >
                                <CreditCard size={14} />
                                <span>Confirm 50% Deposit Received</span>
                              </button>
                            )}

                            {/* 3. FOR COD OR AFTER 50/50 DEPOSIT: MARK SHIPPED */}
                            {((order.status === 'ACCEPTED' && order.paymentMethod === 'COD') ||
                              order.status === 'PAYMENT_RECEIVED') && (
                                <button
                                  onClick={() => setShippingModalInquiryId(order.id)}
                                  className="bg-[#F26522] hover:bg-[#D85416] text-white font-bold text-xs px-3 py-1.5 rounded-sm shadow-2xs flex items-center gap-1 cursor-pointer"
                                >
                                  <Truck size={14} />
                                  <span>Mark Shipped & Input Tracking</span>
                                </button>
                              )}

                            {/* 4. AFTER DELIVERED: SELLER CONFIRMS COD PAYMENT RECEIVED & COMPLETES ORDER */}
                            {order.status === 'DELIVERED' && (
                              <button
                                onClick={() => handleUpdateStatus(order.id, 'COMPLETED')}
                                className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs px-3.5 py-1.5 rounded-sm shadow-2xs flex items-center gap-1 cursor-pointer"
                              >
                                <CheckCircle2 size={14} />
                                <span>Confirm Payment Received & Complete Order</span>
                              </button>
                            )}

                            {/* CANCEL OPTION BEFORE SHIPPING */}
                            {order.status !== 'COMPLETED' && order.status !== 'CANCELLED' && order.status !== 'SHIPPED' && order.status !== 'DELIVERED' && (
                              <button
                                onClick={() => handleUpdateStatus(order.id, 'CANCELLED')}
                                className="bg-stone-100 hover:bg-stone-200 text-stone-600 font-semibold text-xs px-3 py-1.5 rounded-sm border border-stone-300 flex items-center gap-1 cursor-pointer"
                              >
                                <XCircle size={14} />
                                <span>Cancel</span>
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* TAB 3: My Purchases & History (Buyer View) */}
          {activeTab === 'purchases' && (
            <div className="space-y-4">
              <h2 className="text-base font-bold text-[#3A1C0E] flex items-center gap-2">
                <Truck size={18} className="text-[#F26522]" />
                <span>My Active Purchases & Order History ({purchases.length})</span>
              </h2>

              {purchases.length === 0 ? (
                <div className="bg-white border border-stone-200 rounded-sm p-10 text-center space-y-2 max-w-md mx-auto shadow-2xs">
                  <Truck size={36} className="mx-auto text-stone-300" />
                  <h4 className="font-bold text-sm text-[#3A1C0E]">No Purchases Yet</h4>
                  <p className="text-xs text-stone-500 font-medium">Go to the "Store Catalog" tab to browse custom artwork and buy!</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {purchases.map((order) => {
                    const title = order.product?.title || order.productTitle || 'Custom Artwork';
                    const price = order.product?.price || order.productPrice || 0;
                    const image = order.product?.imageUrl || order.productImageUrl || '/images/default_art.png';

                    return (
                      <div
                        key={order.id}
                        className="bg-white border border-stone-200 rounded-sm p-4 shadow-2xs flex flex-col md:flex-row md:items-center justify-between gap-4 text-[#3A1C0E]"
                      >
                        <div className="flex items-center gap-4">
                          <img
                            src={image}
                            alt="Product"
                            className="w-16 h-16 object-cover rounded-sm border border-stone-200 shrink-0"
                          />
                          <div className="space-y-1 text-xs">
                            <div className="flex items-center gap-2">
                              <span className="font-bold text-sm text-[#3A1C0E]">
                                {title}
                              </span>
                              <span className="bg-orange-50 text-[#F26522] px-2 py-0.5 rounded-sm font-extrabold text-[10px]">
                                ₹{price}
                              </span>
                              <span className="bg-stone-100 text-stone-600 px-2 py-0.5 rounded-sm font-bold text-[10px]">
                                {order.paymentMethod === 'SPLIT_50_50' ? '⚖️ 50/50 Split' : '🚚 Cash on Delivery (COD)'}
                              </span>
                            </div>

                            <p className="text-stone-600 font-medium">
                              Artist: <strong>@{order.seller?.username}</strong> ({order.seller?.location})
                            </p>

                            {order.courierName && (
                              <p className="text-emerald-700 font-bold flex items-center gap-1">
                                <Truck size={12} />
                                <span>Shipped via {order.courierName} (Tracking #{order.trackingNumber})</span>
                              </p>
                            )}
                          </div>
                        </div>

                        {/* Status Progress & Buyer Actions */}
                        <div className="flex flex-col items-end gap-2 shrink-0">
                          <span className={`text-xs font-extrabold uppercase px-2.5 py-1 rounded-sm border ${order.status === 'COMPLETED'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : 'bg-orange-50 text-[#F26522] border-orange-200'
                            }`}>
                            Status: {order.status}
                          </span>

                          <div className="flex flex-col items-end gap-1.5">
                            {/* STEP A: Buyer Marks Package Received at Doorstep -> Status becomes DELIVERED */}
                            {order.status === 'SHIPPED' && (
                              <>
                                <button
                                  onClick={() => handleUpdateStatus(order.id, 'DELIVERED')}
                                  className="bg-[#F26522] hover:bg-[#D85416] text-white font-bold text-xs px-4 py-1.5 rounded-sm shadow-2xs flex items-center gap-1 cursor-pointer"
                                >
                                  <CheckCircle2 size={14} />
                                  <span>Mark Received & Paid to Courier</span>
                                </button>
                                <span className="text-[10px] text-stone-500 font-medium flex items-center gap-1 italic">
                                  <Info size={11} className="text-stone-400" />
                                  <span>Orders cannot be cancelled after shipping.</span>
                                </span>
                              </>
                            )}

                            {/* STEP B: Package Delivered */}
                            {order.status === 'DELIVERED' && (
                              <span className="text-xs font-semibold text-emerald-700 bg-emerald-50 px-3 py-1 rounded-sm border border-emerald-200 flex items-center gap-1">
                                <CheckCircle2 size={14} />
                                <span>Artwork Delivered! Awaiting Seller Final Confirmation.</span>
                              </span>
                            )}

                            {/* Buyer Cancel Option Before Shipping */}
                            {(order.status === 'PENDING' || order.status === 'ACCEPTED') && (
                              <button
                                onClick={() => handleUpdateStatus(order.id, 'CANCELLED')}
                                className="bg-stone-100 hover:bg-stone-200 text-stone-600 font-semibold text-xs px-3 py-1.5 rounded-sm border border-stone-300 flex items-center gap-1 cursor-pointer"
                                title="Cancel your artwork order"
                              >
                                <XCircle size={14} />
                                <span>Cancel Order</span>
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

        </main>
      </div>

      {/* Modals */}
      <ProductDetailModal
        product={detailProduct}
        isOpen={!!detailProduct}
        onClose={() => setDetailProduct(null)}
        onBuyClick={handleBuyClick}
      />

      <InquiryModal
        product={selectedProduct}
        isOpen={!!selectedProduct}
        onClose={() => setSelectedProduct(null)}
        onInquirySubmitted={() => {
          fetchCatalogData();
          fetchUserOrdersData();
        }}
      />

      <CreatePostModal
        isOpen={isCreateModalOpen}
        onClose={() => setIsCreateModalOpen(false)}
        onPostCreated={fetchCatalogData}
      />

      <AuthPromptModal
        isOpen={isAuthPromptOpen}
        onClose={() => setIsAuthPromptOpen(false)}
        actionName="buy artwork products"
      />

      {/* Seller Mark Shipped Modal */}
      {shippingModalInquiryId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-xs">
          <div className="w-full max-w-sm bg-white border border-stone-200 rounded-sm p-6 shadow-xl space-y-4 text-[#3A1C0E]">
            <h3 className="text-sm font-bold text-[#3A1C0E] flex items-center gap-2">
              <Truck size={16} className="text-[#F26522]" />
              <span>Input Courier Tracking Information</span>
            </h3>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Courier Service Name</label>
                <input
                  type="text"
                  value={courierName}
                  onChange={(e) => setCourierName(e.target.value)}
                  placeholder="e.g. BlueDart, DHL, India Post"
                  className="w-full bg-stone-50 border border-stone-200 rounded-sm px-3 py-2 text-xs text-[#3A1C0E]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">Tracking Number / AWB</label>
                <input
                  type="text"
                  value={trackingNumber}
                  onChange={(e) => setTrackingNumber(e.target.value)}
                  placeholder="e.g. AW987654321"
                  className="w-full bg-stone-50 border border-stone-200 rounded-sm px-3 py-2 text-xs text-[#3A1C0E]"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                onClick={() => setShippingModalInquiryId(null)}
                className="px-3 py-1.5 rounded-sm border text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                onClick={() =>
                  handleUpdateStatus(shippingModalInquiryId, 'SHIPPED', {
                    courierName,
                    trackingNumber,
                  })
                }
                className="bg-[#F26522] hover:bg-[#D85416] text-white px-4 py-1.5 rounded-sm text-xs font-bold shadow-2xs"
              >
                Confirm Shipped
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}

export default function MarketplacePage() {
  return (
    <Suspense fallback={<div className="p-8 text-xs font-semibold text-[#3A1C0E]">Loading marketplace...</div>}>
      <MarketplaceContent />
    </Suspense>
  );
}
