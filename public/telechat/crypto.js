/**
 * TeleChat E2E Crypto & XSS Sanitization Helpers
 * Derives per-room AES-GCM-256 keys using PBKDF2 (Web Crypto API)
 * and enforces strict color / data-URL allowlists.
 */

export const DEFAULT_PALETTE = [
  '#5288c1',
  '#65c466',
  '#e07153',
  '#b660cd',
  '#e69c24',
  '#2f96b4'
];

const HEX_COLOR_RE = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;
const SAFE_DATA_URL_RE = /^data:(image\/(png|jpeg|webp|gif)|audio\/[a-z0-9.+-]+|application\/pdf);base64,[A-Za-z0-9+/=]+$/i;
const SAFE_IMAGE_DATA_URL_RE = /^data:image\/(png|jpeg|webp|gif);base64,[A-Za-z0-9+/=]+$/i;
const SAFE_AUDIO_DATA_URL_RE = /^data:audio\/[a-z0-9.+-]+;base64,[A-Za-z0-9+/=]+$/i;

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();
const roomKeyCache = new Map();

export function normalizeRoomCode(roomCode) {
  return String(roomCode || 'TELE-CHAT').trim().toUpperCase().replace(/\s+/g, '-');
}

export function sanitizeColor(color, fallback = DEFAULT_PALETTE[0]) {
  if (typeof color === 'string') {
    const trimmed = color.trim();
    if (HEX_COLOR_RE.test(trimmed)) return trimmed;
  }
  return fallback;
}

export function isSafeDataUrl(url) {
  return typeof url === 'string' && SAFE_DATA_URL_RE.test(url.trim());
}

export function isSafeImageDataUrl(url) {
  return typeof url === 'string' && SAFE_IMAGE_DATA_URL_RE.test(url.trim());
}

export function isSafeAudioDataUrl(url) {
  return typeof url === 'string' && SAFE_AUDIO_DATA_URL_RE.test(url.trim());
}

export function isCryptoAvailable() {
  return typeof globalThis !== 'undefined' &&
    Boolean(globalThis.crypto && globalThis.crypto.subtle && globalThis.crypto.getRandomValues);
}

function bytesToBase64(bytes) {
  const chunkSize = 0x8000;
  const chunks = [];
  for (let i = 0; i < bytes.length; i += chunkSize) {
    chunks.push(String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize)));
  }
  return btoa(chunks.join(''));
}

function base64ToBytes(b64) {
  const bin = atob(b64);
  const len = bin.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return bytes;
}

export async function deriveRoomKey(roomCode) {
  if (!isCryptoAvailable()) {
    throw new Error('Web Crypto API unavailable');
  }
  const normalized = normalizeRoomCode(roomCode);
  if (roomKeyCache.has(normalized)) {
    return roomKeyCache.get(normalized);
  }

  const keyPromise = (async () => {
    const keyMaterial = await globalThis.crypto.subtle.importKey(
      'raw',
      textEncoder.encode(normalized),
      { name: 'PBKDF2' },
      false,
      ['deriveKey']
    );

    return globalThis.crypto.subtle.deriveKey(
      {
        name: 'PBKDF2',
        salt: textEncoder.encode(`telechat-e2e-v1:${normalized}`),
        iterations: 100000,
        hash: 'SHA-256'
      },
      keyMaterial,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );
  })();

  roomKeyCache.set(normalized, keyPromise);
  try {
    return await keyPromise;
  } catch (err) {
    roomKeyCache.delete(normalized);
    throw err;
  }
}

async function encryptObject(obj, roomCode, aadText) {
  const key = await deriveRoomKey(roomCode);
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const plaintext = textEncoder.encode(JSON.stringify(obj));
  const params = { name: 'AES-GCM', iv };
  if (aadText) {
    params.additionalData = textEncoder.encode(aadText);
  }
  const cipherBuf = await globalThis.crypto.subtle.encrypt(params, key, plaintext);
  return {
    v: 1,
    alg: 'AES-GCM',
    kdf: 'PBKDF2',
    iv: bytesToBase64(iv),
    data: bytesToBase64(new Uint8Array(cipherBuf))
  };
}

