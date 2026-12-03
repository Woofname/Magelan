/**
 * Firebase Auth + 加鹽 PBKDF2-HMAC-SHA256 白名單驗證模組
 */
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  onAuthStateChanged
} from 'https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js';

const firebaseConfig = {
  apiKey: 'AIzaSyDMWmRswqGugxSUkMicYRcyx-FtowmUFXA',
  authDomain: 'mageland-51e9f.firebaseapp.com',
  projectId: 'mageland-51e9f',
  storageBucket: 'mageland-51e9f.firebasestorage.app',
  messagingSenderId: '726252407889',
  appId: '1:726252407889:web:6065fe68f3e54ee8fc3c70',
  measurementId: 'G-SZN7RBQR2T'
};

export const FALLBACK_AVATAR =
  'data:image/svg+xml,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="#25252d"/><circle cx="32" cy="24" r="11" fill="#d4af37"/><path d="M14 54c2-11 10-16 18-16s16 5 18 16" fill="#d4af37"/></svg>'
  );

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const provider = new GoogleAuthProvider();
provider.setCustomParameters({ prompt: 'select_account' });

export function maskEmail(email) {
  if (typeof email !== 'string' || !email.includes('@')) return '已驗證帳號';
  const [local, domain] = email.trim().split('@');
  if (!local || !domain) return '已驗證帳號';
  const visible = local.length <= 2 ? local[0] : local.slice(0, Math.min(3, local.length - 1));
  return `${visible}***@${domain}`;
}

export function getSafeAvatarUrl(photoURL) {
  if (typeof photoURL === 'string' && photoURL) {
    try {
      const parsed = new URL(photoURL);
      if (parsed.protocol === 'https:') return parsed.href;
    } catch (_) {}
  }
  return FALLBACK_AVATAR;
}

export function mapAuthError(code) {
  switch (code) {
    case 'auth/popup-closed-by-user':
      return '登入視窗已關閉，請重新點擊按鈕進行登入。';
    case 'auth/popup-blocked':
      return '瀏覽器封鎖了登入彈出視窗，請允許此網站顯示彈出視窗後再試。';
    case 'auth/network-request-failed':
      return '網路連線異常，請確認網路狀態後再試。';
    case 'auth/unauthorized-domain':
      return '目前網域尚未加入 Firebase 授權網域清單，請聯繫管理員設定。';
    case 'auth/too-many-requests':
      return '登入嘗試次數過多，請稍候片刻再試。';
    default:
      return 'Google 登入未能完成，請稍後再試或聯繫團長協助。';
  }
}

function hexToBytes(hex) {
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

function bytesToHex(buffer) {
  return Array.from(new Uint8Array(buffer))
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');
}

function constantTimeHexEquals(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

async function sha256(message) {
  const hashBuffer = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(message));
  return bytesToHex(hashBuffer);
}

async function pbkdf2Sha256(message, saltHex, iterations) {
  const baseKey = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(message),
    { name: 'PBKDF2' },
    false,
    ['deriveBits']
  );
  const derivedBits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: hexToBytes(saltHex), iterations, hash: 'SHA-256' },
    baseKey,
    256
  );
  return bytesToHex(derivedBits);
}

function hasMatchingHash(targetHex, list) {
  let matched = false;
  for (const candidate of list) {
    if (constantTimeHexEquals(targetHex, candidate)) matched = true;
  }
  return matched;
}

export async function verifyWhitelist(email) {
  try {
    if (typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      return false;
    }
    const cleanEmail = email.trim().toLowerCase();
    const res = await fetch('./whitelist.json?t=' + Date.now(), { cache: 'no-store' });
    if (!res.ok) return false;
    const data = await res.json();

    if (
      !data ||
      typeof data !== 'object' ||
      data.version !== 2 ||
      data.kdf !== 'PBKDF2-HMAC-SHA256' ||
      typeof data.iterations !== 'number' ||
      !Number.isInteger(data.iterations) ||
      data.iterations < 100000 ||
      data.iterations > 2000000 ||
      typeof data.salt !== 'string' ||
      !/^[a-f0-9]{64}$/i.test(data.salt) ||
      !Array.isArray(data.hashes)
    ) {
      return false;
    }

    const saltHex = data.salt.toLowerCase();
    const validHashes = data.hashes
      .filter(h => typeof h === 'string' && /^[a-f0-9]{64}$/i.test(h.trim()))
      .map(h => h.trim().toLowerCase());

    const derived = await pbkdf2Sha256(cleanEmail, saltHex, data.iterations);
    if (hasMatchingHash(derived, validHashes)) return true;

    if (Array.isArray(data.legacyHashes) && data.legacyHashes.length > 0) {
      const validLegacy = data.legacyHashes
        .filter(h => typeof h === 'string' && /^[a-f0-9]{64}$/i.test(h.trim()))
        .map(h => h.trim().toLowerCase());
      if (validLegacy.length > 0) {
        const legacyDerived = await pbkdf2Sha256(await sha256(cleanEmail), saltHex, data.iterations);
        if (hasMatchingHash(legacyDerived, validLegacy)) return true;
      }
    }

    return false;
  } catch (_) {
    return false;
  }
}

export async function loginWithGoogle() {
  return signInWithPopup(auth, provider);
}

export async function logoutUser() {
  return signOut(auth);
}

export function initAuthObserver({ onChecking, onAuthorized, onUnauthorized, onSignedOut }) {
  return onAuthStateChanged(auth, async (user) => {
    if (!user) {
      onSignedOut();
      return;
    }
    onChecking();
    const isVerified = user.emailVerified === true && Boolean(user.email);
    const isAllowed = isVerified ? await verifyWhitelist(user.email) : false;

    if (isAllowed) {
      onAuthorized({
        displayName: user.displayName || '冒險者',
        maskedEmail: maskEmail(user.email),
        avatarUrl: getSafeAvatarUrl(user.photoURL)
      });
    } else {
      const reason = !isVerified
        ? '您的 Google 帳號信箱尚未完成驗證，無法存取本站。'
        : `存取被拒：帳號 (${maskEmail(user.email)}) 尚未列入團友白名單，請聯繫團長開通權限。`;
      await signOut(auth);
      onUnauthorized(reason);
    }
  });
}
