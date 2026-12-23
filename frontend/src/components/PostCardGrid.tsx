'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { toggleLikeApi, toggleFollowApi, checkIsFollowingApi } from '@/lib/api';
import { useAuth } from '@/context/AuthContext';
import { Heart, MessageCircle, ShoppingBag, MapPin, UserPlus, UserCheck, Trash2 } from 'lucide-react';

interface PostCardGridProps {
  post: any;
  onClickPost: () => void;
  onSellAsPrint?: (post: any) => void;
  onPostUpdated?: (updatedPost: any) => void;
  onDeletePost?: (postId: string)=> void; //change by me 
}

export default function PostCardGrid({
  post,
  onClickPost,
  onSellAsPrint,
  onPostUpdated,
  onDeletePost,
}: PostCardGridProps) {
  const { token, user } = useAuth();
  const [likesCount, setLikesCount] = useState(post.likesCount || 0);
  const [isLiked, setIsLiked] = useState(false);
  const [isFollowing, setIsFollowing] = useState(false);

  useEffect(() => {
    setLikesCount(post.likesCount || 0);
  }, [post.likesCount]);

  useEffect(() => {
    if (token && user && post.author?.id && post.author.id !== user.id) {
      checkIsFollowingApi(post.author.id, token)
        .then((res) => setIsFollowing(res.isFollowing))
        .catch(() => {});
    }
  }, [post.author?.id, token, user]);

  const handleLike = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!token) return;
    try {
      const res = await toggleLikeApi(post.id, token);
      setIsLiked(res.liked);
      setLikesCount(res.likesCount);
      if (onPostUpdated) {
        onPostUpdated({ ...post, likesCount: res.likesCount });
      }
    } catch (err) {
      console.error('Failed to toggle like', err);
    }
  };

  const handleFollow = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!token || !post.author?.id) return;
    try {
      const res = await toggleFollowApi(post.author.id, token);
      setIsFollowing(res.following);
    } catch (err) {
      console.error('Failed to toggle follow', err);
    }
  };

  const handleSellClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (onSellAsPrint) {
      onSellAsPrint(post);
    }
  };

  return (
    <article
      onClick={onClickPost}
      className="bg-white border border-stone-200 rounded-sm p-3.5 shadow-2xs hover:shadow-md transition-all duration-200 group cursor-pointer flex flex-col justify-between space-y-3 text-[#3A1C0E]"
    >
      {/* Rectangular Image Box (Tetrisly Card Design) */}
      <div className="bg-stone-900 rounded-none overflow-hidden h-[240px] w-full relative border border-stone-100">
        <img
          src={post.imageUrl}
          alt={post.caption || 'Artwork'}
          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
        />
        
        {/* Sell Button Badge on Portfolio Card (Visible if owner) */}
        {onSellAsPrint && (
          <button
            onClick={handleSellClick}
            className="absolute top-2 right-2 bg-[#F26522] hover:bg-[#D85416] text-white text-[11px] font-bold px-2.5 py-1 rounded-sm shadow-xs flex items-center gap-1 transition-all cursor-pointer"
            title="List this artwork for sale in Shop"
          >
            <ShoppingBag size={12} />
            <span>Add to Products</span>
          </button>
        )}

        {onDeletePost && (
          <button onClick={(e) =>{e.stopPropagation();
              onDeletePost(post.id);
            }}
            className="absolute top-2 left-2 z-10 bg-red-600 hover:bg-red-700 text-white text-[11px] font-bold px-2.5 py-1 rounded-sm flex items-center gap-1"
            title="Delete artwork"
            >

            <Trash2 size={12}/>
            </button>
        )}
        
      </div>

      {/* Card Details & Artist Info Header */}
      <div className="space-y-2 flex-1 flex flex-col justify-between">
        
        <div className="space-y-1.5">
          {/* Artist Handle & Follow Action */}
          <div className="flex items-center justify-between">
            <Link
              href={`/profile?username=${encodeURIComponent(post.author?.username || '')}`}
              onClick={(e) => e.stopPropagation()}
              className="flex items-center gap-2 hover:opacity-80 transition-opacity"
            >
              <div className="w-6 h-6 rounded-full bg-[#F26522] text-white font-bold flex items-center justify-center text-[10px] shadow-2xs overflow-hidden shrink-0">
                {post.author?.avatarUrl ? (
                  <img src={post.author.avatarUrl} alt={post.author.username} className="w-full h-full object-cover" />
                ) : (
                  post.author?.username ? post.author.username.charAt(0).toUpperCase() : 'A'
                )}
              </div>
              <span className="font-semibold text-xs text-[#3A1C0E] truncate max-w-[110px]">
                @{post.author?.username || 'artist'}
              </span>
            </Link>

            {/* Follow Toggle Pill */}
            {user && post.author?.id && user.id !== post.author.id && (
              <button
                onClick={handleFollow}
                className={`px-2 py-0.5 rounded-sm text-[10px] font-bold transition-all flex items-center gap-1 cursor-pointer ${
                  isFollowing
                    ? 'bg-stone-100 text-stone-600 border border-stone-300'
                    : 'bg-orange-50 text-[#F26522] hover:bg-[#F26522] hover:text-white border border-orange-200'
                }`}
              >
                {isFollowing ? (
                  <>
                    <UserCheck size={10} />
                    <span>Following</span>
                  </>
                ) : (
                  <>
                    <UserPlus size={10} />
                    <span>Follow</span>
                  </>
                )}
              </button>
            )}
          </div>

          {/* Caption */}
          {post.caption && (
            <p className="text-xs font-medium text-[#3A1C0E] line-clamp-2 leading-snug pt-0.5">
              {post.caption}
            </p>
          )}

          {/* Artist Location Badge */}
          {post.author?.location && (
            <p className="text-[10px] text-stone-400 font-semibold flex items-center gap-1">
              <MapPin size={10} className="text-[#F26522]" />
              <span>{post.author.location}</span>
            </p>
          )}
        </div>

        {/* Card Footer Actions (Like & Comment Stats) */}
        <div className="pt-2 border-t border-stone-100 flex items-center justify-between text-xs font-semibold text-stone-600">
          
          <button
            onClick={handleLike}
            className="flex items-center gap-1 hover:text-[#F26522] transition-colors cursor-pointer"
          >
            <Heart
              size={15}
              className={isLiked ? 'fill-[#F26522] text-[#F26522]' : 'text-stone-500 hover:text-[#F26522]'}
            />
            <span>{likesCount}</span>
          </button>

          <div className="flex items-center gap-1 text-stone-500">
            <MessageCircle size={15} />
            <span>{post.commentsCount || 0}</span>
          </div>

        </div>

      </div>
    </article>
  );
}
