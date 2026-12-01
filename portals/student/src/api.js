// All communication with the backend lives in this file.
// The backend address comes from VITE_API_URL (see .env.example); default is the local backend.
const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:4000';
// Main portal (home page + login for every role). "تسجيل خروج" sends the user back there.
export const MAIN_PORTAL_URL = import.meta.env.VITE_MAIN_PORTAL_URL || 'http://localhost:5174';

const TOKEN_KEY = 'coop_token';
const USER_KEY = 'coop_user';

export const getToken = () => localStorage.getItem(TOKEN_KEY);

export function getSavedUser() {
  try {
    return JSON.parse(localStorage.getItem(USER_KEY));
  } catch {
    return null;
  }
}

export function saveSession(token, user) {
  localStorage.setItem(TOKEN_KEY, token);
  localStorage.setItem(USER_KEY, JSON.stringify(user));
}

export function clearSession() {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
}

// Sign-in coming from the main portal: it opens this app as  <url>/#session=<base64 of {token,user}>
// (localStorage is not shared between different ports, so the session travels in the link).
export function consumeHashSession() {
  const match = window.location.hash.match(/session=([^&]+)/);
  if (!match) return;
  try {
    const { token, user } = JSON.parse(decodeURIComponent(atob(match[1])));
    if (token && user && user.role === 'STUDENT') saveSession(token, user);
  } catch {
    /* ignore a malformed link */
  }
  window.history.replaceState(null, '', window.location.pathname + window.location.search);
}

export class ApiError extends Error {
  constructor(status, message, details, data = {}) {
    super(message);
    this.status = status;
    this.details = details;
    this.code = data.code; // e.g. LOCATION_REQUIRED, OUT_OF_RANGE
    this.data = data;
  }
}

async function request(method, path, { body, formData } = {}) {
  const headers = {};
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body) headers['Content-Type'] = 'application/json';

  let res;
  try {
    res = await fetch(API_URL + path, {
      method,
      headers,
      body: formData ?? (body ? JSON.stringify(body) : undefined),
    });
  } catch {
    throw new ApiError(0, 'تعذر الاتصال بالخادم. تأكد من تشغيل الـ backend.');
  }

  let data = null;
  try {
    data = await res.json();
  } catch {
    /* empty body */
  }

  if (!res.ok) {
    // expired / invalid token -> send the user back to the login screen
    if (res.status === 401 && token && path !== '/auth/login') {
      clearSession();
      window.dispatchEvent(new Event('auth-expired'));
    }
    throw new ApiError(res.status, data?.error || 'حدث خطأ غير متوقع', data?.details, data || {});
  }
  return data;
}

export const api = {
  // auth
  login: (email, password) => request('POST', '/auth/login', { body: { email, password } }),

  // assignment (the student's placement: organization, supervisors, dates)
  assignments: () => request('GET', '/assignments?limit=100'),
  letter: (assignmentId) => request('GET', `/assignments/${assignmentId}/letter`),

  // opportunities and applications
  openOpportunities: () => request('GET', '/opportunities?status=OPEN&limit=100'),
  myApplications: () => request('GET', '/applications?limit=100'),
  apply: (opportunityId) => request('POST', '/applications', { body: { opportunityId } }),

  // attendance
  attendance: (assignmentId) => request('GET', `/assignments/${assignmentId}/attendance`),
  // coords: { latitude, longitude, accuracy } from the browser (checked against the training site)
  checkIn: (assignmentId, coords = {}) => request('POST', '/attendance/check-in', { body: { assignmentId, ...coords } }),
  checkOut: (assignmentId, coords = {}) => request('POST', '/attendance/check-out', { body: { assignmentId, ...coords } }),

  // reports
  reports: () => request('GET', '/reports?limit=100'),
  submitReport: (data) => request('POST', '/reports', { body: data }),
  // edit a SUBMITTED report, or fix a REJECTED one -> it goes back to the supervisor for review
  updateReport: (id, data) => request('PATCH', `/reports/${id}`, { body: data }),

  // after the training: final grade (404 until the academic supervisor sets it) and post-training employment
  finalGrade: (assignmentId) => request('GET', `/final-grades/${assignmentId}`),
  recordEmployment: (assignmentId, data) => request('PATCH', `/assignments/${assignmentId}/employment`, { body: data }),

  // download a file (report / message attachment) with the login token, then save it
  downloadAttachment: async (id, fileName) => {
    const res = await fetch(`${API_URL}/attachments/${id}`, { headers: { Authorization: `Bearer ${getToken()}` } });
    if (!res.ok) throw new ApiError(res.status, 'تعذر تحميل الملف');
    const url = URL.createObjectURL(await res.blob());
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName || 'file';
    a.click();
    URL.revokeObjectURL(url);
  },

  // notifications
  notifications: () => request('GET', '/notifications?limit=50'),
  markRead: (id) => request('PATCH', `/notifications/${id}/read`),
  markAllRead: () => request('PATCH', '/notifications/read-all'),

  // messages to the academic supervisor (+ optional file such as a proof image / PDF)
  uploadAttachment: (file) => {
    const formData = new FormData();
    formData.append('file', file);
    return request('POST', '/attachments', { formData });
  },
  sendMessage: (data) => request('POST', '/messages', { body: data }),
  // conversation with the academic supervisor (oldest first; opening it marks their messages as read)
  thread: (userId) => request('GET', `/messages/with/${userId}?limit=100`),
  unreadMessages: () => request('GET', '/messages/unread-count'),

  // notes the academic supervisor wrote about the training (newest first)
  notes: (assignmentId) => request('GET', `/assignments/${assignmentId}/notes`),

  // tasks given by the training provider / academic supervisor
  tasks: (assignmentId) => request('GET', `/tasks?assignmentId=${assignmentId}`),
  setTaskStatus: (id, status, studentNote) =>
    request('PATCH', `/tasks/${id}/status`, { body: { status, ...(studentNote && { studentNote }) } }),

  // documented activities (with an optional PNG / JPG photo uploaded first via uploadAttachment)
  activities: (assignmentId) => request('GET', `/activities?assignmentId=${assignmentId}`),
  addActivity: (data) => request('POST', '/activities', { body: data }),
  deleteActivity: (id) => request('DELETE', `/activities/${id}`),

  // an image needs the login token, so it is fetched and shown through a temporary blob: URL
  attachmentObjectUrl: async (id) => {
    const res = await fetch(`${API_URL}/attachments/${id}`, { headers: { Authorization: `Bearer ${getToken()}` } });
    if (!res.ok) throw new ApiError(res.status, 'تعذر تحميل الصورة');
    return URL.createObjectURL(await res.blob());
  },

  // profile
  me: () => request('GET', '/auth/me'),
  updateProfile: (data) => request('PATCH', '/auth/profile', { body: data }),
  changePassword: (currentPassword, newPassword) =>
    request('PATCH', '/auth/password', { body: { currentPassword, newPassword } }),
};


