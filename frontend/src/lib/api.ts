const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000/api';

async function handleResponse(response: Response) {
  const data = await response.json();
  if (!response.ok) {
    const errorMsg = data.message || 'Something went wrong';
    throw new Error(Array.isArray(errorMsg) ? errorMsg.join(', ') : errorMsg);
  }
  return data;
}

// --- AUTH APIS ---

export async function registerApi(registerData: { username: string; email: string; password: string }) {
  const res = await fetch(`${API_URL}/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(registerData),
  });
  return handleResponse(res);
}

export async function verifyEmailApi(data: { email: string; code: string }) {
  const res = await fetch(`${API_URL}/auth/verify-email`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  return handleResponse(res);
}

export async function resendVerificationApi(email: string) {
  const res = await fetch(`${API_URL}/auth/resend-verification`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email }),
  });
  return handleResponse(res);
}

export async function loginApi(loginData: { email: string; password: string }) {
  const res = await fetch(`${API_URL}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(loginData),
  });
  return handleResponse(res);
}

export async function getMeApi(token: string) {
  const res = await fetch(`${API_URL}/auth/me`, {
    method: 'GET',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
  });
  return handleResponse(res);
}

// --- POSTS & FILE UPLOAD APIS ---

export async function uploadImageApi(file: File, token: string) {
  const formData = new FormData();
  formData.append('file', file);

  const res = await fetch(`${API_URL}/posts/upload`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
    },
    body: formData,
  });
  return handleResponse(res);
}

export async function uploadProfileImageApi(file: File, token: string) {
  const formData = new FormData();
  formData.append('file', file);

  const res = await fetch(`${API_URL}/users/upload`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
    },
    body: formData,
  });
  return handleResponse(res);
}

export async function checkAllPostApi() {
  const res = await fetch(`${API_URL}/posts`, {
    method: 'GET',
    headers: { 'Content-Type': 'application/json' },
  });
  return handleResponse(res);
}

export async function createPostApi(postData: { caption: string; imageUrl: string }, token: string) {
  const res = await fetch(`${API_URL}/posts`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(postData),
  });
  return handleResponse(res);
}

export async function toggleLikeApi(postId: string, token: string) {
  const res = await fetch(`${API_URL}/posts/${postId}/like`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
  });
  return handleResponse(res);
}

export async function addCommentApi(postId: string, commentData: { content: string }, token: string) {
  const res = await fetch(`${API_URL}/posts/${postId}/comment`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(commentData),
  });
  return handleResponse(res);
}

export async function getPostCommentsApi(postId: string) {
  const res = await fetch(`${API_URL}/posts/${postId}/comments`, {
    method: 'GET',
    headers: { 'Content-Type': 'application/json' },
  });
  return handleResponse(res);
}

// --- USER PROFILE & FOLLOW APIS ---

export async function getProfileApi(username: string) {
  const res = await fetch(`${API_URL}/users/profile?username=${encodeURIComponent(username)}`, {
    method: 'GET',
    headers: { 'Content-Type': 'application/json' },
  });
  return handleResponse(res);
}

export async function updateProfileApi(
  updateData: { bio?: string; location?: string; avatarUrl?: string; bannerUrl?: string },
  token: string,
) {
  const res = await fetch(`${API_URL}/users/profile`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(updateData),
  });
  return handleResponse(res);
}

export async function toggleFollowApi(targetUserId: string, token: string) {
  const res = await fetch(`${API_URL}/users/${targetUserId}/follow`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
  });
  return handleResponse(res);
}

export async function checkIsFollowingApi(targetUserId: string, token: string) {
  const res = await fetch(`${API_URL}/users/${targetUserId}/is-following`, {
    method: 'GET',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
  });
  return handleResponse(res);
}

export async function getFollowersApi(userId: string) {
  const res = await fetch(`${API_URL}/users/${userId}/followers`, {
    method: 'GET',
    headers: { 'Content-Type': 'application/json' },
  });
  return handleResponse(res);
}

export async function getFollowingApi(userId: string) {
  const res = await fetch(`${API_URL}/users/${userId}/following`, {
    method: 'GET',
    headers: { 'Content-Type': 'application/json' },
  });
  return handleResponse(res);
}

// --- NOTIFICATION APIS ---

export async function getNotificationsApi(token: string) {
  const res = await fetch(`${API_URL}/notifications`, {
    method: 'GET',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
  });
  return handleResponse(res);
}

export async function markNotificationReadApi(notificationId: string, token: string) {
  const res = await fetch(`${API_URL}/notifications/${notificationId}/read`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
  });
  return handleResponse(res);
}

export async function markAllNotificationsReadApi(token: string) {
  const res = await fetch(`${API_URL}/notifications/read-all`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
  });
  return handleResponse(res);
}

export async function clearAllNotificationsApi(token: string) {
  const res = await fetch(`${API_URL}/notifications/clear-all`, {
    method: 'DELETE',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
  });
  return handleResponse(res);
}

// --- PRODUCT / MARKETPLACE / INQUIRY APIS ---

export async function createProductApi(
  productData: {
    title: string;
    description?: string;
    price: number;
    imageUrl: string;
    creationTime?: string;
    stock?: number;
    category?: string;
  },
  token: string,
) {
  const res = await fetch(`${API_URL}/products`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(productData),
  });
  return handleResponse(res);
}

export async function getAllProductsApi(category?: string, location?: string) {
  const params = new URLSearchParams();
  if (category && category !== 'All') params.append('category', category);
  if (location && location.trim()) params.append('location', location.trim());

  const res = await fetch(`${API_URL}/products?${params.toString()}`, {
    method: 'GET',
    headers: { 'Content-Type': 'application/json' },
  });
  return handleResponse(res);
}

export async function getSellerProductsApi(sellerId: string) {
  const res = await fetch(`${API_URL}/products/seller/${sellerId}`, {
    method: 'GET',
    headers: { 'Content-Type': 'application/json' },
  });
  return handleResponse(res);
}

export async function deleteProductApi(productId: string, token: string) {
  const res = await fetch(`${API_URL}/products/${productId}`, {
    method: 'DELETE',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
  });
  return handleResponse(res);
}

export async function createInquiryApi(
  productId: string,
  inquiryData: {
    buyerEmail: string;
    shippingLocation: string;
    extraRequirements?: string;
    paymentMethod?: string;
  },
  token: string,
) {
  const res = await fetch(`${API_URL}/products/${productId}/inquire`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(inquiryData),
  });
  return handleResponse(res);
}

export async function getUserInquiriesApi(token: string) {
  const res = await fetch(`${API_URL}/products/inquiries/my-orders`, {
    method: 'GET',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
  });
  return handleResponse(res);
}

export async function updateInquiryStatusApi(
  inquiryId: string,
  statusData: {
    status: string;
    courierName?: string;
    trackingNumber?: string;
  },
  token: string,
) {
  const res = await fetch(`${API_URL}/products/inquiries/${inquiryId}/status`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(statusData),
  });
  return handleResponse(res);
}

//changes by me
export async function deletePostApi(postId: string, token:string){
  const res = await fetch(`${API_URL}/posts/${postId}`, {
    method: 'DELETE',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
  });
  return handleResponse(res);
}