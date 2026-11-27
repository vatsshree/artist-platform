'use client';

import { useState, useEffect } from 'react';
import { createProductApi } from '@/lib/api';
import { useAuth } from '@/context/AuthContext';
import { X, ShoppingBag, Tag, Clock, Layers, Package } from 'lucide-react';

interface ListProductModalProps {
  post: any;
  isOpen: boolean;
  onClose: () => void;
  onProductCreated: () => void;
}

export default function ListProductModal({
  post,
  isOpen,
  onClose,
  onProductCreated,
}: ListProductModalProps) {
  const { token } = useAuth();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [price, setPrice] = useState<number | ''>(1499);
  const [creationTime, setCreationTime] = useState('3-5 Days');
  const [stock, setStock] = useState<number>(5);
  const [category, setCategory] = useState('Custom Print');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (post) {
      setTitle(post.caption || 'Custom Artwork Product');
      setDescription(post.caption ? `High-res premium product of "${post.caption}"` : '');
      setPrice(1499);
      setCreationTime('3-5 Days');
      setStock(5);
      setCategory('Custom Print');
      setError(null);
    }
  }, [post, isOpen]);

  if (!isOpen || !post) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !price) return;
    setIsSubmitting(true);
    setError(null);

    try {
      await createProductApi(
        {
          title,
          description,
          price: Number(price),
          imageUrl: post.imageUrl,
          creationTime,
          stock: Number(stock),
          category,
        },
        token,
      );

      onProductCreated();
      onClose();
    } catch (err: any) {
      setError(err.message || 'Failed to add product');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-xs">
      <div className="w-full max-w-md bg-white border border-stone-200 rounded-sm p-6 shadow-xl space-y-4 text-[#3A1C0E]">
        
        {/* Header */}
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold tracking-tight text-[#3A1C0E] flex items-center gap-2">
            <ShoppingBag size={19} className="text-[#F26522]" />
            <span>Add to Products</span>
          </h2>
          <button
            onClick={onClose}
            className="w-7 h-7 rounded-sm bg-stone-100 text-stone-500 hover:text-[#3A1C0E] flex items-center justify-center text-xs font-bold cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>

        {error && (
          <div className="bg-orange-50 border border-orange-200 text-[#F26522] px-4 py-2 rounded-sm text-xs font-semibold">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3.5 max-h-[75vh] overflow-y-auto pr-1">
          
          {/* Pre-filled Artwork Preview */}
          <div className="flex items-center gap-3 p-2 bg-stone-50 border border-stone-200 rounded-sm">
            <img
              src={post.imageUrl}
              alt="Artwork Preview"
              className="w-16 h-16 object-cover rounded-sm border border-stone-200"
            />
            <div className="overflow-hidden">
              <span className="text-[10px] font-extrabold text-[#F26522] uppercase tracking-wider">
                Reusing Uploaded Artwork
              </span>
              <p className="text-xs font-semibold text-[#3A1C0E] truncate">
                {post.caption || 'Untitled Artwork'}
              </p>
            </div>
          </div>

          {/* Product Title */}
          <div>
            <label className="block text-xs font-semibold text-[#3A1C0E] mb-1">
              Product Listing Title <span className="text-[#F26522]">*</span>
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Cyberpunk Tokyo Canvas Print A3"
              className="w-full bg-stone-50 border border-stone-200 rounded-sm px-3.5 py-2 text-xs text-[#3A1C0E] placeholder-stone-400 focus:outline-none focus:ring-2 focus:ring-[#F26522] focus:bg-white transition"
            />
          </div>

          {/* Price & Stock Row */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#3A1C0E] mb-1 flex items-center gap-1">
                <Tag size={12} className="text-[#F26522]" />
                <span>Price (₹ / $) *</span>
              </label>
              <input
                type="number"
                required
                min={0}
                value={price}
                onChange={(e) => setPrice(e.target.value ? Number(e.target.value) : '')}
                placeholder="1499"
                className="w-full bg-stone-50 border border-stone-200 rounded-sm px-3.5 py-2 text-xs text-[#3A1C0E] focus:outline-none focus:ring-2 focus:ring-[#F26522] focus:bg-white transition"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#3A1C0E] mb-1 flex items-center gap-1">
                <Package size={12} className="text-[#F26522]" />
                <span>Stock Quantity *</span>
              </label>
              <input
                type="number"
                required
                min={1}
                value={stock}
                onChange={(e) => setStock(Number(e.target.value))}
                placeholder="5"
                className="w-full bg-stone-50 border border-stone-200 rounded-sm px-3.5 py-2 text-xs text-[#3A1C0E] focus:outline-none focus:ring-2 focus:ring-[#F26522] focus:bg-white transition"
              />
            </div>
          </div>

          {/* Creation / Processing Time & Category Row */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#3A1C0E] mb-1 flex items-center gap-1">
                <Clock size={12} className="text-[#F26522]" />
                <span>Creation Time</span>
              </label>
              <input
                type="text"
                value={creationTime}
                onChange={(e) => setCreationTime(e.target.value)}
                placeholder="e.g. 3-5 Days"
                className="w-full bg-stone-50 border border-stone-200 rounded-sm px-3.5 py-2 text-xs text-[#3A1C0E] focus:outline-none focus:ring-2 focus:ring-[#F26522] focus:bg-white transition"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#3A1C0E] mb-1 flex items-center gap-1">
                <Layers size={12} className="text-[#F26522]" />
                <span>Category</span>
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full bg-stone-50 border border-stone-200 rounded-sm px-3 py-2 text-xs text-[#3A1C0E] focus:outline-none focus:ring-2 focus:ring-[#F26522] focus:bg-white transition"
              >
                <option value="Custom Print">Custom Print</option>
                <option value="Digital Art">Digital Art</option>
                <option value="Commission">Commission</option>
              </select>
            </div>
          </div>

          {/* Description */}
          <div>
            <label className="block text-xs font-semibold text-[#3A1C0E] mb-1">
              Product Description & Sizing Notes
            </label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="e.g. Printed on 300GSM matte paper with museum quality ink."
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
              {isSubmitting ? 'Adding...' : 'Add to Products'}
            </button>
          </div>
        </form>

      </div>
    </div>
  );
}
