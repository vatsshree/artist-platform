'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { registerApi } from '@/lib/api';

export default function RegisterPage() {
  const router = useRouter();

  const [formData, setFormData] = useState({
    username: '',
    email: '',
    password: '',
  });
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setIsSubmitting(true);

    try {
      const res = await registerApi(formData);
      router.push(
        `/verify-email?email=${encodeURIComponent(res.email)}&cooldown=60`,
      );
    } catch (err: any) {
      setError(err.message || 'Registration failed');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <main className="min-h-screen flex items-center justify-center p-4 bg-slate-100 text-[#3A1C0E]">
      {/* Rectangular Split Card Container (0-4px rounded-sm, clean 1px border) */}
      <div className="w-full max-w-4xl bg-white rounded-sm shadow-lg overflow-hidden flex flex-col md:flex-row min-h-[520px] border border-stone-200">
        
        {/* Left Side: Form */}
        <div className="w-full md:w-1/2 p-8 md:p-12 flex flex-col justify-between space-y-6">
          
          {/* Centered Maximized Official Logo */}
          <div className="flex justify-center w-full pt-1">
            <img 
              src="/images/main_logo.png" 
              alt="Artist Arena Logo" 
              className="w-full max-w-[340px] h-auto object-contain"
            />
          </div>

          {/* Heading & Form */}
          <div className="space-y-6">
            <div className="text-center">
              <h1 className="text-2xl font-bold text-[#3A1C0E] tracking-tight">
                Create Account !
              </h1>
              <p className="text-stone-500 text-xs mt-1 font-medium max-w-xs mx-auto">
                Join the artist community, showcase your work & enter AI battles.
              </p>
            </div>

            {error && (
              <div className="bg-orange-50 border border-orange-200 text-[#F26522] px-4 py-2.5 rounded-sm text-xs font-semibold text-center">
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-[#3A1C0E] mb-1">
                  Username <span className="text-[#F26522]">*</span>
                </label>
                <input
                  type="text"
                  name="username"
                  required
                  value={formData.username}
                  onChange={handleChange}
                  placeholder="Enter your username (e.g. cyber_artist)"
                  className="w-full bg-stone-50 border border-stone-200 rounded-sm px-4 py-2.5 text-xs text-[#3A1C0E] placeholder-stone-400 focus:outline-none focus:ring-2 focus:ring-[#F26522] focus:bg-white transition"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#3A1C0E] mb-1">
                  Email <span className="text-[#F26522]">*</span>
                </label>
                <input
                  type="email"
                  name="email"
                  required
                  value={formData.email}
                  onChange={handleChange}
                  placeholder="Enter your mail address"
                  className="w-full bg-stone-50 border border-stone-200 rounded-sm px-4 py-2.5 text-xs text-[#3A1C0E] placeholder-stone-400 focus:outline-none focus:ring-2 focus:ring-[#F26522] focus:bg-white transition"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#3A1C0E] mb-1">
                  Password <span className="text-[#F26522]">*</span>
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    name="password"
                    required
                    minLength={6}
                    value={formData.password}
                    onChange={handleChange}
                    placeholder="Enter password (min 6 chars)"
                    className="w-full bg-stone-50 border border-stone-200 rounded-sm pl-4 pr-12 py-2.5 text-xs text-[#3A1C0E] placeholder-stone-400 focus:outline-none focus:ring-2 focus:ring-[#F26522] focus:bg-white transition"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-4 top-3 text-stone-400 hover:text-[#3A1C0E] text-xs focus:outline-none cursor-pointer select-none"
                    title={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? '👁️' : '🙈'}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full bg-[#F26522] hover:bg-[#D85416] text-white font-semibold py-3 rounded-sm text-xs shadow-2xs transition-all disabled:opacity-50 mt-2 cursor-pointer"
              >
                {isSubmitting ? 'Creating Account...' : 'Get Started'}
              </button>
            </form>
          </div>

          <p className="text-center text-xs text-stone-500">
            Already started verifying?{' '}
            <Link
              href={`/verify-email?email=${encodeURIComponent(formData.email)}`}
              className="text-[#F26522] font-semibold hover:underline"
            >
              Enter or resend your code
            </Link>
          </p>

          {/* Bottom Switch Link */}
          <div className="pt-2 text-center text-xs text-stone-500">
            Already have an account ?{' '}
            <Link href="/login" className="text-[#F26522] font-semibold hover:underline ml-1">
              Log in here
            </Link>
          </div>
        </div>

        {/* Right Side: Image */}
        <div 
          className="w-full md:w-1/2 bg-cover bg-center min-h-[300px] md:min-h-full"
          style={{ backgroundImage: "url('/images/background.jpg')" }}
        />

      </div>
    </main>
  );
}
