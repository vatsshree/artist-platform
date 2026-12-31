'use client';

import { useState, useEffect, useRef } from 'react';
import { checkAllPostApi } from '@/lib/api';
import { useAuth } from '@/context/AuthContext';
import Sidebar from '@/components/Sidebar';
import TopHeader from '@/components/TopHeader';
import PostCardGrid from '@/components/PostCardGrid';
import PostDetailModal from '@/components/PostDetailModal';
import CreatePostModal from '@/components/CreatePostModal';
import ListProductModal from '@/components/ListProductModal';
import AuthPromptModal from '@/components/AuthPromptModal';
import { PlusSquare } from 'lucide-react';
import Image from 'next/image';
import { arenaBattlesUrl } from '@/lib/arena-url';

export default function HomePage() {
  const { user } = useAuth();
  const [posts, setPosts] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');

  // Modals
  const [selectedPost, setSelectedPost] = useState<any | null>(null);
  const [postToList, setPostToList] = useState<any | null>(null);
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [isAuthPromptOpen, setIsAuthPromptOpen] = useState(false);
  const retryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const attempts = useRef(0);

  const fetchPosts = async (isRetry = false) => {
    if (!isRetry) {
      setIsLoading(true);
      setError(null);
      attempts.current = 0;
    }

    try {
      const data = await checkAllPostApi();
      setPosts(data);
      setError(null);

    }
    catch (err: any) {
      const msg = err?.message;
      const lower = String(msg).toLowerCase();
      const isColdStart = !msg || lower === 'failed to fetch' || /bad gateway|502|503|504/.test(lower);

      if (isColdStart && attempts.current < 5) {
        attempts.current += 1;
        setError('Server is starting up (cold start). Retrying automatically — please wait 10–15 seconds or press Reload. Sorry for the inconvenience.');
        if (retryTimer.current) clearTimeout(retryTimer.current);
        retryTimer.current = setTimeout(() => void fetchPosts(true), 10000);
      }
      else {
        setError(isColdStart ? 'Server is still starting up. Please wait 10–15 seconds and reload the page. Sorry for the inconvenience.' : msg);
      }
    }

    finally {
      if (!isRetry) setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchPosts();
  }, []);

  const filteredPosts = posts.filter((post) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    const captionMatch = post.caption?.toLowerCase().includes(q);
    const authorMatch = post.author?.username?.toLowerCase().includes(q);
    return captionMatch || authorMatch;
  });

  const handleOpenCreatePost = () => {
    if (!user) {
      setIsAuthPromptOpen(true);
    } else {
      setIsCreateModalOpen(true);
    }
  };

  return (
    <div className="min-h-screen bg-slate-100 flex text-[#3A1C0E]">

      {/* Left Sidebar (Desktop) + Bottom Nav (Mobile) */}
      <Sidebar onOpenCreatePost={handleOpenCreatePost} />

      {/* Main Center Feed */}
      <div className="flex-1 flex flex-col min-w-0">
        <TopHeader searchQuery={searchQuery} onSearchChange={setSearchQuery} />

        <main className="flex-1 p-4 md:p-6 pb-20 md:pb-6 max-w-7xl mx-auto w-full space-y-6">

          <section className="relative min-h-[132px] overflow-hidden rounded-md bg-[#171717] px-5 py-4 text-white shadow-2xs sm:px-6">
            <div className="relative z-10 max-w-full sm:max-w-[52%]">
              <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#F26522]">
                Artist Arena Live
              </p>
              <h2 className="mt-1 text-lg font-bold tracking-tight">
                Battle other artists
              </h2>
              <p className="mt-0.5 text-xs text-white/75">
                Join a challenge and vote on the artwork.
              </p>
              <a
                href={arenaBattlesUrl}
                className="mt-3 inline-flex items-center justify-center rounded-sm bg-[#F26522] px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#D85416]"
              >
                Enter Arena ↗
              </a>
            </div>
            <div className="absolute inset-y-0 right-0 hidden w-[45%] sm:block">
              <Image
                src="/images/arena-banner-art.png"
                alt=""
                aria-hidden="true"
                fill
                sizes="45vw"
                className="object-contain object-right"
              />
            </div>
          </section>

          {/* Header Banner */}
          <div className="bg-white border border-stone-200 rounded-sm p-6 shadow-2xs flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1">
              <h1 className="text-xl font-bold tracking-tight text-[#3A1C0E] flex items-center gap-2">
                <span>Explore Artist Feed & Artwork Gallery</span>
              </h1>
              <p className="text-stone-500 text-xs font-medium">
                Discover custom drawings, original artwork prints, and connect with creators around the globe.
              </p>
            </div>

            <button
              onClick={handleOpenCreatePost}
              className="bg-[#F26522] hover:bg-[#D85416] text-white font-semibold py-2.5 px-4 rounded-sm text-xs shadow-2xs flex items-center justify-center gap-2 transition-all cursor-pointer shrink-0"
            >
              <PlusSquare size={16} />
              <span>Post Artwork</span>
            </button>
          </div>

          {/* Posts Grid Container */}
          {isLoading ? (
            <div className="text-center py-20 text-stone-400 font-semibold text-xs">
              Loading Artist Arena Gallery...
            </div>
          ) : error ? (
            <div className="bg-white border border-stone-200 rounded-sm p-8 text-center text-red-600 font-semibold text-xs shadow-2xs max-w-md mx-auto">
              <p>{error}</p>
              <button
                onClick={() => fetchPosts()}
                className="mt-4 bg-[#F26522] hover:bg-[#D85416] text-white font-bold px-4 py-2 rounded-sm text-xs cursor-pointer">
                Reload
              </button>

            </div>
          ) : filteredPosts.length === 0 ? (
            <div className="bg-white border border-stone-200 rounded-sm p-12 text-center space-y-2 max-w-md mx-auto shadow-2xs">
              <h3 className="font-bold text-[#3A1C0E] text-sm">No Artworks Found</h3>
              <p className="text-xs text-stone-500 font-medium">
                {searchQuery ? `No posts matched "${searchQuery}"` : 'Be the first artist to publish a drawing on Artist Arena!'}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-5">
              {filteredPosts.map((post) => (
                <PostCardGrid
                  key={post.id}
                  post={post}
                  onClickPost={() => setSelectedPost(post)}
                  onSellAsPrint={user && user.id === post.authorId ? (p) => setPostToList(p) : undefined}
                  onPostUpdated={(updatedPost) => {
                    setPosts(posts.map((p) => (p.id === updatedPost.id ? updatedPost : p)));
                    if (selectedPost && selectedPost.id === updatedPost.id) {
                      setSelectedPost(updatedPost);
                    }
                  }}
                />
              ))}
            </div>
          )}

        </main>
      </div>

      {/* Modals */}
      <PostDetailModal
        post={selectedPost}
        isOpen={!!selectedPost}
        onClose={() => setSelectedPost(null)}
        onPostUpdated={fetchPosts}
      />

      <CreatePostModal
        isOpen={isCreateModalOpen}
        onClose={() => setIsCreateModalOpen(false)}
        onPostCreated={fetchPosts}
      />

      <ListProductModal
        post={postToList}
        isOpen={!!postToList}
        onClose={() => setPostToList(null)}
        onProductCreated={fetchPosts}
      />

      <AuthPromptModal
        isOpen={isAuthPromptOpen}
        onClose={() => setIsAuthPromptOpen(false)}
        actionName="create and publish artwork posts"
      />

    </div>
  );
}
