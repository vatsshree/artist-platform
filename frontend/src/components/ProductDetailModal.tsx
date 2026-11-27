'use client';

import Link from 'next/link';
import { X, ShoppingBag, MapPin, Clock, Package, Flame, Trash2, Tag, ShieldCheck } from 'lucide-react';

interface ProductDetailModalProps {
  product: any;
  isOpen: boolean;
  onClose: () => void;
  onBuyClick?: (product: any) => void;
  onUnlistClick?: (productId: string) => void;
  isOwner?: boolean;
}

export default function ProductDetailModal({
  product,
  isOpen,
  onClose,
  onBuyClick,
  onUnlistClick,
  isOwner,
}: ProductDetailModalProps) {
  if (!isOpen || !product) return null;

  const ordersCount = product.ordersCount || 0;
  const stock = product.stock !== undefined ? product.stock : 1;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-xs">
      <div className="w-full max-w-md bg-white border border-stone-200 rounded-sm p-6 shadow-xl space-y-5 text-[#3A1C0E]">
        
        {/* Header: Category Badge, Title & Close */}
        <div className="flex items-start justify-between gap-3 border-b border-stone-100 pb-3">
          <div className="space-y-1">
            <span className="inline-flex items-center gap-1 text-[10px] font-extrabold text-[#F26522] uppercase tracking-wider bg-orange-50 px-2 py-0.5 rounded-sm border border-orange-200">
              <Tag size={10} />
              <span>{product.category || 'Artwork Product'}</span>
            </span>
            <h2 className="text-base font-bold text-[#3A1C0E] leading-snug">
              {product.title}
            </h2>
          </div>
          <button
            onClick={onClose}
            className="w-7 h-7 rounded-sm bg-stone-100 text-stone-500 hover:text-[#3A1C0E] flex items-center justify-center text-xs font-bold cursor-pointer shrink-0"
          >
            <X size={16} />
          </button>
        </div>

        {/* Compact Product Details & Metrics Grid */}
        <div className="space-y-4">
          
          {/* Seller / Artist Info */}
          <Link
            href={`/profile?username=${encodeURIComponent(product.seller?.username || '')}`}
            onClick={onClose}
            className="flex items-center justify-between bg-stone-50 p-3 rounded-sm border border-stone-200 hover:bg-stone-100 transition-colors"
          >
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-full bg-[#F26522] text-white font-bold flex items-center justify-center text-xs shadow-2xs overflow-hidden shrink-0">
                {product.seller?.avatarUrl ? (
                  <img src={product.seller.avatarUrl} alt={product.seller.username} className="w-full h-full object-cover" />
                ) : (
                  product.seller?.username ? product.seller.username.charAt(0).toUpperCase() : 'A'
                )}
              </div>
              <div>
                <p className="font-bold text-xs text-[#3A1C0E]">
                  @{product.seller?.username || 'artist'}
                </p>
                {product.seller?.location && (
                  <p className="text-[10px] text-stone-500 font-medium flex items-center gap-0.5">
                    <MapPin size={10} className="text-[#F26522]" />
                    <span>{product.seller.location}</span>
                  </p>
                )}
              </div>
            </div>

            <span className="text-sm font-extrabold text-[#F26522] bg-white px-2.5 py-1 rounded-sm border border-stone-200">
              ₹{product.price}
            </span>
          </Link>

          {/* Metrics Data Grid */}
          <div className="grid grid-cols-2 gap-3 text-xs font-semibold">
            
            {/* Total Sold / Orders Count */}
            <div className="bg-orange-50/70 p-3 rounded-sm border border-orange-200 space-y-0.5 text-[#F26522]">
              <div className="flex items-center gap-1 text-[10px] uppercase font-bold text-stone-500">
                <Flame size={12} className="fill-[#F26522] text-[#F26522]" />
                <span>Total Sold</span>
              </div>
              <p className="font-black text-sm">{ordersCount} Orders Placed</p>
            </div>

            {/* Available Stock */}
            <div className="bg-stone-50 p-3 rounded-sm border border-stone-200 space-y-0.5 text-[#3A1C0E]">
              <div className="flex items-center gap-1 text-[10px] uppercase font-bold text-stone-500">
                <Package size={12} className="text-[#F26522]" />
                <span>Available Stock</span>
              </div>
              <p className="font-black text-sm">
                {stock > 0 ? `${stock} Left` : <span className="text-red-600">Out of Stock</span>}
              </p>
            </div>

          </div>

          {/* Handling & Shipping Time */}
          {product.creationTime && (
            <div className="text-xs text-stone-600 font-medium flex items-center gap-2 bg-stone-50 p-2.5 rounded-sm border border-stone-200">
              <Clock size={14} className="text-[#F26522] shrink-0" />
              <span>Handling & Shipping: <strong>{product.creationTime}</strong></span>
            </div>
          )}

          {/* Description Text */}
          {product.description && (
            <div className="space-y-1">
              <span className="text-[10px] font-bold text-stone-400 uppercase tracking-wider">Product Description</span>
              <p className="text-xs text-stone-700 leading-relaxed font-medium bg-stone-50 p-3 rounded-sm border border-stone-200">
                {product.description}
              </p>
            </div>
          )}

        </div>

        {/* Footer Action Buttons */}
        <div className="pt-2 border-t border-stone-100 flex items-center justify-between gap-3">
          {onUnlistClick ? (
            <button
              onClick={() => {
                onUnlistClick(product.id);
                onClose();
              }}
              className="w-full bg-stone-100 hover:bg-red-50 text-stone-600 hover:text-red-600 font-semibold py-2.5 px-4 rounded-sm text-xs border border-stone-300 transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Trash2 size={15} />
              <span>Unlist Artwork from Shop</span>
            </button>
          ) : onBuyClick ? (
            <button
              onClick={() => {
                onBuyClick(product);
                onClose();
              }}
              disabled={stock <= 0}
              className="w-full bg-[#F26522] hover:bg-[#D85416] text-white font-bold py-2.5 px-4 rounded-sm text-xs shadow-2xs flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-50"
            >
              <ShoppingBag size={16} />
              <span>{stock > 0 ? 'Buy Artwork' : 'Out of Stock'}</span>
            </button>
          ) : null}
        </div>

      </div>
    </div>
  );
}
