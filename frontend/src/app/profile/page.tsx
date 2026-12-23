'use client';

import { useState, useEffect, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import {
  getProfileApi,
  toggleFollowApi,
  checkIsFollowingApi,
  getSellerProductsApi,
  deleteProductApi,
  deletePostApi, //change by me

} from '@/lib/api';
import Sidebar from '@/components/Sidebar';
import TopHeader from '@/components/TopHeader';
import PostCardGrid from '@/components/PostCardGrid';
import PostDetailModal from '@/components/PostDetailModal';
import ProductDetailModal from '@/components/ProductDetailModal';
import FollowersModal from '@/components/FollowersModal';
import CreatePostModal from '@/components/CreatePostModal';
import EditProfileModal from '@/components/EditProfileModal';
import ListProductModal from '@/components/ListProductModal';
import AuthPromptModal from '@/components/AuthPromptModal';
import { MapPin, UserCheck, UserPlus, Image as ImageIcon, Edit3, ShoppingBag, Trash2, Clock, Package, Flame } from 'lucide-react';

function ProfileContent() {
  const { user, token, isLoading: isAuthLoading } = useAuth();
  const searchParams = useSearchParams();
  const queryUsername = searchParams.get('username');
  const targetUsername = queryUsername || user?.username;

  const [profile, setProfile] = useState<any | null>(null);
  const [products, setProducts] = useState<any[]>([]);
  const [activeTab, setActiveTab] = useState<'portfolio' | 'shop'>('portfolio');
  const [isFollowing, setIsFollowing] = useState(false);
  const [followersCount, setFollowersCount] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');

  // Modals
  const [selectedPost, setSelectedPost] = useState<any | null>(null);
  const [selectedProduct, setSelectedProduct] = useState<any | null>(null);
  const [followersModalTab, setFollowersModalTab] = useState<'followers' | 'following' | null>(null);

  const [postToList, setPostToList] = useState<any | null>(null);
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [isEditProfileOpen, setIsEditProfileOpen] = useState(false);
  const [isAuthPromptOpen, setIsAuthPromptOpen] = useState(false);

  const fetchProfileData = async () => {
    if (!targetUsername) {
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    setError(null);
    try {
      const data = await getProfileApi(targetUsername);
      setProfile(data);
      setFollowersCount(data.followersCount || 0);

      // Fetch products for sale by this seller
      if (data.id) {
        const prodData = await getSellerProductsApi(data.id);
        setProducts(prodData);
      }

      if (token && user && data.id !== user.id) {
        const followRes = await checkIsFollowingApi(data.id, token);
        setIsFollowing(followRes.isFollowing);
      }
    } catch (err: any) {
      setError(err.message || 'Failed to load artist profile');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (!isAuthLoading) {
      fetchProfileData();
    }
  }, [targetUsername, token, isAuthLoading]);

  const handleToggleFollow = async () => {
    if (!user || !token) {
      setIsAuthPromptOpen(true);
      return;
    }
    if (!profile || profile.id === user.id) return;
    try {
      const res = await toggleFollowApi(profile.id, token);
      setIsFollowing(res.following);
      setFollowersCount(res.followersCount);
    } catch (err) {
      console.error('Failed to toggle follow', err);
    }
  };

  //change by me
  const handleDeleteArtwork = async (postId: string) => {
    if(!token) return;

    if(!window.confirm('Permanently delete this artwork? This cannot be undone'))return;

    try{
      await deletePostApi(postId, token);

      setProfile((current: any)=>{if(!current)return current;
        return{
          ...current,
          posts: current.posts.filter((post: any) => post.id !== postId),
          postsCount: Math.max(0, (current.postsCount || 0) - 1),
        };
      });
    
    if(selectedPost?.id === postId){
      setSelectedPost(null);
    }}
    catch(err: any){
      alert(err.message || 'Could not delete artwork.');
    }

  };

  const handleDeleteProduct = async (productId: string) => {
    if (!token) return;
    try {
      await deleteProductApi(productId, token);
      setProducts(products.filter((p) => p.id !== productId));
    } catch (err) {
      console.error('Failed to remove product', err);
    }
  };

  const isOwnProfile = user && profile && user.id === profile.id;

  if (isAuthLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-100 text-[#3A1C0E] font-semibold text-xs">
        Loading Artist Arena profile...
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-100 flex text-[#3A1C0E]">
      
      {/* Left Sidebar */}
      <Sidebar onOpenCreatePost={() => setIsCreateModalOpen(true)} />

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <TopHeader searchQuery={searchQuery} onSearchChange={setSearchQuery} />

        <main className="flex-1 p-4 md:p-6 pb-20 md:pb-6 max-w-7xl mx-auto w-full space-y-6">
          
          {isLoading ? (
            <div className="text-center py-20 text-stone-400 font-semibold text-xs">
              Loading Artist Profile...
            </div>
          ) : error || !profile ? (
            <div className="bg-white border border-stone-200 rounded-sm p-10 text-center space-y-3 max-w-md mx-auto shadow-2xs">
              <h3 className="font-bold text-[#3A1C0E] text-sm">Artist Not Found</h3>
              <p className="text-xs text-stone-500">{error || 'Could not find profile details. Please log in to view your profile.'}</p>
            </div>
          ) : (
            <>
              {/* Artist Header Container */}
              <div className="bg-white border border-stone-200 rounded-sm overflow-hidden shadow-2xs">
                
                {/* Banner Header Image */}
                <div 
                  className="h-44 md:h-56 bg-cover bg-center relative bg-gradient-to-r from-orange-400 to-amber-600"
                  style={{
                    backgroundImage: profile.bannerUrl ? `url('${profile.bannerUrl}')` : undefined,
                  }}
                />

                {/* Profile Details Bar */}
                <div className="p-6 flex flex-col md:flex-row md:items-center justify-between gap-6">
                  
                  {/* Avatar & Info In-Line */}
                  <div className="flex flex-col sm:flex-row sm:items-center gap-5">
                    
                    {/* Avatar Image (Circular) */}
                    <div className="w-24 h-24 md:w-28 md:h-28 rounded-full border-2 border-stone-200 bg-[#F26522] text-white flex items-center justify-center text-3xl font-black shadow-2xs overflow-hidden shrink-0">
                      {profile.avatarUrl ? (
                        <img src={profile.avatarUrl} alt={profile.username} className="w-full h-full object-cover" />
                      ) : (
                        profile.username.charAt(0).toUpperCase()
                      )}
                    </div>

                    {/* Bio & Details */}
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <h1 className="text-2xl font-bold tracking-tight text-[#3A1C0E]">
                          @{profile.username}
                        </h1>
                        {profile.location && (
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-stone-600 bg-stone-100 px-2.5 py-0.5 rounded-sm border border-stone-200">
                            <MapPin size={12} className="text-[#F26522]" />
                            <span>{profile.location}</span>
                          </span>
                        )}
                      </div>

                      <p className="text-xs text-stone-600 max-w-xl leading-relaxed font-medium">
                        {profile.bio}
                      </p>

                      {/* Stats Row with Interactive Followers & Following Triggers */}
                      <div className="flex flex-wrap items-center gap-6 pt-1 text-xs font-semibold text-[#3A1C0E]">
                        <div>
                          <span className="font-extrabold text-[#F26522] text-sm">{profile.postsCount}</span>
                          <span className="text-stone-500 ml-1">Artworks</span>
                        </div>
                        <div>
                          <span className="font-extrabold text-[#F26522] text-sm">{products.length}</span>
                          <span className="text-stone-500 ml-1">Artworks For Sale</span>
                        </div>
                        <button
                          onClick={() => setFollowersModalTab('followers')}
                          className="hover:text-[#F26522] transition-colors cursor-pointer text-left"
                        >
                          <span className="font-extrabold text-[#F26522] text-sm">{followersCount}</span>
                          <span className="text-stone-500 ml-1 underline decoration-dotted">Followers</span>
                        </button>
                        <button
                          onClick={() => setFollowersModalTab('following')}
                          className="hover:text-[#F26522] transition-colors cursor-pointer text-left"
                        >
                          <span className="font-extrabold text-[#F26522] text-sm">{profile.followingCount}</span>
                          <span className="text-stone-500 ml-1 underline decoration-dotted">Following</span>
                        </button>
                      </div>
                    </div>

                  </div>

                  {/* Edit Profile Action / Follow Action */}
                  <div className="shrink-0">
                    {isOwnProfile ? (
                      <button
                        onClick={() => setIsEditProfileOpen(true)}
                        className="bg-[#F26522] hover:bg-[#D85416] text-white font-semibold px-5 py-2.5 rounded-sm text-xs shadow-2xs flex items-center gap-2 transition-all cursor-pointer"
                      >
                        <Edit3 size={16} />
                        <span>Edit Profile</span>
                      </button>
                    ) : (
                      <button
                        onClick={handleToggleFollow}
                        className={`px-6 py-2.5 rounded-sm text-xs font-semibold shadow-2xs flex items-center gap-2 transition-all cursor-pointer ${
                          isFollowing
                            ? 'bg-stone-100 hover:bg-stone-200 text-stone-700 border border-stone-300'
                            : 'bg-[#F26522] hover:bg-[#D85416] text-white'
                        }`}
                      >
                        {isFollowing ? (
                          <>
                            <UserCheck size={16} />
                            <span>Following</span>
                          </>
                        ) : (
                          <>
                            <UserPlus size={16} />
                            <span>Follow Artist</span>
                          </>
                        )}
                      </button>
                    )}
                  </div>

                </div>

              </div>

              {/* Profile Section Navigation Tabs */}
              <div className="flex items-center justify-between border-b border-stone-200 pb-px">
                <div className="flex gap-2">
                  <button
                    onClick={() => setActiveTab('portfolio')}
                    className={`flex items-center gap-2 px-5 py-3 text-xs font-bold transition-all border-b-2 cursor-pointer ${
                      activeTab === 'portfolio'
                        ? 'border-[#F26522] text-[#F26522] bg-white'
                        : 'border-transparent text-stone-500 hover:text-[#3A1C0E]'
                    }`}
                  >
                    <ImageIcon size={16} />
                    <span>Portfolio Artworks ({profile.posts.length})</span>
                  </button>

                  <button
                    onClick={() => setActiveTab('shop')}
                    className={`flex items-center gap-2 px-5 py-3 text-xs font-bold transition-all border-b-2 cursor-pointer ${
                      activeTab === 'shop'
                        ? 'border-[#F26522] text-[#F26522] bg-white'
                        : 'border-transparent text-stone-500 hover:text-[#3A1C0E]'
                    }`}
                  >
                    <ShoppingBag size={16} />
                    <span>For Sale ({products.length})</span>
                  </button>
                </div>
              </div>

              {/* TAB 1: Portfolio Artworks */}
              {activeTab === 'portfolio' && (
                <div>
                  {profile.posts.length === 0 ? (
                    <div className="bg-white border border-stone-200 rounded-sm p-10 text-center space-y-2 max-w-md mx-auto shadow-2xs">
                      <h4 className="font-bold text-sm text-[#3A1C0E]">No Artworks Published</h4>
                      <p className="text-xs text-stone-500">This artist has not uploaded any drawings yet.</p>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-5">
                      {profile.posts.map((post: any) => (
                        <PostCardGrid
                          key={post.id}
                          post={{ ...post, author: profile }}
                          onClickPost={() => setSelectedPost({ ...post, author: profile })}
                          onSellAsPrint={isOwnProfile ? (p) => setPostToList(p) : undefined}
                          onPostUpdated={fetchProfileData}
                          //change by me 
                          onDeletePost={isOwnProfile ? handleDeleteArtwork : undefined} 
                        />
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* TAB 2: For Sale (Artworks Listed by Artist) */}
              {activeTab === 'shop' && (
                <div>
                  {products.length === 0 ? (
                    <div className="bg-white border border-stone-200 rounded-sm p-10 text-center space-y-3 max-w-md mx-auto shadow-2xs">
                      <ShoppingBag size={36} className="mx-auto text-stone-300" />
                      <h4 className="font-bold text-sm text-[#3A1C0E]">No Artworks Listed for Sale</h4>
                      <p className="text-xs text-stone-500">
                        {isOwnProfile
                          ? 'Go to your "Portfolio Artworks" tab and click "Add to Products" on any drawing to list it for sale!'
                          : 'No artwork currently listed for sale by this artist.'}
                      </p>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-5">
                      {products.map((prod) => (
                        <div
                          key={prod.id}
                          onClick={() => setSelectedProduct({ ...prod, seller: profile })}
                          className="bg-white border border-stone-200 rounded-sm p-3.5 shadow-2xs hover:shadow-md transition-all duration-200 cursor-pointer flex flex-col justify-between space-y-3 text-[#3A1C0E]"
                        >
                          <div className="bg-stone-900 rounded-none overflow-hidden h-[220px] w-full relative border border-stone-100">
                            <img
                              src={prod.imageUrl}
                              alt={prod.title}
                              className="w-full h-full object-cover hover:scale-[#102] transition-transform duration-300"
                            />
                            <div className="absolute top-2 right-2 bg-[#F26522] text-white text-xs font-black px-2.5 py-1 rounded-sm shadow-xs">
                              ₹{prod.price}
                            </div>

                            {/* Total Sold Badge */}
                            {prod.ordersCount > 0 && (
                              <div className="absolute bottom-2 left-2 bg-slate-900/90 backdrop-blur-xs text-amber-400 text-[10px] font-black px-2 py-0.5 rounded-sm flex items-center gap-1">
                                <Flame size={12} className="fill-amber-400 text-amber-400" />
                                <span>{prod.ordersCount} Sold</span>
                              </div>
                            )}
                          </div>

                          <div className="space-y-2 flex-1 flex flex-col justify-between">
                            <div>
                              <span className="text-[10px] font-extrabold text-stone-500 uppercase tracking-wider">
                                {prod.category || 'Artwork'}
                              </span>
                              <h3 className="text-xs font-bold text-[#3A1C0E] line-clamp-2">
                                {prod.title}
                              </h3>

                              <div className="flex items-center justify-between text-[11px] text-stone-500 font-medium mt-1">
                                {prod.creationTime && (
                                  <span className="flex items-center gap-1">
                                    <Clock size={12} className="text-[#F26522]" />
                                    <span>{prod.creationTime}</span>
                                  </span>
                                )}
                                <span className="flex items-center gap-1 text-stone-600 font-bold">
                                  <Package size={11} className="text-[#F26522]" />
                                  <span>Stock: {prod.stock !== undefined ? prod.stock : 1}</span>
                                </span>
                              </div>
                            </div>

                            {/* Remove Option for Seller */}
                            {isOwnProfile && (
                              <div className="pt-2 border-t border-stone-100 flex justify-end">
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleDeleteProduct(prod.id);
                                  }}
                                  className="text-xs font-semibold text-stone-400 hover:text-red-600 transition-colors flex items-center gap-1 cursor-pointer"
                                  title="Remove product from shop"
                                >
                                  <Trash2 size={14} />
                                  <span>Unlist</span>
                                </button>
                              </div>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

            </>
          )}

        </main>
      </div>

      {/* Modals */}
      <FollowersModal
        userId={profile?.id || ''}
        initialTab={followersModalTab || 'followers'}
        isOpen={!!followersModalTab}
        onClose={() => setFollowersModalTab(null)}
      />

      <ProductDetailModal
        product={selectedProduct}
        isOpen={!!selectedProduct}
        onClose={() => setSelectedProduct(null)}
        onUnlistClick={isOwnProfile ? handleDeleteProduct : undefined}
      />

      <PostDetailModal
        post={selectedPost}
        isOpen={!!selectedPost}
        onClose={() => setSelectedPost(null)}
        onPostUpdated={fetchProfileData}
      />

      <CreatePostModal
        isOpen={isCreateModalOpen}
        onClose={() => setIsCreateModalOpen(false)}
        onPostCreated={fetchProfileData}
      />

      <EditProfileModal
        isOpen={isEditProfileOpen}
        onClose={() => setIsEditProfileOpen(false)}
        currentProfile={profile}
        onProfileUpdated={fetchProfileData}
      />

      <ListProductModal
        post={postToList}
        isOpen={!!postToList}
        onClose={() => setPostToList(null)}
        onProductCreated={fetchProfileData}
      />

      <AuthPromptModal
        isOpen={isAuthPromptOpen}
        onClose={() => setIsAuthPromptOpen(false)}
        actionName="follow artists"
      />

    </div>
  );
}

export default function ProfilePage() {
  return (
    <Suspense fallback={<div className="p-8 text-xs font-semibold text-[#3A1C0E]">Loading profile...</div>}>
      <ProfileContent />
    </Suspense>
  );
}
