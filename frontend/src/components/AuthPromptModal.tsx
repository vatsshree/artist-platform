'use client';

import Link from 'next/link';
import { X, LogIn, UserPlus } from 'lucide-react';

interface AuthPromptModalProps {
  isOpen: boolean;
  onClose: () => void;
  actionName?: string;
}

export default function AuthPromptModal({
  isOpen,
  onClose,
  actionName = 'interact with artists',
}: AuthPromptModalProps) {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-xs">
      <div className="w-full max-w-md bg-white border border-stone-200 rounded-sm p-6 shadow-xl space-y-5 text-[#3A1C0E]">
        
        {/* Header */}
        <div className="flex items-center justify-between border-b border-stone-100 pb-3">
          <div className="flex items-center gap-2">
            <img src="/images/nav_bar_logo.png" alt="Artist Arena" className="h-7 w-auto object-contain" />
          </div>
          <button
            onClick={onClose}
            className="w-7 h-7 rounded-sm bg-stone-100 text-stone-500 hover:text-[#3A1C0E] flex items-center justify-center text-xs font-bold cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>

        {/* Content */}
        <div className="text-center space-y-2 py-2">
          <h3 className="text-lg font-bold tracking-tight text-[#3A1C0E]">
            Join Artist Arena !
          </h3>
          <p className="text-xs text-stone-500 font-medium max-w-xs mx-auto leading-relaxed">
            Please log in or register a free account to {actionName}, publish drawings, and buy custom prints.
          </p>
        </div>

        {/* Actions */}
        <div className="flex flex-col sm:flex-row gap-3 pt-2">
          <Link
            href="/login"
            onClick={onClose}
            className="flex-1 bg-[#F26522] hover:bg-[#D85416] text-white font-semibold py-2.5 rounded-sm text-xs shadow-2xs text-center flex items-center justify-center gap-1.5 transition-all"
          >
            <LogIn size={15} />
            <span>Log In</span>
          </Link>
          <Link
            href="/register"
            onClick={onClose}
            className="flex-1 bg-stone-100 hover:bg-stone-200 text-[#3A1C0E] font-semibold py-2.5 rounded-sm text-xs border border-stone-300 text-center flex items-center justify-center gap-1.5 transition-all"
          >
            <UserPlus size={15} />
            <span>Register</span>
          </Link>
        </div>

      </div>
    </div>
  );
}
