'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { useAuth } from '@/context/AuthContext';
import {
  getNotificationsApi,
  markNotificationReadApi,
  markAllNotificationsReadApi,
  clearAllNotificationsApi,
} from '@/lib/api';
import { Search, Bell, LogOut, Check, CheckCheck, Trash2, LogIn, UserPlus } from 'lucide-react';

interface TopHeaderProps {
  searchQuery: string;
  onSearchChange: (query: string) => void;
}

function getInternalNotificationTarget(targetUrl: unknown): string | null {
  if (
    typeof targetUrl !== 'string' ||
    !targetUrl.startsWith('/') ||
    targetUrl.startsWith('//') ||
    targetUrl.startsWith('/\\')
  ) {
    return null;
  }
  return targetUrl;
}

export default function TopHeader({ searchQuery, onSearchChange }: TopHeaderProps) {
  const { user, token, logout } = useAuth();
  const [notifications, setNotifications] = useState<any[]>([]);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);

  const fetchNotifications = async () => {
    if (!token) return;
    try {
      const data = await getNotificationsApi(token);
      setNotifications(data);
      const unread = data.filter((n: any) => !n.isRead).length;
      setUnreadCount(unread);
    } catch (err) {
      console.error('Failed to fetch notifications', err);
    }
  };

  useEffect(() => {
    fetchNotifications();
  }, [token]);

  const handleMarkRead = async (id: string) => {
    if (!token) return;
    try {
      await markNotificationReadApi(id, token);
      setNotifications(notifications.map((n) => (n.id === id ? { ...n, isRead: true } : n)));
      setUnreadCount(Math.max(0, unreadCount - 1));
    } catch (err) {
      console.error('Failed to mark read', err);
    }
  };

  const handleMarkAllRead = async () => {
    if (!token) return;
    try {
      await markAllNotificationsReadApi(token);
      setNotifications(notifications.map((n) => ({ ...n, isRead: true })));
      setUnreadCount(0);
    } catch (err) {
      console.error('Failed to mark all read', err);
    }
  };

  const handleClearAll = async () => {
    if (!token) return;
    try {
      await clearAllNotificationsApi(token);
      setNotifications([]);
      setUnreadCount(0);
    } catch (err) {
      console.error('Failed to clear notifications', err);
    }
  };

  const handleLogout = () => {
    logout();
    window.location.href = '/';
  };

  return (
    <header className="sticky top-0 z-40 bg-white border-b border-stone-200 py-3 px-6 shadow-2xs text-[#3A1C0E]">
      <div className="max-w-7xl mx-auto flex items-center justify-between gap-6 relative">
        
        {/* Mobile Logo View */}
        <div className="md:hidden flex items-center">
          <img
            src="/images/nav_bar_logo.png"
            alt="Artist Arena"
            className="h-10 w-auto object-contain"
          />
        </div>

        {/* Clean Rectangular Search Bar */}
        <div className="flex-1 max-w-md relative">
          <Search size={18} className="absolute left-3.5 top-2.5 text-[#F26522]" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search artwork, artists, tags..."
            className="w-full bg-orange-50/40 border border-orange-200 rounded-sm pl-10 pr-4 py-2 text-xs font-semibold text-[#3A1C0E] placeholder-[#3A1C0E]/60 focus:outline-none focus:ring-2 focus:ring-[#F26522] focus:bg-white transition"
          />
        </div>

        {/* Brand Slogan */}
        <div className="hidden lg:block whitespace-nowrap text-xs md:text-sm font-bold tracking-wider text-[#3A1C0E]/90 uppercase">
          WHERE ARTISTS <span className="text-[#F26522] font-black">CREATE</span>, <span className="text-[#F26522] font-black">CONNECT</span> & <span className="text-[#F26522] font-black">COMPETE</span>.
        </div>

        {/* Right Header Actions */}
        <div className="flex items-center gap-3">
          
          {user ? (
            <>
              {/* Notification Bell Button with Live Badge */}
              <div className="relative">
                <button 
                  onClick={() => {
                    setIsDrawerOpen(!isDrawerOpen);
                    if (!isDrawerOpen) fetchNotifications();
                  }}
                  className="p-2 rounded-sm text-[#3A1C0E] hover:text-[#F26522] hover:bg-stone-50 transition-colors relative cursor-pointer"
                  title="Notifications"
                >
                  <Bell size={19} />
                  {unreadCount > 0 && (
                    <span className="absolute top-1 right-1 min-w-[16px] h-[16px] px-1 bg-[#F26522] text-white text-[9px] font-black rounded-full flex items-center justify-center shadow-xs">
                      {unreadCount}
                    </span>
                  )}
                </button>

                {/* Notification Drawer Dropdown */}
                {isDrawerOpen && (
                  <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-white border border-stone-200 rounded-sm shadow-xl z-50 text-[#3A1C0E] overflow-hidden">
                    
                    {/* Header with Mark Read & Clear All Actions */}
                    <div className="p-3 border-b border-stone-100 flex items-center justify-between bg-stone-50">
                      <h3 className="text-xs font-bold text-[#3A1C0E] uppercase tracking-wider flex items-center gap-1.5">
                        <Bell size={14} className="text-[#F26522]" />
                        <span>Notifications ({notifications.length})</span>
                      </h3>

                      <div className="flex items-center gap-2">
                        {notifications.length > 0 && (
                          <>
                            <button
                              onClick={handleMarkAllRead}
                              className="text-[10px] font-semibold text-stone-500 hover:text-[#F26522] flex items-center gap-0.5 cursor-pointer"
                              title="Mark all as read"
                            >
                              <CheckCheck size={13} />
                              <span>Read All</span>
                            </button>

                            <button
                              onClick={handleClearAll}
                              className="text-[10px] font-semibold text-stone-400 hover:text-red-600 flex items-center gap-0.5 cursor-pointer"
                              title="Clear all notifications"
                            >
                              <Trash2 size={13} />
                              <span>Clear</span>
                            </button>
                          </>
                        )}

                        <button
                          onClick={() => setIsDrawerOpen(false)}
                          className="text-stone-400 hover:text-[#3A1C0E] text-xs font-bold ml-1 cursor-pointer"
                        >
                          ✕
                        </button>
                      </div>
                    </div>

                    {/* Notification List */}
                    <div className="max-h-80 overflow-y-auto divide-y divide-stone-100">
                      {notifications.length === 0 ? (
                        <div className="p-6 text-center text-xs text-stone-400 font-medium">
                          No notifications.
                        </div>
                      ) : (
                        notifications.map((n) => {
                          const targetUrl = getInternalNotificationTarget(n.targetUrl);
                          const notificationContent = (
                            <>
                              <p className="text-stone-700 font-medium leading-snug">
                                {n.message}
                              </p>
                              <span className="text-[10px] text-stone-400 font-medium">
                                {new Date(n.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                              </span>
                            </>
                          );

                          return (
                            <div
                              key={n.id}
                              className={`p-3 text-xs flex items-start justify-between gap-3 transition-colors ${
                                n.isRead ? 'bg-white' : 'bg-orange-50/50'
                              }`}
                            >
                              {targetUrl ? (
                                <Link
                                  href={targetUrl}
                                  onClick={() => {
                                    setIsDrawerOpen(false);
                                    if (!n.isRead) void handleMarkRead(n.id);
                                  }}
                                  className="space-y-1 hover:text-[#F26522]"
                                >
                                  {notificationContent}
                                </Link>
                              ) : (
                                <div className="space-y-1">{notificationContent}</div>
                              )}

                              {!n.isRead && (
                                <button
                                  onClick={() => handleMarkRead(n.id)}
                                  className="p-1 text-[#F26522] hover:bg-orange-100 rounded-sm shrink-0 cursor-pointer"
                                  title="Mark as Read"
                                >
                                  <Check size={14} />
                                </button>
                              )}
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Logout Button */}
              <button
                onClick={handleLogout}
                className="p-2 rounded-sm text-[#3A1C0E] hover:text-[#F26522] hover:bg-stone-50 transition-colors flex items-center gap-1.5 text-xs font-semibold cursor-pointer"
                title="Logout"
              >
                <LogOut size={18} />
                <span className="hidden sm:inline">Logout</span>
              </button>
            </>
          ) : (
            /* Logged-Out Guest Actions */
            <div className="flex items-center gap-2">
              <Link
                href="/login"
                className="bg-[#F26522] hover:bg-[#D85416] text-white text-xs font-semibold px-3.5 py-1.5 rounded-sm shadow-2xs transition-all flex items-center gap-1"
              >
                <LogIn size={14} />
                <span>Log In</span>
              </Link>
              <Link
                href="/register"
                className="bg-stone-100 hover:bg-stone-200 text-[#3A1C0E] text-xs font-semibold px-3.5 py-1.5 rounded-sm border border-stone-300 transition-all flex items-center gap-1"
              >
                <UserPlus size={14} />
                <span>Register</span>
              </Link>
            </div>
          )}

        </div>

      </div>
    </header>
  );
}
