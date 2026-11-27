'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { getFollowersApi, getFollowingApi } from '@/lib/api';
import { X, Users, MapPin, UserCheck } from 'lucide-react';

interface FollowersModalProps {
  userId: string;
  initialTab?: 'followers' | 'following';
  isOpen: boolean;
  onClose: () => void;
}

export default function FollowersModal({
  userId,
  initialTab = 'followers',
  isOpen,
  onClose,
}: FollowersModalProps) {
  const [activeTab, setActiveTab] = useState<'followers' | 'following'>(initialTab);
  const [followers, setFollowers] = useState<any[]>([]);
  const [following, setFollowing] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  const fetchData = async () => {
    if (!userId || !isOpen) return;
    setIsLoading(true);
    try {
      if (activeTab === 'followers') {
        const data = await getFollowersApi(userId);
        setFollowers(data);
      } else {
        const data = await getFollowingApi(userId);
        setFollowing(data);
      }
    } catch (err) {
      console.error('Failed to load user connections', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, [userId, activeTab, isOpen]);

  if (!isOpen) return null;

  const currentList = activeTab === 'followers' ? followers : following;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-xs">
      <div className="w-full max-w-md bg-white border border-stone-200 rounded-sm shadow-xl overflow-hidden flex flex-col max-h-[80vh] text-[#3A1C0E]">
        
        {/* Header & Tabs */}
        <div className="p-4 border-b border-stone-100 bg-stone-50 flex items-center justify-between">
          <div className="flex gap-2">
            <button
              onClick={() => setActiveTab('followers')}
              className={`px-3 py-1.5 rounded-sm text-xs font-bold transition-all cursor-pointer ${
                activeTab === 'followers'
                  ? 'bg-[#F26522] text-white shadow-2xs'
                  : 'text-stone-600 hover:bg-stone-200'
              }`}
            >
              Followers ({followers.length})
            </button>
            <button
              onClick={() => setActiveTab('following')}
              className={`px-3 py-1.5 rounded-sm text-xs font-bold transition-all cursor-pointer ${
                activeTab === 'following'
                  ? 'bg-[#F26522] text-white shadow-2xs'
                  : 'text-stone-600 hover:bg-stone-200'
              }`}
            >
              Following ({following.length})
            </button>
          </div>

          <button
            onClick={onClose}
            className="w-7 h-7 rounded-sm bg-stone-200 text-stone-600 hover:text-[#3A1C0E] flex items-center justify-center text-xs font-bold cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>

        {/* User List */}
        <div className="flex-1 overflow-y-auto p-4 divide-y divide-stone-100">
          {isLoading ? (
            <div className="text-center py-12 text-stone-400 text-xs font-semibold">
              Loading network...
            </div>
          ) : currentList.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <Users size={32} className="mx-auto text-stone-300" />
              <p className="text-xs text-stone-500 font-semibold">
                No {activeTab} yet.
              </p>
            </div>
          ) : (
            currentList.map((u) => (
              <div key={u.id} className="py-3 flex items-center justify-between gap-3">
                <Link
                  href={`/profile?username=${encodeURIComponent(u.username)}`}
                  onClick={onClose}
                  className="flex items-center gap-3 group overflow-hidden"
                >
                  <div className="w-10 h-10 rounded-full bg-[#F26522] text-white font-bold flex items-center justify-center text-xs shadow-2xs overflow-hidden shrink-0">
                    {u.avatarUrl ? (
                      <img src={u.avatarUrl} alt={u.username} className="w-full h-full object-cover" />
                    ) : (
                      u.username.charAt(0).toUpperCase()
                    )}
                  </div>

                  <div className="overflow-hidden space-y-0.5">
                    <p className="text-xs font-bold text-[#3A1C0E] group-hover:text-[#F26522] transition-colors truncate">
                      @{u.username}
                    </p>
                    {u.location && (
                      <p className="text-[10px] text-stone-500 font-medium flex items-center gap-0.5">
                        <MapPin size={10} className="text-[#F26522]" />
                        <span className="truncate">{u.location}</span>
                      </p>
                    )}
                  </div>
                </Link>

                <Link
                  href={`/profile?username=${encodeURIComponent(u.username)}`}
                  onClick={onClose}
                  className="bg-stone-100 hover:bg-[#F26522] hover:text-white text-stone-700 text-[11px] font-bold px-3 py-1 rounded-sm border border-stone-200 transition-all shrink-0"
                >
                  View Profile
                </Link>
              </div>
            ))
          )}
        </div>

      </div>
    </div>
  );
}