async function decryptObject(envelope, roomCode, aadText) {
  const key = await deriveRoomKey(roomCode);
  const iv = base64ToBytes(envelope.iv);
  const ciphertext = base64ToBytes(envelope.data);
  const params = { name: 'AES-GCM', iv };
  if (aadText) {
    params.additionalData = textEncoder.encode(aadText);
  }
  try {
    const plainBuf = await globalThis.crypto.subtle.decrypt(params, key, ciphertext);
    return JSON.parse(textDecoder.decode(plainBuf));
  } catch (err) {
    if (aadText) {
      const plainBuf = await globalThis.crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, ciphertext);
      return JSON.parse(textDecoder.decode(plainBuf));
    }
    throw err;
  }
}

/**
 * Encrypts message content and sender metadata into an E2E envelope
 * while keeping minimal routing metadata (`id`, `timestamp`, `status`, `reactions`).
 */
export async function encryptMessagePayload(msg, roomCode) {
  if (!isCryptoAvailable()) {
    return { ...msg };
  }

  const normalized = normalizeRoomCode(roomCode);
  const sensitivePayload = {
    senderId: msg.senderId,
    senderName: msg.senderName,
    senderColor: sanitizeColor(msg.senderColor, DEFAULT_PALETTE[0]),
    text: msg.text || '',
    attachment: msg.attachment || null
  };

  const e2e = await encryptObject(sensitivePayload, normalized, `${normalized}:${msg.id}`);
  return {
    id: msg.id,
    timestamp: msg.timestamp,
    status: msg.status || 'sent',
    reactions: msg.reactions || {},
    text: '',
    e2e
  };
}

/**
 * Decrypts incoming wire messages if E2E-wrapped, or passes through legacy
 * unencrypted messages safely with normalized/sanitized fields.
 */
export async function decryptMessagePayload(wireMsg, roomCode) {
  if (!wireMsg || typeof wireMsg !== 'object') return null;

  const normalized = normalizeRoomCode(roomCode);
  if (wireMsg.e2e && typeof wireMsg.e2e.iv === 'string' && typeof wireMsg.e2e.data === 'string') {
    try {
      const plain = await decryptObject(wireMsg.e2e, normalized, `${normalized}:${wireMsg.id}`);
      return {
        id: wireMsg.id,
        timestamp: wireMsg.timestamp || Date.now(),
        status: wireMsg.status || 'sent',
        reactions: wireMsg.reactions || {},
        updatedAt: wireMsg.updatedAt || wireMsg.timestamp || Date.now(),
        senderId: typeof plain.senderId === 'string' ? plain.senderId : 'unknown',
        senderName: typeof plain.senderName === 'string' ? plain.senderName : 'Usuario',
        senderColor: sanitizeColor(plain.senderColor, '#65c466'),
        text: typeof plain.text === 'string' ? plain.text : '',
        attachment: plain.attachment || null,
        _e2eVerified: true
      };
    } catch (_err) {
      return {
        id: wireMsg.id,
        timestamp: wireMsg.timestamp || Date.now(),
        status: wireMsg.status || 'sent',
        reactions: wireMsg.reactions || {},
        updatedAt: wireMsg.updatedAt || wireMsg.timestamp || Date.now(),
        senderId: 'unknown',
        senderName: 'Mensaje cifrado',
        senderColor: '#7f91a4',
        text: '[Mensaje cifrado no legible con el código de sala actual]',
        attachment: null,
        _decryptError: true
      };
    }
  }

  // Handle legacy plaintext or attachment-only encrypted envelope { iv, data }
  let attachment = wireMsg.attachment || null;
  if (
    attachment &&
    attachment.dataUrl &&
    typeof attachment.dataUrl === 'object' &&
    typeof attachment.dataUrl.iv === 'string' &&
    typeof attachment.dataUrl.data === 'string'
  ) {
    try {
      const decDataUrl = await decryptObject(attachment.dataUrl, normalized, `${normalized}:${wireMsg.id}`);
      attachment = { ...attachment, dataUrl: typeof decDataUrl === 'string' ? decDataUrl : decDataUrl.dataUrl };
    } catch (_err) {
      attachment = { ...attachment, dataUrl: '' };
    }
  }

  return {
    ...wireMsg,
    senderColor: sanitizeColor(wireMsg.senderColor, '#65c466'),
    attachment,
    _e2eVerified: false
  };
}
