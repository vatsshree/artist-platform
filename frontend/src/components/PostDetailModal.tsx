'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { addCommentApi, getPostCommentsApi } from '@/lib/api';
import { useAuth } from '@/context/AuthContext';
import AuthPromptModal from '@/components/AuthPromptModal';
import { Heart, MessageCircle, X, UserPlus, UserCheck, Send } from 'lucide-react';

interface PostDetailModalProps {
  post: any;
  isOpen: boolean;
  onClose: () => void;
  onPostUpdated?: (updatedPost: any) => void;
}

export default function PostDetailModal({
  post,
  isOpen,
  onClose,
  onPostUpdated,
}: PostDetailModalProps) {
  const { token, user } = useAuth();
  const [likesCount, setLikesCount] = useState(0);
  const [isFollowing, setIsFollowing] = useState(false);
  const [comments, setComments] = useState<any[]>([]);
  const [newComment, setNewComment] = useState('');
  const [commentsCount, setCommentsCount] = useState(0);
  const [isLoadingComments, setIsLoadingComments] = useState(false);
  const [isSubmittingComment, setIsSubmittingComment] = useState(false);
  const [isAuthPromptOpen, setIsAuthPromptOpen] = useState(false);

  useEffect(() => {
    if (post) {
      setLikesCount(post.likesCount || 0);
      setCommentsCount(post.commentsCount || 0);
      fetchComments();
    }
  }, [post]);

  const fetchComments = async () => {
    if (!post) return;
    setIsLoadingComments(true);
    try {
      const data = await getPostCommentsApi(post.id);
      setComments(data);
      setCommentsCount(data.length);
    } catch (err) {
      console.error('Failed to fetch comments', err);
    } finally {
      setIsLoadingComments(false);
    }
  };

  if (!isOpen || !post) return null;

  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !token) {
      setIsAuthPromptOpen(true);
      return;
    }
    if (!newComment.trim() || isSubmittingComment) return;

    setIsSubmittingComment(true);
    try {
      const created = await addCommentApi(post.id, { content: newComment }, token);
      const updatedComments = [...comments, created];
      setComments(updatedComments);
      const newCount = commentsCount + 1;
      setCommentsCount(newCount);
      setNewComment('');

      if (onPostUpdated) {
        onPostUpdated({ ...post, commentsCount: newCount });
      }
    } catch (err) {
      console.error('Failed to post comment', err);
    } finally {
      setIsSubmittingComment(false);
    }
  };

  return (
    <>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-xs">
        {/* Rectangular Modal Container */}
        <div className="w-full max-w-4xl bg-white border border-stone-200 rounded-sm overflow-hidden shadow-xl flex flex-col md:flex-row max-h-[90vh] text-[#3A1C0E]">
          
          {/* Left Side: Artwork Image */}
          <div className="w-full md:w-3/5 bg-stone-900 flex items-center justify-center p-4 min-h-[300px] overflow-hidden">
            <img
              src={post.imageUrl}
              alt={post.caption || 'Artwork Detail'}
              className="max-h-[80vh] w-auto object-contain rounded-none"
            />
          </div>

          {/* Right Side: Details & Comments Drawer */}
          <div className="w-full md:w-2/5 p-6 flex flex-col justify-between space-y-4 bg-white overflow-y-auto">
            
            {/* Header: Artist Info & Close Button */}
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                
                <Link
                  href={`/profile?username=${encodeURIComponent(post.author?.username || '')}`}
                  onClick={onClose}
                  className="flex items-center gap-3 hover:opacity-80 transition-opacity"
                >
                  <div className="w-9 h-9 rounded-full bg-[#F26522] text-white font-bold flex items-center justify-center text-xs shadow-2xs overflow-hidden">
                    {post.author?.avatarUrl ? (
                      <img src={post.author.avatarUrl} alt={post.author.username} className="w-full h-full object-cover" />
                    ) : (
                      post.author?.username ? post.author.username.charAt(0).toUpperCase() : 'A'
                    )}
                  </div>
                  <div>
                    <h3 className="font-semibold text-xs text-[#3A1C0E]">
                      @{post.author?.username || 'artist'}
                    </h3>
                    <span className="text-[10px] text-stone-400 font-medium">
                      {new Date(post.createdAt).toLocaleDateString()}
                    </span>
                  </div>
                </Link>

                {/* Close Button */}
                <button
                  onClick={onClose}
                  className="w-7 h-7 rounded-sm bg-stone-100 text-stone-500 hover:text-[#3A1C0E] flex items-center justify-center text-xs font-bold cursor-pointer"
                >
                  <X size={16} />
                </button>
              </div>

              {/* Follow Button */}
              {user && post.author?.id && user.id !== post.author.id && (
                <button
                  onClick={() => setIsFollowing(!isFollowing)}
                  className={`w-full py-2 rounded-sm text-xs font-semibold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                    isFollowing
                      ? 'bg-stone-100 text-stone-600 border border-stone-300'
                      : 'bg-[#F26522] hover:bg-[#D85416] text-white shadow-2xs'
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

              {/* Caption */}
              {post.caption && (
                <p className="text-xs text-stone-700 leading-relaxed font-medium bg-orange-50/50 p-3 rounded-sm border border-orange-100">
                  {post.caption}
                </p>
              )}

              {/* Stats Row (Likes Count Indicator & Comment Count Indicator) */}
              <div className="flex items-center justify-between border-y border-stone-100 py-2.5 text-xs font-semibold">
                <div className="flex items-center gap-1.5 text-[#F26522]">
                  <Heart size={18} className="fill-[#F26522] text-[#F26522]" />
                  <span>{likesCount} Likes</span>
                </div>

                <div className="flex items-center gap-1.5 text-[#3A1C0E]">
                  <MessageCircle size={18} className="text-[#3A1C0E]" />
                  <span>{commentsCount} Comments</span>
                </div>
              </div>
            </div>

            {/* Comments List */}
            <div className="space-y-3 flex-1 flex flex-col justify-between pt-2">
              <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                <h4 className="text-[10px] font-semibold text-stone-400 uppercase tracking-wider">
                  Comments ({comments.length})
                </h4>
                {isLoadingComments ? (
                  <p className="text-xs text-stone-400">Loading comments...</p>
                ) : comments.length === 0 ? (
                  <p className="text-xs text-stone-400 italic">No comments yet. Write one below!</p>
                ) : (
                  comments.map((c) => (
                    <div key={c.id} className="bg-stone-50 p-2.5 rounded-sm border border-stone-200 text-xs space-y-0.5">
                      <Link href={`/profile?username=${encodeURIComponent(c.author?.username || '')}`} onClick={onClose} className="font-semibold text-[#3A1C0E] hover:text-[#F26522]">
                        @{c.author?.username || 'user'}:{' '}
                      </Link>
                      <span className="text-stone-700">{c.content}</span>
                    </div>
                  ))
                )}
              </div>

              {/* Add Comment Input Form */}
              <form onSubmit={handleAddComment} className="flex gap-2 pt-2 border-t border-stone-100">
                <input
                  type="text"
                  value={newComment}
                  onChange={(e) => setNewComment(e.target.value)}
                  placeholder={user ? "Write a comment..." : "Log in to post a comment..."}
                  className="flex-1 bg-stone-50 border border-stone-200 rounded-sm px-3 py-2 text-xs text-[#3A1C0E] placeholder-stone-400 focus:outline-none focus:ring-2 focus:ring-[#F26522]"
                />
                <button
                  type="submit"
                  disabled={isSubmittingComment}
                  className="bg-[#F26522] hover:bg-[#D85416] text-white font-semibold px-3.5 py-2 rounded-sm text-xs shadow-2xs flex items-center gap-1 cursor-pointer disabled:opacity-50"
                >
                  <Send size={14} />
                  <span>{isSubmittingComment ? 'Posting...' : 'Send'}</span>
                </button>
              </form>
            </div>

          </div>

        </div>
      </div>

      <AuthPromptModal
        isOpen={isAuthPromptOpen}
        onClose={() => setIsAuthPromptOpen(false)}
        actionName="comment on artwork"
      />
    </>
  );
}
