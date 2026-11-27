'use client';

import { useState, useEffect } from 'react';
import { updateProfileApi, uploadProfileImageApi } from '@/lib/api';
import { useAuth } from '@/context/AuthContext';
import { X, Edit3, MapPin, Upload } from 'lucide-react';

interface EditProfileModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentProfile: any;
  onProfileUpdated: () => void;
}

export default function EditProfileModal({
  isOpen,
  onClose,
  currentProfile,
  onProfileUpdated,
}: EditProfileModalProps) {
  const { token } = useAuth();
  const [bio, setBio] = useState('');
  const [location, setLocation] = useState('');
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);
  const [bannerFile, setBannerFile] = useState<File | null>(null);
  const [bannerPreview, setBannerPreview] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (currentProfile) {
      setBio(currentProfile.bio || '');
      setLocation(currentProfile.location || '');
      setAvatarPreview(currentProfile.avatarUrl || null);
      setBannerPreview(currentProfile.bannerUrl || null);
      setAvatarFile(null);
      setBannerFile(null);
      setError(null);
    }
  }, [currentProfile, isOpen]);

  if (!isOpen || !currentProfile) return null;

  const handleAvatarChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      setAvatarFile(file);
      setAvatarPreview(URL.createObjectURL(file));
    }
  };

  const handleBannerChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      setBannerFile(file);
      setBannerPreview(URL.createObjectURL(file));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token) return;
    setIsSubmitting(true);
    setError(null);

    try {
      let finalAvatarUrl = currentProfile.avatarUrl;
      let finalBannerUrl = currentProfile.bannerUrl;

      // Upload avatar file if selected
      if (avatarFile) {
        const uploadRes = await uploadProfileImageApi(avatarFile, token);
        finalAvatarUrl = uploadRes.imageUrl;
      }

      // Upload banner file if selected
      if (bannerFile) {
        const uploadRes = await uploadProfileImageApi(bannerFile, token);
        finalBannerUrl = uploadRes.imageUrl;
      }

      await updateProfileApi(
        {
          bio,
          location,
          avatarUrl: finalAvatarUrl,
          bannerUrl: finalBannerUrl,
        },
        token,
      );

      onProfileUpdated();
      onClose();
    } catch (err: any) {
      setError(err.message || 'Failed to update profile');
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
            <Edit3 size={18} className="text-[#F26522]" />
            <span>Edit Artist Profile</span>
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

        <form onSubmit={handleSubmit} className="space-y-4 max-h-[75vh] overflow-y-auto pr-1">
          
          {/* Avatar Picture File Selector */}
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-[#3A1C0E]">
              Profile Avatar Picture
            </label>
            <div className="flex items-center gap-4">
              <div className="w-16 h-16 rounded-full bg-[#F26522] text-white flex items-center justify-center text-xl font-bold overflow-hidden shrink-0 border-2 border-stone-200">
                {avatarPreview ? (
                  <img src={avatarPreview} alt="Avatar Preview" className="w-full h-full object-cover" />
                ) : (
                  currentProfile.username?.charAt(0).toUpperCase()
                )}
              </div>
              <input
                type="file"
                accept="image/*"
                onChange={handleAvatarChange}
                className="w-full bg-stone-50 border border-stone-200 rounded-sm px-3 py-1.5 text-xs text-[#3A1C0E] file:mr-3 file:py-1 file:px-3 file:rounded-sm file:border-0 file:text-xs file:font-semibold file:bg-[#F26522] file:text-white hover:file:bg-[#D85416] cursor-pointer"
              />
            </div>
          </div>

          {/* Banner Header Image File Selector */}
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-[#3A1C0E]">
              Header Banner Image
            </label>
            {bannerPreview && (
              <div className="h-20 w-full rounded-sm overflow-hidden border border-stone-200 bg-stone-100 mb-2">
                <img src={bannerPreview} alt="Banner Preview" className="w-full h-full object-cover" />
              </div>
            )}
            <input
              type="file"
              accept="image/*"
              onChange={handleBannerChange}
              className="w-full bg-stone-50 border border-stone-200 rounded-sm px-3 py-1.5 text-xs text-[#3A1C0E] file:mr-3 file:py-1 file:px-3 file:rounded-sm file:border-0 file:text-xs file:font-semibold file:bg-[#F26522] file:text-white hover:file:bg-[#D85416] cursor-pointer"
            />
          </div>

          {/* Location Input */}
          <div>
            <label className="block text-xs font-semibold text-[#3A1C0E] mb-1 flex items-center gap-1">
              <MapPin size={12} className="text-[#F26522]" />
              <span>Artist Location (City, Country)</span>
            </label>
            <input
              type="text"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="e.g. Mumbai, India or Tokyo, Japan"
              className="w-full bg-stone-50 border border-stone-200 rounded-sm px-3.5 py-2 text-xs text-[#3A1C0E] placeholder-stone-400 focus:outline-none focus:ring-2 focus:ring-[#F26522] focus:bg-white transition"
            />
          </div>

          {/* Bio Input */}
          <div>
            <label className="block text-xs font-semibold text-[#3A1C0E] mb-1">
              Artist Bio / Description
            </label>
            <textarea
              rows={3}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="Write a brief description about your artistic style, tools, and background..."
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
              className="bg-[#F26522] hover:bg-[#D85416] text-white font-semibold px-5 py-2 rounded-sm text-xs shadow-2xs transition-all disabled:opacity-50 flex items-center gap-1.5 cursor-pointer"
            >
              <Upload size={14} />
              <span>{isSubmitting ? 'Saving...' : 'Save Profile Changes'}</span>
            </button>
          </div>
        </form>

      </div>
    </div>
  );
}
