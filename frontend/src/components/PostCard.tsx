'use client';

import { useState } from 'react';
import { toggleLikeApi, addCommentApi, getPostCommentsApi } from '@/lib/api';
import { useAuth } from '@/context/AuthContext';

interface PostCardProps {
  post: {
    id: string;
    caption: string;
    imageUrl: string;
    likesCount: number;
    commentsCount: number;
    createdAt: string;
    author: {
      id: string;
      username: string;
      avatarUrl?: string;
    };
  };
}

export default function PostCard({ post }: PostCardProps) {
  const { token, user } = useAuth();
  const [likesCount, setLikesCount] = useState(post.likesCount);
  const [isLiked, setIsLiked] = useState(false);
  const [isFollowing, setIsFollowing] = useState(false);
  const [showComments, setShowComments] = useState(false);
  const [comments, setComments] = useState<any[]>([]);
  const [newComment, setNewComment] = useState('');
  const [commentsCount, setCommentsCount] = useState(post.commentsCount);
  const [isLoadingComments, setIsLoadingComments] = useState(false);

  const handleLike = async () => {
    if (!token) return;
    try {
      const res = await toggleLikeApi(post.id, token);
      setIsLiked(res.liked);
      setLikesCount(res.likesCount);
    } catch (err) {
      console.error('Failed to toggle like', err);
    }
  };

  const toggleCommentsSection = async () => {
    if (!showComments && comments.length === 0) {
      setIsLoadingComments(true);
      try {
        const fetchedComments = await getPostCommentsApi(post.id);
        setComments(fetchedComments);
      } catch (err) {
        console.error('Failed to fetch comments', err);
      } finally {
        setIsLoadingComments(false);
      }
    }
    setShowComments(!showComments);
  };

  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!token || !newComment.trim()) return;

    try {
      const created = await addCommentApi(post.id, { content: newComment }, token);
      setComments([...comments, created]);
      setCommentsCount(commentsCount + 1);
      setNewComment('');
    } catch (err) {
      console.error('Failed to post comment', err);
    }
  };

  return (
    <article className="bg-white border border-slate-200 rounded-3xl overflow-hidden shadow-sm hover:shadow-md transition-all space-y-3">
      {/* Post Header: Author Avatar, Username & Follow Button */}
      <div className="p-4 pb-0 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-full bg-amber-400 text-black font-extrabold flex items-center justify-center text-sm shadow-sm">
            {post.author?.username ? post.author.username.charAt(0).toUpperCase() : 'A'}
          </div>
          <div>
            <h3 className="font-extrabold text-sm text-slate-900 leading-none hover:underline cursor-pointer">
              @{post.author?.username || 'artist'}
            </h3>
            <span className="text-[10px] text-slate-400 font-medium">
              {new Date(post.createdAt).toLocaleDateString()}
            </span>
          </div>
        </div>

        {/* Follow Button (Shown only if post belongs to another artist) */}
        {user && post.author?.id && user.id !== post.author.id && (
          <button
            onClick={() => setIsFollowing(!isFollowing)}
            className={`px-3.5 py-1.5 rounded-full text-xs font-extrabold transition-all cursor-pointer ${
              isFollowing
                ? 'bg-slate-100 text-slate-600 border border-slate-300'
                : 'bg-amber-400 hover:bg-amber-300 text-black shadow-xs'
            }`}
          >
            {isFollowing ? 'Following' : '+ Follow'}
          </button>
        )}
      </div>

      {/* Post Caption */}
      {post.caption && (
        <p className="px-4 text-xs text-slate-700 leading-relaxed font-medium">
          {post.caption}
        </p>
      )}

      {/* Post Artwork Image */}
      <div className="bg-slate-100 max-h-[500px] flex items-center justify-center overflow-hidden">
        <img
          src={post.imageUrl}
          alt={post.caption || 'Artist Artwork'}
          className="w-full object-cover max-h-[500px]"
          onError={(e) => {
            (e.target as HTMLElement).style.display = 'none';
          }}
        />
      </div>

      {/* Post Action Buttons (Like & Comment) */}
      <div className="px-4 pb-4 flex items-center justify-between border-t border-slate-100 pt-3 text-xs font-bold text-slate-600">
        <div className="flex items-center gap-4">
          <button
            onClick={handleLike}
            className={`flex items-center gap-1.5 transition-colors cursor-pointer ${
              isLiked ? 'text-red-500 font-black' : 'hover:text-red-500'
            }`}
          >
            <span className="text-base">{isLiked ? '❤️' : '🤍'}</span>
            <span>{likesCount} Likes</span>
          </button>

          <button
            onClick={toggleCommentsSection}
            className="flex items-center gap-1.5 hover:text-indigo-600 transition-colors cursor-pointer"
          >
            <span className="text-base">💬</span>
            <span>{commentsCount} Comments</span>
          </button>
        </div>
      </div>

      {/* Comments Drawer Section */}
      {showComments && (
        <div className="bg-slate-50 border-t border-slate-200 p-4 space-y-3">
          <h4 className="text-xs font-extrabold text-slate-700 uppercase tracking-wider">
            Comments
          </h4>

          {isLoadingComments ? (
            <p className="text-xs text-slate-400">Loading comments...</p>
          ) : comments.length === 0 ? (
            <p className="text-xs text-slate-400 italic">No comments yet. Be the first!</p>
          ) : (
            <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
              {comments.map((c) => (
                <div key={c.id} className="bg-white p-2.5 rounded-xl border border-slate-200 text-xs space-y-0.5">
                  <span className="font-bold text-slate-900">@{c.author?.username || 'user'}: </span>
                  <span className="text-slate-700">{c.content}</span>
                </div>
              ))}
            </div>
          )}

          {/* Add Comment Input */}
          {user && (
            <form onSubmit={handleAddComment} className="flex gap-2 pt-1">
              <input
                type="text"
                required
                value={newComment}
                onChange={(e) => setNewComment(e.target.value)}
                placeholder="Write a comment..."
                className="flex-1 bg-white border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-900 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-400"
              />
              <button
                type="submit"
                className="bg-amber-400 hover:bg-amber-300 text-black font-extrabold px-3 py-2 rounded-xl text-xs shadow-sm cursor-pointer"
              >
                Send
              </button>
            </form>
          )}
        </div>
      )}
    </article>
  );
}
