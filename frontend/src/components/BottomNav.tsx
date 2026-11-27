'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';

interface BottomNavProps {
  onOpenCreatePost: () => void;
}

export default function BottomNav({ onOpenCreatePost }: BottomNavProps) {
  const pathname = usePathname();
  const { user } = useAuth();

  if (!user) return null;

  return (
    <nav className="fixed bottom-0 left-0 right-0 z-50 bg-white/90 backdrop-blur-lg border-t border-slate-200 shadow-2xl py-2 px-6">
      <div className="max-w-md mx-auto flex items-center justify-between">
        <Link
          href="/"
          className={`flex flex-col items-center gap-0.5 text-xs font-bold transition-colors ${
            pathname === '/' ? 'text-amber-500' : 'text-slate-500 hover:text-slate-900'
          }`}
        >
          <span className="text-xl">🏠</span>
          <span>Feed</span>
        </Link>

        <Link
          href="/marketplace"
          className={`flex flex-col items-center gap-0.5 text-xs font-bold transition-colors ${
            pathname === '/marketplace' ? 'text-amber-500' : 'text-slate-500 hover:text-slate-900'
          }`}
        >
          <span className="text-xl">🛒</span>
          <span>Shop</span>
        </Link>

        <button
          onClick={onOpenCreatePost}
          className="w-12 h-12 bg-amber-400 hover:bg-amber-300 text-black rounded-2xl flex items-center justify-center text-2xl font-black shadow-lg hover:scale-105 transition-all -mt-5 border-4 border-white cursor-pointer"
          title="Post New Artwork"
        >
          ➕
        </button>

        <Link
          href="/battles"
          className={`flex flex-col items-center gap-0.5 text-xs font-bold transition-colors ${
            pathname === '/battles' ? 'text-amber-500' : 'text-slate-500 hover:text-slate-900'
          }`}
        >
          <span className="text-xl">⚔️</span>
          <span>Battles</span>
        </Link>

        <Link
          href="/profile"
          className={`flex flex-col items-center gap-0.5 text-xs font-bold transition-colors ${
            pathname === '/profile' ? 'text-amber-500' : 'text-slate-500 hover:text-slate-900'
          }`}
        >
          <span className="text-xl">👤</span>
          <span>Profile</span>
        </Link>
      </div>
    </nav>
  );
}
