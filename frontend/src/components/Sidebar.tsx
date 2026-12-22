'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import {
  House,
  ShoppingBag,
  Swords,
  UserRound,
  PlusSquare,
  type LucideIcon,
} from 'lucide-react';
import { arenaBattlesUrl } from '@/lib/arena-url';

interface SidebarProps {
  onOpenCreatePost: () => void;
}

export default function Sidebar({ onOpenCreatePost }: SidebarProps) {
  const pathname = usePathname();
  const { user } = useAuth();

  if (!user) return null;

  const navItems: {
    name: string;
    href: string;
    icon: LucideIcon;
    external?: boolean;
  }[] = [
    { name: 'Home', href: '/', icon: House },
    { name: 'Shop', href: '/marketplace', icon: ShoppingBag },
    { name: 'Battles ↗', href: arenaBattlesUrl, icon: Swords, external: true },
    { name: 'Profile', href: '/profile', icon: UserRound },
  ];

  return (
    <>
      {/* Desktop Left Sidebar (Visible on md: flex) */}
      <aside className="w-64 bg-white border-r border-stone-200 min-h-screen p-5 flex-col justify-between hidden md:flex sticky top-0 h-screen text-[#3A1C0E]">
        
        {/* Top Section: Nav Logo & Links */}
        <div className="space-y-4">
          
          {/* Brand Logo */}
          <Link href="/" className="flex justify-center w-full py-3">
            <img
              src="/images/nav_bar_logo.png"
              alt="Artist Arena Logo"
              className="w-[210px] h-auto max-w-full object-contain"
            />
          </Link>

          {/* Navigation Items */}
          <nav className="space-y-1">
            {navItems.map((item) => {
              const isActive = pathname === item.href;
              const Icon = item.icon;
              const className = `flex items-center gap-3.5 px-4 py-2.5 rounded-sm font-semibold text-sm transition-all ${
                isActive
                  ? 'bg-orange-50/80 text-[#F26522] border-l-3 border-l-[#F26522] border-y border-r border-orange-200/80 shadow-2xs'
                  : 'text-[#3A1C0E] hover:bg-stone-50 hover:text-[#F26522] border-l-3 border-l-transparent'
              }`;
              const content = (
                <>
                  <Icon size={19} className={isActive ? 'text-[#F26522]' : 'text-[#3A1C0E] group-hover:text-[#F26522]'} />
                  <span>{item.name}</span>
                </>
              );
              return item.external ? (
                <a
                  key={item.name}
                  href={item.href}
                  className={className}
                >
                  {content}
                </a>
              ) : (
                <Link
                  key={item.name}
                  href={item.href}
                  className={className}
                >
                  {content}
                </Link>
              );
            })}
          </nav>

          {/* Create Post Action Button */}
          <div className="pt-2">
            <button
              onClick={onOpenCreatePost}
              className="w-full bg-[#F26522] hover:bg-[#D85416] text-white font-semibold py-3 px-4 rounded-sm text-sm shadow-xs transition-all flex items-center justify-center gap-2 cursor-pointer"
            >
              <PlusSquare size={19} />
              <span>Post Artwork</span>
            </button>
          </div>

        </div>

        {/* Bottom User Info Badge */}
        <div className="pt-4 border-t border-stone-200 flex items-center gap-3">
          <div className="w-9 h-9 rounded-full bg-[#F26522] text-white font-bold flex items-center justify-center text-xs shadow-2xs overflow-hidden shrink-0">
            {user.avatarUrl ? (
              <img src={user.avatarUrl} alt={user.username} className="w-full h-full object-cover" />
            ) : (
              user.username ? user.username.charAt(0).toUpperCase() : 'A'
            )}
          </div>
          <div className="overflow-hidden">
            <p className="font-semibold text-xs text-[#3A1C0E] truncate">@{user.username}</p>
            <p className="text-[10px] text-stone-400 truncate">{user.email}</p>
          </div>
        </div>

      </aside>

      {/* Mobile Bottom Navigation Bar (Visible on mobile screens < md) */}
      <div className="md:hidden fixed bottom-0 left-0 right-0 z-50 bg-white border-t border-stone-200 shadow-lg px-2 py-1.5 flex items-center justify-around text-[#3A1C0E]">
        <Link
          href="/"
          className={`flex flex-col items-center gap-0.5 p-1.5 text-[10px] font-bold ${
            pathname === '/' ? 'text-[#F26522]' : 'text-stone-500'
          }`}
        >
          <House size={20} />
          <span>Home</span>
        </Link>

        <Link
          href="/marketplace"
          className={`flex flex-col items-center gap-0.5 p-1.5 text-[10px] font-bold ${
            pathname === '/marketplace' ? 'text-[#F26522]' : 'text-stone-500'
          }`}
        >
          <ShoppingBag size={20} />
          <span>Shop</span>
        </Link>

        {/* Center + Post Button */}
        <button
          onClick={onOpenCreatePost}
          className="bg-[#F26522] text-white p-2.5 rounded-full shadow-md hover:bg-[#D85416] transition-all -mt-4 cursor-pointer"
          title="Post Artwork"
        >
          <PlusSquare size={20} />
        </button>

        <a
          href={arenaBattlesUrl}
          className="flex flex-col items-center gap-0.5 p-1 text-[9px] font-bold text-stone-500"
        >
          <Swords size={19} />
          <span>Battles</span>
        </a>

        <Link
          href="/profile"
          className={`flex flex-col items-center gap-0.5 p-1.5 text-[10px] font-bold ${
            pathname === '/profile' ? 'text-[#F26522]' : 'text-stone-500'
          }`}
        >
          <UserRound size={20} />
          <span>Profile</span>
        </Link>
      </div>
    </>
  );
}
