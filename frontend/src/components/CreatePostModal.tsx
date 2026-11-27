'use client';

import { useState } from 'react';
import { uploadImageApi, createPostApi } from '@/lib/api';
import { useAuth } from '@/context/AuthContext';
import { X, Upload, Image as ImageIcon, Info } from 'lucide-react';

interface CreatePostModalProps {
  isOpen: boolean;
  onClose: () => void;
  onPostCreated: () => void;
}

export default function CreatePostModal({
  isOpen,
  onClose,
  onPostCreated,
}: CreatePostModalProps) {
  const { token } = useAuth();
  const [caption, setCaption] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const selectedFile = e.target.files[0];
      setFile(selectedFile);
      setPreviewUrl(URL.createObjectURL(selectedFile));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !file) {
      setError('Please select an artwork file to upload.');
      return;
    }

    setIsSubmitting(true);
    setError(null);

    try {
      // 1. Upload file using Multer diskStorage
      const uploadRes = await uploadImageApi(file, token);
      const imageUrl = uploadRes.imageUrl;

      // 2. Save artwork post in database
      await createPostApi({ caption, imageUrl }, token);

      // Reset & close
      setCaption('');
      setFile(null);
      setPreviewUrl(null);
      onPostCreated();
      onClose();
    } catch (err: any) {
      setError(err.message || 'Failed to publish artwork');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-xs">
      <div className="w-full max-w-lg bg-white border border-stone-200 rounded-sm p-6 shadow-xl space-y-4 text-[#3A1C0E]">
        
        {/* Header */}
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold tracking-tight text-[#3A1C0E] flex items-center gap-2">
            <ImageIcon size={19} className="text-[#F26522]" />
            <span>Publish New Artwork</span>
          </h2>
          <button
            onClick={onClose}
            className="w-7 h-7 rounded-sm bg-stone-100 text-stone-500 hover:text-[#3A1C0E] flex items-center justify-center text-xs font-bold cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>

        {/* $0 Community Guidelines Warning Notice */}
        <div className="bg-orange-50/80 border border-orange-200 text-[#3A1C0E] p-3 rounded-sm text-xs flex items-start gap-2.5">
          <Info size={16} className="text-[#F26522] shrink-0 mt-0.5" />
          <p className="leading-relaxed font-medium">
            <strong className="font-bold text-[#F26522]">Artist Guidelines:</strong> Artist Arena is a dedicated community for digital art, traditional paintings, concept sketches, and designs. Non-artistic personal photos may be removed.
          </p>
        </div>

        {error && (
          <div className="bg-orange-50 border border-orange-200 text-[#F26522] px-4 py-2 rounded-sm text-xs font-semibold">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          
          {/* File Upload Drop Zone */}
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-[#3A1C0E]">
              Artwork Image File <span className="text-[#F26522]">*</span>
            </label>

            {previewUrl ? (
              <div className="relative h-48 w-full rounded-sm overflow-hidden border border-stone-200 bg-stone-900 flex items-center justify-center">
                <img
                  src={previewUrl}
                  alt="Preview"
                  className="max-h-full max-w-full object-contain"
                />
                <button
                  type="button"
                  onClick={() => {
                    setFile(null);
                    setPreviewUrl(null);
                  }}
                  className="absolute top-2 right-2 bg-stone-900/80 text-white p-1 rounded-sm text-xs hover:bg-stone-900 cursor-pointer"
                >
                  <X size={14} />
                </button>
              </div>
            ) : (
              <label className="flex flex-col items-center justify-center h-40 w-full border-2 border-dashed border-stone-300 rounded-sm bg-stone-50 hover:bg-orange-50/50 hover:border-[#F26522] transition-colors cursor-pointer text-center p-4">
                <Upload size={28} className="text-stone-400 mb-2" />
                <span className="text-xs font-semibold text-[#3A1C0E]">
                  Click to upload artwork image
                </span>
                <span className="text-[11px] text-stone-400 mt-1">
                  PNG, JPG, WEBP or GIF up to 10MB
                </span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleFileChange}
                  className="hidden"
                />
              </label>
            )}
          </div>

          {/* Caption Input */}
          <div>
            <label className="block text-xs font-semibold text-[#3A1C0E] mb-1">
              Artwork Title / Description
            </label>
            <textarea
              rows={3}
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              placeholder="Tell the community about your artwork, tools used, or inspiration..."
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
              disabled={isSubmitting || !file}
              className="bg-[#F26522] hover:bg-[#D85416] text-white font-semibold px-5 py-2 rounded-sm text-xs shadow-2xs transition-all disabled:opacity-50 flex items-center gap-1.5 cursor-pointer"
            >
              <Upload size={14} />
              <span>{isSubmitting ? 'Publishing...' : 'Publish Artwork'}</span>
            </button>
          </div>
        </form>

      </div>
    </div>
  );
}