// Asks the browser for the position: high accuracy first, then a quicker low-accuracy attempt.
// Errors are Arabic and say what to fix (permission, the device's location services, or a timeout).
function geoMessage(err, purpose) {
  if (err.code === 1) return `تم رفض إذن الموقع. اضغط على أيقونة القفل بجانب الرابط واسمح بـ «الموقع»، ثم حاول مرة أخرى. ${purpose}`;
  if (err.code === 2) return 'الجهاز لم يحدد موقعك: فعّل خدمات الموقع للمتصفح من إعدادات النظام (الخصوصية والأمان ← خدمات الموقع)، وتأكد من تشغيل الواي فاي، ثم أعد تشغيل المتصفح وحاول مرة أخرى.';
  return 'استغرق تحديد موقعك وقتاً أطول من المتوقع. تأكد من تشغيل الواي فاي وحاول مرة أخرى.';
}
function getPosition(purpose) {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error('المتصفح لا يدعم تحديد الموقع.'));
      return;
    }
    const fail = (err) => reject(new Error(geoMessage(err, purpose)));
    navigator.geolocation.getCurrentPosition(
      (p) => resolve(p.coords),
      (err) => {
        if (err.code === 1) { fail(err); return; }
        // retry without high accuracy (faster, works with Wi-Fi positioning only)
        navigator.geolocation.getCurrentPosition((p) => resolve(p.coords), fail, { enableHighAccuracy: false, timeout: 20000, maximumAge: 60000 });
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
    );
  });
}

// The trainee's position for attendance. Resolves to {} when the training site has no location on the map.
export async function attendancePosition(opportunity) {
  if (opportunity?.latitude == null || opportunity?.longitude == null) return {};
  const c = await getPosition('الحضور يُقبل من موقع التدريب فقط.');
  return { latitude: c.latitude, longitude: c.longitude, accuracy: c.accuracy };
}

// Arabic text for attendance errors (geofence and the usual ones)
export function attendanceErrorAr(err) {
  if (err.code === 'OUT_OF_RANGE') {
    const d = err.data.distance;
    const far = d >= 1000 ? `${(d / 1000).toFixed(1)} كم` : `${d} متر`;
    return `أنت خارج نطاق موقع التدريب: تبعد ${far} عن موقع جهة التدريب، والمسموح ${err.data.radius} متر. سجّل حضورك من مقر التدريب.`;
  }
  if (err.code === 'LOCATION_REQUIRED') return 'يجب تحديد موقعك لتسجيل الحضور.';
  const known = {
    'You have already checked in today': 'سجلت حضورك اليوم مسبقاً.',
    'You have already checked out today': 'سجلت انصرافك اليوم مسبقاً.',
    'Your training has not started yet': 'لم تبدأ فترة تدريبك بعد.',
    'Your training period has ended': 'انتهت فترة تدريبك.',
  };
  return known[err.message] || err.message;
}
