'use client';

import { useState, useEffect } from 'react';
import { createInquiryApi } from '@/lib/api';
import { useAuth } from '@/context/AuthContext';
import { X, ShoppingBag, MapPin, Mail, FileText, CheckCircle2, ShieldCheck, Package } from 'lucide-react';

interface InquiryModalProps {
  product: any;
  isOpen: boolean;
  onClose: () => void;
  onInquirySubmitted: () => void;
}

export default function InquiryModal({
  product,
  isOpen,
  onClose,
  onInquirySubmitted,
}: InquiryModalProps) {
  const { user, token } = useAuth();
  const [buyerEmail, setBuyerEmail] = useState('');
  const [shippingLocation, setShippingLocation] = useState('');
  const [extraRequirements, setExtraRequirements] = useState('');
  const [paymentMethod, setPaymentMethod] = useState('COD');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (user) {
      setBuyerEmail(user.email || '');
    }
    setShippingLocation('');
    setExtraRequirements('');
    setPaymentMethod('COD');
    setIsSuccess(false);
    setError(null);
  }, [user, product, isOpen]);

  if (!isOpen || !product) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setIsSubmitting(true);
    setError(null);

    try {
      await createInquiryApi(
        product.id,
        {
          buyerEmail,
          shippingLocation,
          extraRequirements,
          paymentMethod,
        },
        token,
      );

      setIsSuccess(true);
      setTimeout(() => {
        onInquirySubmitted();
        onClose();
      }, 2000);
    } catch (err: any) {
      setError(err.message || 'Failed to submit order');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-xs">
      <div className="w-full max-w-lg bg-white border border-stone-200 rounded-sm p-6 shadow-xl space-y-4 text-[#3A1C0E]">
        
        {/* Header */}
        <div className="flex items-center justify-between border-b border-stone-100 pb-3">
          <h2 className="text-lg font-bold tracking-tight text-[#3A1C0E] flex items-center gap-2">
            <ShoppingBag size={19} className="text-[#F26522]" />
            <span>Order Artwork</span>
          </h2>
          <button
            onClick={onClose}
            className="w-7 h-7 rounded-sm bg-stone-100 text-stone-500 hover:text-[#3A1C0E] flex items-center justify-center text-xs font-bold cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>

        {isSuccess ? (
          <div className="py-8 text-center space-y-3">
            <CheckCircle2 size={48} className="mx-auto text-emerald-600 animate-bounce" />
            <h3 className="text-lg font-bold text-[#3A1C0E]">Order Submitted Successfully!</h3>
            <p className="text-xs text-stone-600 max-w-xs mx-auto">
              Artist <strong className="text-[#F26522]">@{product.seller?.username}</strong> has been notified via Bell 🔔 to review your shipping details.
            </p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4 max-h-[75vh] overflow-y-auto pr-1">
            
            {/* Product Summary Header */}
            <div className="flex items-center gap-3.5 p-3 bg-stone-50 border border-stone-200 rounded-sm">
              <img
                src={product.imageUrl}
                alt={product.title}
                className="w-16 h-16 object-cover rounded-sm border border-stone-200 shrink-0"
              />
              <div className="overflow-hidden space-y-0.5">
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-black text-[#F26522] uppercase tracking-wider">
                    {product.category || 'Artwork'}
                  </span>
                  {product.seller?.location && (
                    <span className="text-[10px] text-stone-500 font-semibold flex items-center gap-0.5">
                      <MapPin size={10} className="text-[#F26522]" />
                      <span>{product.seller.location}</span>
                    </span>
                  )}
                </div>
                <h3 className="text-xs font-bold text-[#3A1C0E] truncate">
                  {product.title}
                </h3>
                <div className="flex items-center gap-3 text-xs font-extrabold text-[#F26522]">
                  <span>Price: ₹{product.price}</span>
                  <span className="text-stone-500 font-semibold text-[11px] flex items-center gap-0.5">
                    <Package size={11} className="text-[#F26522]" />
                    <span>Stock: {product.stock !== undefined ? product.stock : 1} Available</span>
                  </span>
                </div>
              </div>
            </div>

            {error && (
              <div className="bg-orange-50 border border-orange-200 text-[#F26522] px-4 py-2 rounded-sm text-xs font-semibold">
                {error}
              </div>
            )}

            {/* Buyer Contact Email */}
            <div>
              <label className="block text-xs font-semibold text-[#3A1C0E] mb-1 flex items-center gap-1">
                <Mail size={12} className="text-[#F26522]" />
                <span>Buyer Contact Email *</span>
              </label>
              <input
                type="email"
                required
                value={buyerEmail}
                onChange={(e) => setBuyerEmail(e.target.value)}
                placeholder="your.email@example.com"
                className="w-full bg-stone-50 border border-stone-200 rounded-sm px-3.5 py-2 text-xs text-[#3A1C0E] placeholder-stone-400 focus:outline-none focus:ring-2 focus:ring-[#F26522] focus:bg-white transition"
              />
            </div>

            {/* Shipping Location / Address */}
            <div>
              <label className="block text-xs font-semibold text-[#3A1C0E] mb-1 flex items-center gap-1">
                <MapPin size={12} className="text-[#F26522]" />
                <span>Shipping Address & City *</span>
              </label>
              <input
                type="text"
                required
                value={shippingLocation}
                onChange={(e) => setShippingLocation(e.target.value)}
                placeholder="e.g. Flat 402, Bandra West, Mumbai, Maharashtra"
                className="w-full bg-stone-50 border border-stone-200 rounded-sm px-3.5 py-2 text-xs text-[#3A1C0E] placeholder-stone-400 focus:outline-none focus:ring-2 focus:ring-[#F26522] focus:bg-white transition"
              />
            </div>

            {/* Payment Method Preference (COD vs 50/50 Split) */}
            <div>
              <label className="block text-xs font-semibold text-[#3A1C0E] mb-1.5 flex items-center gap-1">
                <ShieldCheck size={12} className="text-[#F26522]" />
                <span>Payment Method Preference *</span>
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label
                  onClick={() => setPaymentMethod('COD')}
                  className={`p-3 border rounded-sm cursor-pointer transition-all flex flex-col justify-between ${
                    paymentMethod === 'COD'
                      ? 'border-[#F26522] bg-orange-50/60 ring-1 ring-[#F26522]'
                      : 'border-stone-200 bg-stone-50 hover:bg-stone-100'
                  }`}
                >
                  <span className="text-xs font-bold text-[#3A1C0E]">🚚 Cash on Delivery</span>
                  <span className="text-[10px] text-stone-500 mt-1">Pay 100% upon receiving artwork</span>
                </label>

                <label
                  onClick={() => setPaymentMethod('SPLIT_50_50')}
                  className={`p-3 border rounded-sm cursor-pointer transition-all flex flex-col justify-between ${
                    paymentMethod === 'SPLIT_50_50'
                      ? 'border-[#F26522] bg-orange-50/60 ring-1 ring-[#F26522]'
                      : 'border-stone-200 bg-stone-50 hover:bg-stone-100'
                  }`}
                >
                  <span className="text-xs font-bold text-[#3A1C0E]">⚖️ 50/50 Split</span>
                  <span className="text-[10px] text-stone-500 mt-1">50% Advance + 50% Delivery</span>
                </label>
              </div>
            </div>

            {/* Extra Custom Requirements / Notes */}
            <div>
              <label className="block text-xs font-semibold text-[#3A1C0E] mb-1 flex items-center gap-1">
                <FileText size={12} className="text-[#F26522]" />
                <span>Extra Requirements & Sizing Notes</span>
              </label>
              <textarea
                rows={3}
                value={extraRequirements}
                onChange={(e) => setExtraRequirements(e.target.value)}
                placeholder="e.g. Canvas size preferences, framing choices, or delivery instructions..."
                className="w-full bg-stone-50 border border-stone-200 rounded-sm px-3.5 py-2 text-xs text-[#3A1C0E] placeholder-stone-400 focus:outline-none focus:ring-2 focus:ring-[#F26522] focus:bg-white transition resize-none"
              />
            </div>

            {/* Submit Actions */}
            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-sm border border-stone-200 text-stone-600 font-semibold text-xs hover:bg-stone-100 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isSubmitting}
                className="bg-[#F26522] hover:bg-[#D85416] text-white font-semibold px-5 py-2 rounded-sm text-xs shadow-2xs transition-all disabled:opacity-50 cursor-pointer"
              >
                {isSubmitting ? 'Sending...' : 'Confirm Order'}
              </button>
            </div>
          </form>
        )}

      </div>
    </div>
  );
}
