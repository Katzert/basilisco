/**
 * TeleChat - Telegram-Inspired Modern Chat Engine (ES Module)
 * Real-Time WebRTC P2P, Resumable Server SSE, IndexedDB & E2E AES-GCM Encryption
 */

import {
  DEFAULT_PALETTE,
  normalizeRoomCode,
  sanitizeColor,
  isSafeDataUrl,
  isSafeImageDataUrl,
  isSafeAudioDataUrl,
  isCryptoAvailable,
  encryptMessagePayload,
  decryptMessagePayload
} from './crypto.js';
import {
  loadRoomHistory,
  saveRoomHistory,
  clearRoomHistory
} from './db.js';

const STORAGE_PREFIX = 'telechat_v1_';
const MAX_FILE_BYTES = Math.floor(3.5 * 1024 * 1024); // 3.5 MB
const MAX_SAFE_RAW_ATTACHMENT_BYTES = Math.floor(2.4 * 1024 * 1024); // Room for E2E base64 overhead < 3.5 MB
const MAX_VOICE_BYTES = Math.floor(2.5 * 1024 * 1024); // 2.5 MB
const MAX_PAYLOAD_BYTES = Math.floor(3.5 * 1024 * 1024); // Keep below Vercel 4.5 MB limit
const MAX_PEER_RETRIES = 10;
const SSE_BACKOFF_BASE_MS = 1000;
const SSE_BACKOFF_MAX_MS = 30000;
const CLOUD_POLL_INTERVAL_MS = 3000;
const SYNC_LOOKBACK_MS = 5000;
const PEER_HEALTH_INTERVAL_MS = 18000;
const SVG_NS = 'http://www.w3.org/2000/svg';

// --- Web Audio Synthesizer for Sound Effects ---
const SoundFX = {
  ctx: null,
  init() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) this.ctx = new AudioCtx();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  },
  playSend() {
    try {
      this.init();
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(420, this.ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(840, this.ctx.currentTime + 0.08);
      gain.gain.setValueAtTime(0.12, this.ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + 0.08);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start();
      osc.stop(this.ctx.currentTime + 0.08);
    } catch (_err) {}
  },
  playReceive() {
    try {
      this.init();
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(587.33, this.ctx.currentTime);
      osc.frequency.setValueAtTime(880.0, this.ctx.currentTime + 0.07);
      gain.gain.setValueAtTime(0.15, this.ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + 0.22);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start();
      osc.stop(this.ctx.currentTime + 0.22);
    } catch (_err) {}
  },
  playRecordStart() {
    try {
      this.init();
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(440, this.ctx.currentTime);
      osc.frequency.setValueAtTime(660, this.ctx.currentTime + 0.06);
      gain.gain.setValueAtTime(0.1, this.ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + 0.12);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start();
      osc.stop(this.ctx.currentTime + 0.12);
    } catch (_err) {}
  }
};

// --- Application State ---
const state = {
  currentUser: {
    id: '',
    name: '',
    color: DEFAULT_PALETTE[0],
    avatar: ''
  },
  currentRoom: '',
  recentRooms: [],
  messages: [],
  peers: new Map(), // peerId -> DataConnection
  connectedPeersInfo: new Map(), // peerKey -> { name, color }
  isHost: false,
  peerInstance: null,
  peerRetryTimer: null,
  cloudPollTimer: null,
  peerHealthTimer: null,
  broadcastChannel: null,
  eventSource: null,
  sseReconnectTimer: null,
  sseRetryAttempt: 0,
  lastServerSyncTs: 0,
  serverPersistent: null,
  initialSyncDone: false,
  pendingOutbox: new Map(), // msgId -> { room, wireMsg }
  lastLifecycleSyncAt: 0,
  seenOps: new Set(),
  pendingAttachment: null,
  mediaRecorder: null,
  audioChunks: [],
  recordStartTime: 0,
  recordInterval: null,
  remoteTypingTimeout: null,
  searchMatches: [],
  currentSearchIndex: -1
};

// --- DOM Elements Cache ---
const dom = {
  html: document.documentElement,
  themeToggleBtn: document.getElementById('theme-toggle-btn'),
  sidebar: document.getElementById('sidebar'),
  sidebarToggleBtn: document.getElementById('sidebar-toggle-btn'),
  menuBtn: document.getElementById('menu-btn'),
  searchInput: document.getElementById('search-input'),
  newRoomBtn: document.getElementById('new-room-btn'),
  joinRoomBtn: document.getElementById('join-room-btn'),
  chatList: document.getElementById('chat-list'),

  // Self Profile bar
  myAvatarPreview: document.getElementById('my-avatar-preview'),
  myDisplayName: document.getElementById('my-display-name'),
  openProfileBtn: document.getElementById('open-profile-btn'),

  // Chat Header
  headerAvatar: document.getElementById('header-avatar'),
  headerRoomName: document.getElementById('header-room-name'),
  headerPeersBadge: document.getElementById('header-peers-badge'),
  headerStatusText: document.getElementById('header-status-text'),
  headerStatusIndicator: document.getElementById('header-status-indicator'),
  toggleSearchBtn: document.getElementById('toggle-search-btn'),
  shareCodeBtn: document.getElementById('share-code-btn'),
  roomCodeBadge: document.getElementById('room-code-badge'),
  clearChatBtn: document.getElementById('clear-chat-btn'),

  // In-Chat Search
  chatSearchBar: document.getElementById('chat-search-bar'),
  inChatSearchInput: document.getElementById('in-chat-search-input'),
  searchMatchesCount: document.getElementById('search-matches-count'),
  searchPrevBtn: document.getElementById('search-prev-btn'),
  searchNextBtn: document.getElementById('search-next-btn'),
  closeSearchBtn: document.getElementById('close-search-btn'),

  // E2E Notice
  e2eNoticeTitle: document.getElementById('e2e-notice-title'),
  e2eNoticeDesc: document.getElementById('e2e-notice-desc'),

  // Feed & Messages
  messagesContainer: document.getElementById('messages-container'),
  typingIndicatorBar: document.getElementById('typing-indicator-bar'),
  typingText: document.getElementById('typing-text'),

  // Attachment Preview
  attachmentPreviewBar: document.getElementById('attachment-preview-bar'),
  previewItemContent: document.getElementById('preview-item-content'),
  cancelAttachmentBtn: document.getElementById('cancel-attachment-btn'),

  // Input area
  messageInput: document.getElementById('message-input'),
  actionBtn: document.getElementById('action-btn'),
  micIcon: document.querySelector('.mic-icon'),
  sendIcon: document.querySelector('.send-icon'),

  // Attachments
  attachBtn: document.getElementById('attach-btn'),
  attachMenu: document.getElementById('attach-menu'),
  imageFileInput: document.getElementById('image-file-input'),
  docFileInput: document.getElementById('doc-file-input'),
  audioFileInput: document.getElementById('audio-file-input'),

  // Voice recording
  voiceRecordingOverlay: document.getElementById('voice-recording-overlay'),
  recordingTimer: document.getElementById('recording-timer'),
  cancelVoiceBtn: document.getElementById('cancel-voice-btn'),

  // Emojis
  emojiBtn: document.getElementById('emoji-btn'),
  quickEmojisMenu: document.getElementById('quick-emojis-menu'),

  // Modals & Dialogs
  roomModal: document.getElementById('room-modal'),
  closeRoomModal: document.getElementById('close-room-modal'),
  modalRoomCode: document.getElementById('modal-room-code'),
  copyCodeDirect: document.getElementById('copy-code-direct'),
  copyLinkDirect: document.getElementById('copy-link-direct'),
  joinRoomForm: document.getElementById('join-room-form'),
  roomCodeInput: document.getElementById('room-code-input'),
  createRandomRoomBtn: document.getElementById('create-random-room-btn'),

  profileModal: document.getElementById('profile-modal'),
  closeProfileModal: document.getElementById('close-profile-modal'),
  profileModalAvatar: document.getElementById('profile-modal-avatar'),
  avatarColorPalette: document.getElementById('avatar-color-palette'),
  userDisplayNameInput: document.getElementById('user-display-name-input'),
  userIdReadonly: document.getElementById('user-id-readonly'),
  saveProfileBtn: document.getElementById('save-profile-btn'),

  confirmClearDialog: document.getElementById('confirm-clear-dialog'),
  closeClearDialog: document.getElementById('close-clear-dialog'),
  cancelClearBtn: document.getElementById('cancel-clear-btn'),
  confirmClearBtn: document.getElementById('confirm-clear-btn'),

  // Lightbox & Drag Overlay
  lightboxOverlay: document.getElementById('lightbox-overlay'),
  lightboxImage: document.getElementById('lightbox-image'),
  lightboxDownloadLink: document.getElementById('lightbox-download-link'),
  closeLightboxBtn: document.getElementById('close-lightbox-btn'),
  dragDropOverlay: document.getElementById('drag-drop-overlay'),
  toastContainer: document.getElementById('toast-container')
};

// --- SVG Icon Builder (Zero UI Chrome Emojis, Safe DOM Nodes) ---
function createSvgIcon(kind, size = 18) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('aria-hidden', 'true');

  const addEl = (tag, attrs) => {
    const el = document.createElementNS(SVG_NS, tag);
    Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, String(v)));
    svg.appendChild(el);
  };

  if (kind === 'doc') {
    addEl('path', { d: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z' });
    addEl('polyline', { points: '14 2 14 8 20 8' });
  } else if (kind === 'download') {
    addEl('path', { d: 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4' });
    addEl('polyline', { points: '7 10 12 15 17 10' });
    addEl('line', { x1: 12, y1: 15, x2: 12, y2: 3 });
  } else if (kind === 'play') {
    svg.setAttribute('fill', 'currentColor');
    svg.setAttribute('stroke', 'none');
    addEl('polygon', { points: '6 4 20 12 6 20 6 4' });
  } else if (kind === 'pause') {
    svg.setAttribute('fill', 'currentColor');
    svg.setAttribute('stroke', 'none');
    addEl('rect', { x: 6, y: 4, width: 4, height: 16 });
    addEl('rect', { x: 14, y: 4, width: 4, height: 16 });
  }
  return svg;
}

// --- Helpers & Utilities ---
function showToast(text, duration = 3000) {
  const toast = document.createElement('div');
  toast.className = 'toast';
  toast.textContent = text;
  dom.toastContainer.appendChild(toast);
  setTimeout(() => {
    toast.classList.add('toast-leaving');
    setTimeout(() => toast.remove(), 220);
  }, duration);
}

function formatTime(timestamp) {
  const date = new Date(timestamp || Date.now());
  const hours = date.getHours().toString().padStart(2, '0');
  const minutes = date.getMinutes().toString().padStart(2, '0');
  return `${hours}:${minutes}`;
}

function formatFileSize(bytes) {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1048576) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1048576).toFixed(1)} MB`;
}

function generateRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = 'TELE-';
  for (let i = 0; i < 4; i++) {
    code += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return code;
}

function getInitials(name) {
  if (!name) return 'TC';
  const parts = String(name).trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }
  return String(name).slice(0, 2).toUpperCase();
}

function rememberOp(opId) {
  if (!opId) return false;
  if (state.seenOps.has(opId)) return true;
  state.seenOps.add(opId);
  if (state.seenOps.size > 500) {
    const first = state.seenOps.values().next().value;
    state.seenOps.delete(first);
  }
  return false;
}

function prefersReducedMotion() {
  return typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Safely builds DOM nodes for **bold**, *italic*, `code`, and http(s) links
 * using strict DOM APIs.
 */
function appendFormattedText(container, text) {
  const tokenRe = /(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`|https?:\/\/[^\s<>"']+)/g;
  let lastIndex = 0;
  let match;

  while ((match = tokenRe.exec(text)) !== null) {
    if (match.index > lastIndex) {
      container.appendChild(document.createTextNode(text.slice(lastIndex, match.index)));
    }
    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**') && token.length > 4) {
      const el = document.createElement('strong');
      el.textContent = token.slice(2, -2);
      container.appendChild(el);
    } else if (token.startsWith('*') && token.endsWith('*') && token.length > 2) {
      const el = document.createElement('em');
      el.textContent = token.slice(1, -1);
      container.appendChild(el);
    } else if (token.startsWith('`') && token.endsWith('`') && token.length > 2) {
      const el = document.createElement('code');
      el.textContent = token.slice(1, -1);
      container.appendChild(el);
    } else if (/^https?:\/\//i.test(token)) {
      const link = document.createElement('a');
      link.href = token;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.textContent = token;
      container.appendChild(link);
    } else {
      container.appendChild(document.createTextNode(token));
    }
    lastIndex = tokenRe.lastIndex;
  }

  if (lastIndex < text.length) {
    container.appendChild(document.createTextNode(text.slice(lastIndex)));
  }
}

function updateE2ENotice() {
  if (!dom.e2eNoticeTitle || !dom.e2eNoticeDesc) return;
  if (isCryptoAvailable()) {
    dom.e2eNoticeTitle.textContent = 'Cifrado E2E por Código de Sala (AES-GCM)';
    dom.e2eNoticeDesc.textContent =
      'Los mensajes, alias y adjuntos se cifran en tu navegador (PBKDF2 + AES-GCM) con el código de sala antes de enviarse.';
  } else {
    dom.e2eNoticeTitle.textContent = 'Cifrado E2E no disponible (contexto no seguro)';
    dom.e2eNoticeDesc.textContent =
      'Web Crypto requiere HTTPS o localhost. En este origen los mensajes viajan sin cifrado E2E.';
  }
}

// --- User Profile Management (localStorage) ---
function loadUserProfile() {
  const saved = localStorage.getItem(STORAGE_PREFIX + 'user_profile');
  if (saved) {
    try {
      const parsed = JSON.parse(saved);
      if (parsed && typeof parsed === 'object') {
        state.currentUser = {
          id: typeof parsed.id === 'string' ? parsed.id : '',
          name: typeof parsed.name === 'string' ? parsed.name : '',
          color: sanitizeColor(parsed.color, DEFAULT_PALETTE[0]),
          avatar: typeof parsed.avatar === 'string' ? parsed.avatar : ''
        };
      }
    } catch (_err) {}
  }

  if (!state.currentUser.id) {
    state.currentUser.id = 'usr_' + Math.random().toString(36).substring(2, 10);
  }
  if (!state.currentUser.name) {
    state.currentUser.name = 'Usuario ' + Math.floor(100 + Math.random() * 900);
  }
  state.currentUser.color = sanitizeColor(state.currentUser.color, DEFAULT_PALETTE[0]);

  saveUserProfile();
  renderUserProfileUI();
}

function saveUserProfile() {
  localStorage.setItem(STORAGE_PREFIX + 'user_profile', JSON.stringify(state.currentUser));
}

function renderUserProfileUI() {
  const initials = getInitials(state.currentUser.name);
  const safeColor = sanitizeColor(state.currentUser.color, DEFAULT_PALETTE[0]);
  state.currentUser.color = safeColor;

  dom.myDisplayName.textContent = state.currentUser.name;
  dom.myAvatarPreview.textContent = initials;
  dom.myAvatarPreview.style.background = safeColor;

  dom.profileModalAvatar.textContent = initials;
  dom.profileModalAvatar.style.background = safeColor;
  dom.userDisplayNameInput.value = state.currentUser.name;
  dom.userIdReadonly.value = state.currentUser.id;

  const dots = dom.avatarColorPalette.querySelectorAll('.color-dot');
  dots.forEach((dot) => {
    dot.classList.toggle('active', dot.getAttribute('data-color') === safeColor);
  });

  document.documentElement.style.setProperty('--bubble-out', safeColor);
}

// --- IndexedDB & Server Message Persistence ---
function updateLastServerSyncTs(msgs) {
  if (!Array.isArray(msgs)) return;
  msgs.forEach((m) => {
    if (!m || typeof m !== 'object') return;
    const ts = Math.max(Number(m.timestamp) || 0, Number(m.updatedAt) || 0);
    if (ts > state.lastServerSyncTs) state.lastServerSyncTs = ts;
  });
}

async function mergeServerMessages(roomCode, rawList, fromServer = false) {
  if (!Array.isArray(rawList) || rawList.length === 0) return false;

  const decryptedList = await Promise.all(
    rawList.map((sm) => decryptMessagePayload(sm, roomCode))
  );

  let changed = false;
  const byId = new Map(state.messages.map((m) => [m.id, m]));

  decryptedList.forEach((dm) => {
    if (!dm || !dm.id) return;
    const existing = byId.get(dm.id);
    if (!existing) {
      state.messages.push(dm);
      byId.set(dm.id, dm);
      changed = true;
    } else {
      // Sync status & authoritative reactions if updated while disconnected
      if (dm.status === 'read' && existing.status !== 'read') {
        existing.status = 'read';
        const row = document.getElementById(existing.id);
        const checks = row && row.querySelector('.msg-checks');
        if (checks) checks.textContent = '✓✓';
        changed = true;
      }
      if (dm.reactions && JSON.stringify(dm.reactions) !== JSON.stringify(existing.reactions || {})) {
        existing.reactions = dm.reactions;
        const row = document.getElementById(existing.id);
        if (row) renderReactionsInMessage(row, existing);
        changed = true;
      }
    }
  });

  if (fromServer) {
    // Advance sync cursor strictly from server-returned wire metadata
    updateLastServerSyncTs(rawList);
  }
  if (changed) {
    state.messages.sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0));
    await persistRoomMessages(roomCode);
  }
  return changed;
}

async function loadRoomMessages(roomCode) {
  state.lastServerSyncTs = 0;
  state.initialSyncDone = false;

  const localStored = await loadRoomHistory(roomCode);
  if (Array.isArray(localStored) && localStored.length > 0) {
    state.messages = await Promise.all(
      localStored.map((m) => (m && m.e2e ? decryptMessagePayload(m, roomCode) : Promise.resolve(m)))
    );
    state.messages = state.messages.filter(Boolean);
  } else {
    state.messages = [];
  }

  renderAllMessages();

  try {
    const res = await fetch(`/api/messages?room=${encodeURIComponent(roomCode)}`);
    if (res.ok) {
      const storageHdr = res.headers.get('X-Telechat-Storage');
      if (storageHdr === 'redis' || storageHdr === 'memory') {
        state.serverPersistent = storageHdr === 'redis';
        updateCloudFallbackStatus();
      }
      const serverMsgs = await res.json();
      if (state.currentRoom !== roomCode) return;
      state.initialSyncDone = true;
      const changed = await mergeServerMessages(roomCode, serverMsgs, true);
      if (changed) {
        renderAllMessages();
        renderRecentRoomsUI();
        state.messages.forEach((m) => {
          if (m.senderId !== state.currentUser.id && m.status !== 'read') {
            markMessageAsRead(m.id, true);
          }
        });
      }
    }
  } catch (_err) {
    // Offline or standalone mode
  }
}

async function syncMissedMessages(roomCode) {
  if (!roomCode || state.currentRoom !== roomCode) return;
  try {
    const effectiveSince = state.lastServerSyncTs > SYNC_LOOKBACK_MS
      ? state.lastServerSyncTs - SYNC_LOOKBACK_MS
      : 0;
    const sinceParam = effectiveSince > 0 ? `&since=${encodeURIComponent(effectiveSince)}` : '';
    const res = await fetch(`/api/messages?room=${encodeURIComponent(roomCode)}${sinceParam}`);
    if (!res.ok) return;
    const storageHdr = res.headers.get('X-Telechat-Storage');
    if (storageHdr === 'redis' || storageHdr === 'memory') {
      state.serverPersistent = storageHdr === 'redis';
    }
    const missed = await res.json();
    if (state.currentRoom !== roomCode) return;
    state.initialSyncDone = true;
    const prevIds = new Set(state.messages.map((m) => m.id));
    const changed = await mergeServerMessages(roomCode, missed, true);
    if (changed) {
      const newOnes = state.messages.filter((m) => !prevIds.has(m.id));
      if (newOnes.length > 0) {
        let hasIncomingFromOther = false;
        newOnes.forEach((m) => {
          appendMessageToDOM(m, true);
          if (m.senderId !== state.currentUser.id) {
            hasIncomingFromOther = true;
            if (m.status !== 'read') {
              markMessageAsRead(m.id, true);
            }
          }
        });
        renderRecentRoomsUI();
        if (hasIncomingFromOther) {
          SoundFX.playReceive();
        }
      }
    }
  } catch (_err) {}
}

async function persistRoomMessages(roomCode = state.currentRoom) {
  if (!roomCode) return;
  await saveRoomHistory(roomCode, state.messages);
}

async function saveMessageToServer(wireMsg, roomCode = state.currentRoom, attempt = 0) {
  if (!roomCode || !wireMsg || !wireMsg.id) return false;
  state.pendingOutbox.set(wireMsg.id, { room: roomCode, wireMsg });
  try {
    const res = await fetch('/api/messages', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ room: roomCode, message: wireMsg })
    });
    if (res.ok) {
      state.pendingOutbox.delete(wireMsg.id);
      return true;
    }
    if (res.status === 413) {
      state.pendingOutbox.delete(wireMsg.id);
      showToast('El servidor rechazó el mensaje por superar 3.5 MB');
      return false;
    }
    if (res.status >= 400 && res.status < 500) {
      state.pendingOutbox.delete(wireMsg.id);
      showToast('Error al sincronizar mensaje con el servidor');
      return false;
    }
  } catch (_err) {
    // Transient network drop (e.g. mobile handoff); retry below
  }

  if (attempt < 2 && state.currentRoom === roomCode) {
    const delayMs = 600 * Math.pow(3, attempt);
    await new Promise((r) => setTimeout(r, delayMs));
    if (state.currentRoom === roomCode) {
      return saveMessageToServer(wireMsg, roomCode, attempt + 1);
    }
  }
  return false;
}

async function flushPendingUploads(roomCode = state.currentRoom) {
  if (!roomCode || state.pendingOutbox.size === 0) return;
  const entries = Array.from(state.pendingOutbox.values()).filter((e) => e.room === roomCode);
  for (const item of entries) {
    await saveMessageToServer(item.wireMsg, item.room, 2);
  }
}

// --- Recent Rooms Management in Sidebar (localStorage) ---
function loadRecentRooms() {
  const raw = localStorage.getItem(STORAGE_PREFIX + 'recent_rooms');
  if (raw) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        state.recentRooms = parsed.filter((r) => typeof r === 'string' && r.trim());
      }
    } catch (_err) {
      state.recentRooms = [];
    }
  }
}

function addRecentRoom(code) {
  if (!state.recentRooms.includes(code)) {
    state.recentRooms.unshift(code);
    if (state.recentRooms.length > 8) state.recentRooms.pop();
    localStorage.setItem(STORAGE_PREFIX + 'recent_rooms', JSON.stringify(state.recentRooms));
  }
  renderRecentRoomsUI();
}

function renderRecentRoomsUI() {
  dom.chatList.textContent = '';
  const roomsToShow = state.recentRooms.length > 0 ? state.recentRooms : [state.currentRoom || 'TELE-CHAT'];

  roomsToShow.forEach((room) => {
    const isActive = room === state.currentRoom;
    const item = document.createElement('button');
    item.type = 'button';
    item.className = `chat-item${isActive ? ' active' : ''}`;
    item.setAttribute('role', 'listitem');

    const lastMsgObj = isActive && state.messages.length > 0 ? state.messages[state.messages.length - 1] : null;
    const lastMsgText = lastMsgObj ? (lastMsgObj.text || '[Archivo adjunto]') : 'Conectado por código';

    const avatarWrapper = document.createElement('div');
    avatarWrapper.className = 'avatar-wrapper';

    const avatar = document.createElement('div');
    avatar.className = isActive ? 'avatar' : 'avatar avatar-muted';
    avatar.textContent = room.slice(-2);

    const statusDot = document.createElement('span');
    statusDot.className = `status-dot${isActive ? '' : ' offline'}`;

    avatarWrapper.append(avatar, statusDot);

    const chatInfo = document.createElement('div');
    chatInfo.className = 'chat-info';

    const titleRow = document.createElement('div');
    titleRow.className = 'chat-title-row';

    const titleSpan = document.createElement('span');
    titleSpan.className = 'chat-title';
    titleSpan.textContent = `Sala ${room}`;

    const timeSpan = document.createElement('span');
    timeSpan.className = 'chat-time';
    timeSpan.textContent = isActive ? 'Ahora' : '';

    titleRow.append(titleSpan, timeSpan);

    const subtitleRow = document.createElement('div');
    subtitleRow.className = 'chat-subtitle-row';

    const snippetSpan = document.createElement('span');
    snippetSpan.className = 'chat-snippet';
    snippetSpan.textContent = lastMsgText;

    subtitleRow.appendChild(snippetSpan);
    chatInfo.append(titleRow, subtitleRow);
    item.append(avatarWrapper, chatInfo);

    item.addEventListener('click', () => {
      if (room !== state.currentRoom) {
        connectToRoom(room);
      }
      if (dom.sidebar.classList.contains('open')) {
        dom.sidebar.classList.remove('open');
      }
    });

    dom.chatList.appendChild(item);
  });

  // Re-apply active sidebar filter if user typed one
  if (dom.searchInput && dom.searchInput.value.trim()) {
    filterSidebarRooms(dom.searchInput.value);
  }
}

function filterSidebarRooms(query) {
  const clean = String(query || '').toLowerCase().trim();
  const items = dom.chatList.querySelectorAll('.chat-item');
  items.forEach((item) => {
    const text = item.textContent.toLowerCase();
    item.classList.toggle('hidden', Boolean(clean && !text.includes(clean)));
  });
}

// --- Real-Time SSE Server Connection with Exponential Backoff & Re-Sync ---
function closeServerSSE() {
  if (state.sseReconnectTimer) {
    clearTimeout(state.sseReconnectTimer);
    state.sseReconnectTimer = null;
  }
  if (state.eventSource) {
    state.eventSource.close();
    state.eventSource = null;
  }
}

function updateCloudFallbackStatus() {
  if (state.peers.size > 0) return;
  if (state.serverPersistent === true) {
    updateConnectionStatus('En línea (Modo Nube SSE)');
  } else if (state.serverPersistent === false) {
    updateConnectionStatus('En línea (Modo Nube SSE · RAM)');
  } else {
    updateConnectionStatus('En línea (Modo Nube SSE)');
  }
}

async function refreshServerStorageStatus(roomCode) {
  try {
    const res = await fetch('/api/telechat/status');
    if (!res.ok || state.currentRoom !== roomCode) return;
    const info = await res.json();
    state.serverPersistent = Boolean(info && info.persistent);
    updateCloudFallbackStatus();
  } catch (_err) {}
}

function setupServerSSE(roomCode, isReconnect = false) {
  closeServerSSE();
  if (typeof EventSource === 'undefined') return;

  try {
    const sinceQuery = isReconnect && state.lastServerSyncTs > 0
      ? `&since=${encodeURIComponent(Math.max(0, state.lastServerSyncTs - SYNC_LOOKBACK_MS))}`
      : '';
    const es = new EventSource(`/api/stream?room=${encodeURIComponent(roomCode)}${sinceQuery}`);
    state.eventSource = es;

    es.addEventListener('connected', () => {
      const wasDisconnected = isReconnect || state.sseRetryAttempt > 0;
      state.sseRetryAttempt = 0;
      if (wasDisconnected || !state.initialSyncDone) {
        syncMissedMessages(roomCode);
      }
      flushPendingUploads(roomCode);
    });

    es.addEventListener('message', async (e) => {
      try {
        const wireMsg = JSON.parse(e.data);
        if (state.currentRoom !== roomCode || !wireMsg || !wireMsg.id) return;
        const alreadyExists = state.messages.some((m) => m.id === wireMsg.id);
        if (alreadyExists) {
          await mergeServerMessages(roomCode, [wireMsg], true);
          return;
        }
        const msg = await decryptMessagePayload(wireMsg, roomCode);
        if (state.currentRoom !== roomCode || !msg) return;
        updateLastServerSyncTs([wireMsg]);
        handleIncomingChatMessage(msg);
      } catch (_err) {}
    });

    es.addEventListener('reaction', (e) => {
      try {
        const data = JSON.parse(e.data);
        applyRemoteReaction(data);
        state.lastServerSyncTs = Math.max(state.lastServerSyncTs, Date.now());
      } catch (_err) {}
    });

    es.addEventListener('receipt', (e) => {
      try {
        const data = JSON.parse(e.data);
        markMessageAsRead(data.messageId, false);
      } catch (_err) {}
    });

    es.addEventListener('clear', async () => {
      if (state.currentRoom !== roomCode) return;
      state.messages = [];
      await clearRoomHistory(roomCode);
      renderAllMessages();
      renderRecentRoomsUI();
      showToast('Conversación limpiada en el servidor');
    });

    es.onerror = () => {
      if (state.eventSource !== es) return;
      es.close();
      state.eventSource = null;

      if (state.currentRoom !== roomCode) return;
      state.sseRetryAttempt += 1;
      const exp = Math.min(SSE_BACKOFF_MAX_MS, SSE_BACKOFF_BASE_MS * Math.pow(2, state.sseRetryAttempt - 1));
      const jitter = Math.floor(Math.random() * 400);
      state.sseReconnectTimer = setTimeout(() => {
        if (state.currentRoom === roomCode) {
          setupServerSSE(roomCode, true);
        }
      }, exp + jitter);
    };
  } catch (_err) {}
}

// --- WebRTC Peer-to-Peer & Cloud Sync Connection ---
function getIceServers() {
  if (Array.isArray(window.TELECHAT_ICE_SERVERS) && window.TELECHAT_ICE_SERVERS.length > 0) {
    return window.TELECHAT_ICE_SERVERS;
  }
  return [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' }
  ];
}

function updatePeerBadgesUI() {
  const peerEntries = Array.from(state.connectedPeersInfo.values());
  const count = Math.max(state.peers.size, peerEntries.length);

  if (count > 0) {
    const names = peerEntries.map((p) => p.name).filter(Boolean);
    dom.headerPeersBadge.textContent =
      count === 1 && names[0] ? `Par: ${names[0]}` : `${count} pares P2P`;
    dom.headerPeersBadge.classList.remove('hidden');
    updateConnectionStatus(
      names.length > 0 ? `En línea — P2P con ${names.join(', ')}` : 'En línea — Conectado por P2P'
    );
  } else {
    dom.headerPeersBadge.textContent = '';
    dom.headerPeersBadge.classList.add('hidden');
  }
}

function stopRoomLoops() {
  if (state.peerRetryTimer) {
    clearTimeout(state.peerRetryTimer);
    state.peerRetryTimer = null;
  }
  if (state.cloudPollTimer) {
    clearInterval(state.cloudPollTimer);
    state.cloudPollTimer = null;
  }
  if (state.peerHealthTimer) {
    clearInterval(state.peerHealthTimer);
    state.peerHealthTimer = null;
  }
}

function startRoomLoops(roomCode) {
  stopRoomLoops();
  state.cloudPollTimer = setInterval(() => {
    if (document.hidden || state.currentRoom !== roomCode) return;
    if (state.pendingOutbox.size > 0) {
      flushPendingUploads(roomCode);
    }
    if (state.peers.size === 0) {
      syncMissedMessages(roomCode);
    }
  }, CLOUD_POLL_INTERVAL_MS);

  state.peerHealthTimer = setInterval(() => {
    if (document.hidden || state.currentRoom !== roomCode) return;
    if (state.peers.size > 0) return;
    if (!state.peerInstance || state.peerInstance.destroyed) {
      initPeerConnection(roomCode, 0);
    } else if (state.peerInstance.disconnected) {
      try {
        state.peerInstance.reconnect();
      } catch (_err) {
        initPeerConnection(roomCode, 0);
      }
    } else if (!state.isHost) {
      // If previous host left, retry claiming/connecting to hostPeerId
      initPeerConnection(roomCode, 0);
    }
  }, PEER_HEALTH_INTERVAL_MS);
}

function connectToRoom(rawCode) {
  const roomCode = normalizeRoomCode(rawCode);
  state.currentRoom = roomCode;
  state.sseRetryAttempt = 0;
  state.connectedPeersInfo.clear();
  state.pendingOutbox.clear();
  stopRoomLoops();
  addRecentRoom(roomCode);

  // Update URL param without full reload
  try {
    const url = new URL(window.location);
    url.searchParams.set('room', roomCode);
    window.history.replaceState({}, '', url);
  } catch (_err) {}

  // Update UI Badges (Keep Room Code intact in header)
  dom.roomCodeBadge.textContent = `Código: ${roomCode}`;
  dom.modalRoomCode.textContent = roomCode;
  dom.headerRoomName.textContent = `Sala: ${roomCode}`;
  dom.headerAvatar.textContent = roomCode.slice(-2);
  dom.headerPeersBadge.classList.add('hidden');
  dom.headerPeersBadge.textContent = '';

  renderRecentRoomsUI();
  loadRoomMessages(roomCode);
  setupServerSSE(roomCode, false);

  // BroadcastChannel for instant local same-browser multi-tab sync
  if (state.broadcastChannel) {
    state.broadcastChannel.close();
  }
  if (typeof BroadcastChannel !== 'undefined') {
    state.broadcastChannel = new BroadcastChannel('telechat_room_' + roomCode);
    state.broadcastChannel.onmessage = (ev) => {
      handleIncomingPacket(ev.data, null);
    };
  }

  // Close any prior PeerJS instance
  if (state.peerInstance) {
    state.peerInstance.destroy();
    state.peerInstance = null;
  }
  state.peers.clear();
  updateConnectionStatus('Conectando a la nube...');
  refreshServerStorageStatus(roomCode);
  startRoomLoops(roomCode);
  initPeerConnection(roomCode, 0);
}

function initPeerConnection(roomCode, attempt) {
  if (state.currentRoom !== roomCode) return;

  if (typeof Peer === 'undefined') {
    if (attempt >= MAX_PEER_RETRIES) {
      updateCloudFallbackStatus();
      return;
    }
    state.peerRetryTimer = setTimeout(() => {
      initPeerConnection(roomCode, attempt + 1);
    }, 200);
    return;
  }

  if (state.peerInstance && !state.peerInstance.destroyed) {
    state.peerInstance.destroy();
    state.peerInstance = null;
  }

  const hostPeerId = `tchat_${roomCode.toLowerCase().replace(/[^a-z0-9]/g, '')}`;

  try {
    const peer = new Peer(hostPeerId, {
      debug: 0,
      config: { iceServers: getIceServers() }
    });

    peer.on('open', () => {
      if (state.currentRoom !== roomCode) {
        peer.destroy();
        return;
      }
      state.isHost = true;
      state.peerInstance = peer;
      updateConnectionStatus('En línea — Esperando pares en la sala');
      showToast(`Sala lista: ${roomCode}. ¡Comparte el código!`);
    });

    peer.on('connection', (conn) => {
      setupPeerEvents(conn);
    });

    peer.on('disconnected', () => {
      if (state.currentRoom === roomCode && !peer.destroyed) {
        try {
          peer.reconnect();
        } catch (_err) {}
      }
    });

    peer.on('error', (err) => {
      if (state.currentRoom !== roomCode) return;
      if (err && err.type === 'unavailable-id') {
        peer.destroy();
        connectAsClientPeer(hostPeerId, roomCode);
      } else {
        updateCloudFallbackStatus();
      }
    });
  } catch (_err) {
    updateCloudFallbackStatus();
  }
}

function connectAsClientPeer(hostPeerId, roomCode) {
  state.isHost = false;
  const clientPeerId = `tchat_cli_${state.currentUser.id}_${Math.random().toString(36).slice(2, 6)}`;

  try {
    const clientPeer = new Peer(clientPeerId, {
      debug: 0,
      config: { iceServers: getIceServers() }
    });

    clientPeer.on('open', () => {
      if (state.currentRoom !== roomCode) {
        clientPeer.destroy();
        return;
      }
      state.peerInstance = clientPeer;
      const conn = clientPeer.connect(hostPeerId, { reliable: true });
      setupPeerEvents(conn);
    });

    clientPeer.on('connection', (incomingConn) => {
      setupPeerEvents(incomingConn);
    });

    clientPeer.on('disconnected', () => {
      if (state.currentRoom === roomCode && !clientPeer.destroyed) {
        try {
          clientPeer.reconnect();
        } catch (_err) {}
      }
    });

    clientPeer.on('error', (err) => {
      if (state.currentRoom !== roomCode) return;
      updateCloudFallbackStatus();
      if (err && err.type === 'peer-unavailable') {
        clearTimeout(state.peerRetryTimer);
        state.peerRetryTimer = setTimeout(() => {
          if (state.currentRoom === roomCode && state.peers.size === 0) {
            initPeerConnection(roomCode, 0);
          }
        }, 1500 + Math.floor(Math.random() * 1000));
      }
    });
  } catch (_err) {
    updateCloudFallbackStatus();
  }
}

function setupPeerEvents(conn) {
  conn.on('open', async () => {
    state.peers.set(conn.peer, conn);
    updatePeerBadgesUI();
    showToast('Otro usuario se unió a la conversación');

    const recentSubset = state.messages.slice(-150);
    const knownIds = recentSubset.map((m) => m.id).filter(Boolean);
    let encryptedHistory = null;
    const textOnlyRecent = recentSubset.filter((m) => !m.attachment).slice(-25);
    if (textOnlyRecent.length > 0) {
      encryptedHistory = await Promise.all(
        textOnlyRecent.map((m) => encryptMessagePayload(m, state.currentRoom))
      );
    }

    conn.send({
      type: 'HANDSHAKE',
      user: {
        id: state.currentUser.id,
        name: state.currentUser.name,
        color: sanitizeColor(state.currentUser.color)
      },
      knownIds,
      history: encryptedHistory
    });
  });

  conn.on('data', (packet) => {
    handleIncomingPacket(packet, conn);
  });

  conn.on('close', () => {
    state.peers.delete(conn.peer);
    state.connectedPeersInfo.delete(conn.peer);
    updatePeerBadgesUI();
    if (state.peers.size === 0) {
      updateCloudFallbackStatus();
    }
  });

  conn.on('error', () => {
    state.peers.delete(conn.peer);
    state.connectedPeersInfo.delete(conn.peer);
    updatePeerBadgesUI();
  });
}

function updateConnectionStatus(text) {
  dom.headerStatusText.textContent = text;
  if (text.includes('En línea') || text.includes('Conectado')) {
    dom.headerStatusIndicator.classList.add('online');
  } else {
    dom.headerStatusIndicator.classList.remove('online');
  }
}

// --- Packet Broadcast & Dispatcher ---
function broadcastPacket(packet, { includeBroadcastChannel = true } = {}) {
  state.peers.forEach((conn) => {
    if (conn.open) {
      try {
        conn.send(packet);
      } catch (_err) {}
    }
  });

  if (includeBroadcastChannel && state.broadcastChannel) {
    try {
      state.broadcastChannel.postMessage(packet);
    } catch (_err) {}
  }
}

async function handleIncomingPacket(packet, sourceConn) {
  if (!packet || typeof packet !== 'object' || !packet.type) return;
  if (packet.opId && rememberOp(packet.opId)) return;

  switch (packet.type) {
    case 'HANDSHAKE': {
      if (packet.user && typeof packet.user === 'object') {
        const peerKey = sourceConn ? sourceConn.peer : `tab_${packet.user.id || 'peer'}`;
        if (packet.user.id !== state.currentUser.id) {
          state.connectedPeersInfo.set(peerKey, {
            name: typeof packet.user.name === 'string' ? packet.user.name.slice(0, 25) : 'Participante',
            color: sanitizeColor(packet.user.color, '#65c466')
          });
          updatePeerBadgesUI();
        }
      }
      if (Array.isArray(packet.history) && packet.history.length > 0) {
        const prevIds = new Set(state.messages.map((m) => m.id));
        const changed = await mergeServerMessages(state.currentRoom, packet.history, false);
        if (changed) {
          renderAllMessages();
          renderRecentRoomsUI();
          state.messages.forEach((m) => {
            if (!prevIds.has(m.id) && m.senderId !== state.currentUser.id && m.status !== 'read') {
              markMessageAsRead(m.id, true);
            }
          });
        }
      }
      if (Array.isArray(packet.knownIds) && sourceConn && sourceConn.open) {
        const haveIds = new Set(state.messages.map((m) => m.id));
        const missingIds = packet.knownIds.filter((id) => typeof id === 'string' && !haveIds.has(id));
        if (missingIds.length > 0) {
          try {
            sourceConn.send({ type: 'REQUEST_HISTORY', ids: missingIds.slice(-100) });
          } catch (_err) {}
        }
      }
      break;
    }

    case 'REQUEST_HISTORY': {
      if (!Array.isArray(packet.ids) || !sourceConn || !sourceConn.open) break;
      const requested = new Set(packet.ids);
      const matches = state.messages.filter((m) => requested.has(m.id));
      for (let i = 0; i < matches.length; i += 6) {
        const chunk = matches.slice(i, i + 6);
        const encryptedChunk = await Promise.all(
          chunk.map((m) => encryptMessagePayload(m, state.currentRoom))
        );
        try {
          sourceConn.send({ type: 'HISTORY_BATCH', messages: encryptedChunk });
        } catch (_err) {}
      }
      break;
    }

    case 'HISTORY_BATCH': {
      if (!Array.isArray(packet.messages) || packet.messages.length === 0) break;
      const prevIds = new Set(state.messages.map((m) => m.id));
      const changed = await mergeServerMessages(state.currentRoom, packet.messages, false);
      if (changed) {
        renderAllMessages();
        renderRecentRoomsUI();
        let hasIncomingFromOther = false;
        state.messages.forEach((m) => {
          if (!prevIds.has(m.id) && m.senderId !== state.currentUser.id) {
            hasIncomingFromOther = true;
            if (m.status !== 'read') {
              markMessageAsRead(m.id, true);
            }
          }
        });
        if (hasIncomingFromOther) {
          SoundFX.playReceive();
        }
      }
      break;
    }

    case 'CHAT_MESSAGE': {
      const msg = await decryptMessagePayload(packet.message, state.currentRoom);
      if (msg) {
        handleIncomingChatMessage(msg, sourceConn, packet);
      }
      break;
    }

    case 'READ_RECEIPT':
      markMessageAsRead(packet.messageId, false);
      break;

    case 'REACTION':
      applyRemoteReaction(packet);
      break;

    case 'TYPING':
      if (packet.userId !== state.currentUser.id) {
        showRemoteTyping(packet.userName);
      }
      break;

    case 'CLEAR_CHAT':
      state.messages = [];
      await clearRoomHistory(state.currentRoom);
      renderAllMessages();
      renderRecentRoomsUI();
      showToast('Conversación limpiada');
      break;
  }
}

function handleIncomingChatMessage(incomingMsg, sourceConn = null, packet = null) {
  if (!incomingMsg || !incomingMsg.id) return;

  if (!state.messages.some((m) => m.id === incomingMsg.id)) {
    state.messages.push(incomingMsg);
    state.messages.sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0));
    persistRoomMessages();
    appendMessageToDOM(incomingMsg);
    renderRecentRoomsUI();
    SoundFX.playReceive();

    // If Host, relay to other peers
    if (state.isHost && sourceConn && packet) {
      state.peers.forEach((c) => {
        if (c.peer !== sourceConn.peer && c.open) {
          try {
            c.send(packet);
          } catch (_err) {}
        }
      });
    }

    // Send read receipt back only for messages from others
    if (incomingMsg.senderId !== state.currentUser.id && incomingMsg.status !== 'read') {
      markMessageAsRead(incomingMsg.id, true);
    }
  }
}

function showRemoteTyping(remoteName) {
  dom.typingText.textContent = `${remoteName || 'El otro usuario'} está escribiendo...`;
  dom.typingIndicatorBar.classList.remove('hidden');

  clearTimeout(state.remoteTypingTimeout);
  state.remoteTypingTimeout = setTimeout(() => {
    dom.typingIndicatorBar.classList.add('hidden');
  }, 2000);
}

// --- Message Sending Logic ---
async function sendMessage() {
  const text = dom.messageInput.value.trim();
  const attachment = state.pendingAttachment ? { ...state.pendingAttachment } : null;
  const targetRoom = state.currentRoom;

  if (!text && !attachment) return;

  // Clear composer immediately before async PBKDF2/AES encryption so fast follow-up
  // typing or image attachment is never wiped when encryption resolves.
  dom.messageInput.value = '';
  dom.messageInput.style.height = '';
  clearAttachment();
  updateActionBtnState();

  const newMsg = {
    id: 'msg_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8),
    senderId: state.currentUser.id,
    senderName: state.currentUser.name,
    senderColor: sanitizeColor(state.currentUser.color, DEFAULT_PALETTE[0]),
    text,
    timestamp: Date.now(),
    status: 'sent',
    attachment,
    reactions: {}
  };

  let wireMsg;
  try {
    wireMsg = await encryptMessagePayload(newMsg, targetRoom);
  } catch (_err) {
    if (!dom.messageInput.value && text) {
      dom.messageInput.value = text;
      updateActionBtnState();
    }
    showToast('Error al cifrar el mensaje');
    return;
  }

  const serializedBytes = new Blob([JSON.stringify({ room: targetRoom, message: wireMsg })]).size;
  if (serializedBytes > MAX_PAYLOAD_BYTES) {
    if (!dom.messageInput.value && text) {
      dom.messageInput.value = text;
      updateActionBtnState();
    }
    showToast('El mensaje cifrado supera el límite de 3.5 MB');
    return;
  }

  if (state.currentRoom !== targetRoom) return;

  state.messages.push(newMsg);
  persistRoomMessages();
  saveMessageToServer(wireMsg, targetRoom);

  appendMessageToDOM(newMsg);
  SoundFX.playSend();

  const opId = `msg_${newMsg.id}`;
  rememberOp(opId);
  broadcastPacket({
    type: 'CHAT_MESSAGE',
    opId,
    message: wireMsg
  });

  renderRecentRoomsUI();
}

function markMessageAsRead(messageId, syncServer = true) {
  const msg = state.messages.find((m) => m.id === messageId);
  if (!msg || msg.status === 'read') return;

  msg.status = 'read';
  persistRoomMessages();
  const el = document.getElementById(messageId);
  if (el) {
    const checks = el.querySelector('.msg-checks');
    if (checks) checks.textContent = '✓✓';
  }

  if (syncServer && state.currentRoom) {
    const opId = `rcpt_${messageId}_${state.currentUser.id}`;
    rememberOp(opId);
    broadcastPacket({ type: 'READ_RECEIPT', opId, messageId });
    fetch('/api/receipt', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ room: state.currentRoom, messageId })
    }).catch(() => {});
  }
}

// --- Reactions with Identity & Idempotent Deduplication ---
function toUserList(reactionVal) {
  if (Array.isArray(reactionVal)) {
    return [...new Set(reactionVal.filter((u) => typeof u === 'string' && u.length > 0))];
  }
  const count = Number(reactionVal) || 0;
  const legacy = [];
  for (let i = 0; i < count; i++) {
    legacy.push(`legacy_${i}`);
  }
  return legacy;
}

function applyReaction(messageId, emoji, syncServer = true) {
  const msg = state.messages.find((m) => m.id === messageId);
  if (!msg || !emoji) return;

  msg.reactions = msg.reactions || {};
  const users = toUserList(msg.reactions[emoji]);
  const userId = state.currentUser.id;
  const idx = users.indexOf(userId);

  if (idx >= 0) {
    users.splice(idx, 1);
  } else {
    users.push(userId);
  }

  if (users.length > 0) {
    msg.reactions[emoji] = users;
  } else {
    delete msg.reactions[emoji];
  }

  persistRoomMessages();
  const el = document.getElementById(messageId);
  if (el) {
    renderReactionsInMessage(el, msg);
  }

  if (syncServer && state.currentRoom) {
    const opId = `rx_${messageId}_${emoji}_${userId}_${Date.now()}`;
    rememberOp(opId);

    // Broadcast authoritative state to direct P2P/BroadcastChannel peers
    broadcastPacket({
      type: 'REACTION',
      opId,
      messageId,
      emoji,
      userId,
      users: msg.reactions[emoji] ? [...msg.reactions[emoji]] : []
    });

    fetch('/api/reaction', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        room: state.currentRoom,
        messageId,
        emoji,
        userId
      })
    }).catch(() => {});
  }
}

function applyRemoteReaction(data) {
  if (!data || !data.messageId || !data.emoji) return;
  if (data.opId && rememberOp(data.opId)) return;

  const msg = state.messages.find((m) => m.id === data.messageId);
  if (!msg) return;

  msg.reactions = msg.reactions || {};

  if (Array.isArray(data.users)) {
    const cleanUsers = [...new Set(data.users.filter((u) => typeof u === 'string' && u.length > 0))];
    if (cleanUsers.length > 0) {
      msg.reactions[data.emoji] = cleanUsers;
    } else {
      delete msg.reactions[data.emoji];
    }
  } else if (typeof data.userId === 'string' && data.userId) {
    const users = toUserList(msg.reactions[data.emoji]);
    const idx = users.indexOf(data.userId);
    if (idx >= 0) users.splice(idx, 1);
    else users.push(data.userId);
    if (users.length > 0) msg.reactions[data.emoji] = users;
    else delete msg.reactions[data.emoji];
  }

  persistRoomMessages();
  const el = document.getElementById(data.messageId);
  if (el) {
    renderReactionsInMessage(el, msg);
  }
}

function renderReactionsInMessage(rowEl, msg) {
  const bar = rowEl.querySelector('.reactions-bar');
  if (!bar) return;
  bar.textContent = '';
  if (!msg.reactions || typeof msg.reactions !== 'object') return;

  Object.entries(msg.reactions).forEach(([emoji, value]) => {
    const users = Array.isArray(value) ? value : null;
    const count = users ? users.length : Number(value) || 0;
    if (count <= 0) return;

    const isMine = users ? users.includes(state.currentUser.id) : false;
    const pill = document.createElement('button');
    pill.type = 'button';
    pill.className = `reaction-pill${isMine ? ' active' : ''}`;
    pill.setAttribute('aria-pressed', isMine ? 'true' : 'false');
    pill.setAttribute('aria-label', `Reacción ${emoji}, ${count}`);
    pill.textContent = `${emoji} ${count}`;
    pill.addEventListener('click', (e) => {
      e.stopPropagation();
      applyReaction(msg.id, emoji, true);
    });
    bar.appendChild(pill);
  });
}

// --- DOM Rendering for Messages (Strict XSS-Safe Node Construction) ---
function renderAllMessages() {
  const rows = dom.messagesContainer.querySelectorAll('.message-row');
  rows.forEach((r) => r.remove());

  state.messages.forEach((msg) => {
    appendMessageToDOM(msg, false);
  });

  if (dom.inChatSearchInput && dom.inChatSearchInput.value.trim()) {
    handleInChatSearch(dom.inChatSearchInput.value);
  }
  scrollToBottom();
}

function createAttachmentNode(att) {
  if (!att || typeof att !== 'object') return null;

  if (att.type === 'image') {
    if (!isSafeImageDataUrl(att.dataUrl)) {
      const blocked = document.createElement('div');
      blocked.className = 'file-blocked-badge';
      blocked.textContent = '[Imagen bloqueada por formato no permitido]';
      return blocked;
    }
    const wrapper = document.createElement('div');
    wrapper.className = 'msg-image-wrapper';

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'msg-image-btn';
    btn.setAttribute('aria-label', `Ver imagen ${att.name || 'adjunta'}`);

    const img = document.createElement('img');
    img.src = att.dataUrl;
    img.alt = att.name || 'Imagen';
    img.loading = 'lazy';

    btn.appendChild(img);
    btn.addEventListener('click', () => openLightbox(att.dataUrl));
    wrapper.appendChild(btn);
    return wrapper;
  }

  if (att.type === 'voice') {
    if (!isSafeAudioDataUrl(att.dataUrl)) {
      const blocked = document.createElement('div');
      blocked.className = 'file-blocked-badge';
      blocked.textContent = '[Audio bloqueado por formato no permitido]';
      return blocked;
    }
    return createVoicePlayerNode(att);
  }

  if (att.type === 'file') {
    const card = document.createElement('div');
    card.className = 'msg-file-card';

    const badge = document.createElement('div');
    badge.className = 'file-badge-icon';
    badge.appendChild(createSvgIcon('doc', 18));

    const info = document.createElement('div');
    info.className = 'file-info';

    const fileName = document.createElement('div');
    fileName.className = 'file-name';
    fileName.textContent = att.name || 'archivo';

    const fileSize = document.createElement('div');
    fileSize.className = 'file-size';
    fileSize.textContent = formatFileSize(att.size || 0);

    info.append(fileName, fileSize);
    card.append(badge, info);

    if (isSafeDataUrl(att.dataUrl)) {
      const link = document.createElement('a');
      link.className = 'file-download-btn';
      link.href = att.dataUrl;
      link.download = att.name || 'archivo';
      link.title = 'Descargar';
      link.setAttribute('aria-label', `Descargar ${att.name || 'archivo'}`);
      link.appendChild(createSvgIcon('download', 16));
      card.appendChild(link);
    } else {
      const blocked = document.createElement('span');
      blocked.className = 'file-blocked-badge';
      blocked.textContent = 'Bloqueado';
      card.appendChild(blocked);
    }

    return card;
  }

  return null;
}

function appendMessageToDOM(msg, scroll = true) {
  if (!msg || !msg.id) return;
  const isMe = msg.senderId === state.currentUser.id;
  const safeSenderColor = sanitizeColor(msg.senderColor, '#65c466');

  const row = document.createElement('div');
  row.id = msg.id;
  row.className = `message-row ${isMe ? 'msg-outgoing' : 'msg-incoming'}`;

  if (!isMe) {
    const avatar = document.createElement('div');
    avatar.className = 'msg-avatar';
    avatar.style.background = safeSenderColor;
    avatar.textContent = getInitials(msg.senderName);
    row.appendChild(avatar);
  }

  const bubble = document.createElement('div');
  bubble.className = 'message-bubble';

  if (!isMe) {
    const author = document.createElement('div');
    author.className = 'msg-author';
    author.style.color = safeSenderColor;
    author.textContent = msg.senderName || 'Usuario';
    bubble.appendChild(author);
  }

  if (msg.attachment) {
    const attNode = createAttachmentNode(msg.attachment);
    if (attNode) bubble.appendChild(attNode);
  }

  if (msg.text) {
    const textEl = document.createElement('div');
    textEl.className = 'msg-text';
    appendFormattedText(textEl, msg.text);
    bubble.appendChild(textEl);
  }

  const meta = document.createElement('div');
  meta.className = 'msg-meta';

  const timeSpan = document.createElement('span');
  timeSpan.className = 'msg-time';
  timeSpan.textContent = formatTime(msg.timestamp);
  meta.appendChild(timeSpan);

  if (isMe) {
    const checks = document.createElement('span');
    checks.className = 'msg-checks';
    checks.textContent = msg.status === 'read' ? '✓✓' : '✓';
    meta.appendChild(checks);
  }

  const reactionsBar = document.createElement('div');
  reactionsBar.className = 'reactions-bar';

  bubble.append(meta, reactionsBar);
  row.appendChild(bubble);

  if (msg.attachment && msg.attachment.type === 'voice' && isSafeAudioDataUrl(msg.attachment.dataUrl)) {
    initVoicePlayback(row, msg.attachment.dataUrl);
  }

  renderReactionsInMessage(row, msg);

  // Double click to toggle ❤️ reaction (deduplicated via applyReaction)
  row.addEventListener('dblclick', () => {
    applyReaction(msg.id, '❤️', true);
  });

  dom.messagesContainer.appendChild(row);

  if (scroll) {
    scrollToBottom();
  }
}

function scrollToBottom() {
  dom.messagesContainer.scrollTop = dom.messagesContainer.scrollHeight;
}

// --- Voice Note Audio Player ---
function createVoicePlayerNode(att) {
  const card = document.createElement('div');
  card.className = 'msg-voice-card';

  const playBtn = document.createElement('button');
  playBtn.type = 'button';
  playBtn.className = 'voice-play-btn';
  playBtn.setAttribute('aria-label', 'Reproducir nota de voz');
  playBtn.appendChild(createSvgIcon('play', 14));

  const wave = document.createElement('div');
  wave.className = 'voice-waveform-container';
  for (let i = 0; i < 28; i++) {
    const bar = document.createElement('span');
    bar.className = 'waveform-bar';
    const h = Math.floor(6 + ((i * 7) % 18));
    bar.style.height = `${h}px`;
    wave.appendChild(bar);
  }

  const duration = document.createElement('span');
  duration.className = 'voice-duration';
  duration.textContent = att.duration || '0:00';

  card.append(playBtn, wave, duration);
  return card;
}

function setPlayButtonState(btn, playing) {
  if (!btn) return;
  btn.textContent = '';
  btn.appendChild(createSvgIcon(playing ? 'pause' : 'play', 14));
  btn.setAttribute('aria-label', playing ? 'Pausar nota de voz' : 'Reproducir nota de voz');
}

let activeAudio = null;
let activeAudioBtn = null;
let activeAudioBars = null;

function stopActiveAudio() {
  if (activeAudio) {
    activeAudio.pause();
    setPlayButtonState(activeAudioBtn, false);
    if (activeAudioBars) activeAudioBars.forEach((b) => b.classList.remove('played'));
    activeAudio = null;
    activeAudioBtn = null;
    activeAudioBars = null;
  }
}

function initVoicePlayback(rowEl, audioUrl) {
  const btn = rowEl.querySelector('.voice-play-btn');
  const bars = rowEl.querySelectorAll('.waveform-bar');
  if (!btn || !isSafeAudioDataUrl(audioUrl)) return;

  btn.addEventListener('click', () => {
    if (activeAudio && activeAudioBtn === btn) {
      if (!activeAudio.paused) {
        activeAudio.pause();
        setPlayButtonState(btn, false);
      } else {
        activeAudio.play().catch(() => {});
        setPlayButtonState(btn, true);
      }
      return;
    }

    stopActiveAudio();
    const audio = new Audio(audioUrl);
    activeAudio = audio;
    activeAudioBtn = btn;
    activeAudioBars = bars;

    audio.play().catch(() => {});
    setPlayButtonState(btn, true);

    audio.ontimeupdate = () => {
      const progress = audio.currentTime / (audio.duration || 1);
      const playedBars = Math.floor(progress * bars.length);
      bars.forEach((bar, idx) => {
        bar.classList.toggle('played', idx <= playedBars);
      });
    };

    audio.onended = () => {
      stopActiveAudio();
    };
  });
}

// --- Voice Recording via MediaRecorder ---
async function startVoiceRecording() {
  try {
    SoundFX.playRecordStart();
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    state.audioChunks = [];

    let mimeType = 'audio/webm';
    if (window.MediaRecorder && !MediaRecorder.isTypeSupported('audio/webm')) {
      if (MediaRecorder.isTypeSupported('audio/mp4')) {
        mimeType = 'audio/mp4';
      } else if (MediaRecorder.isTypeSupported('audio/aac')) {
        mimeType = 'audio/aac';
      } else {
        mimeType = '';
      }
    }

    state.mediaRecorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);

    state.mediaRecorder.ondataavailable = (e) => {
      if (e.data.size > 0) state.audioChunks.push(e.data);
    };

    state.mediaRecorder.onstop = () => {
      const audioBlob = new Blob(state.audioChunks, { type: mimeType || 'audio/webm' });
      stream.getTracks().forEach((t) => t.stop());

      if (audioBlob.size > MAX_VOICE_BYTES) {
        showToast('La nota de voz supera el límite de 2.5 MB');
        return;
      }

      const reader = new FileReader();
      reader.onloadend = () => {
        const dataUrl = reader.result;
        if (!isSafeAudioDataUrl(dataUrl)) {
          showToast('Formato de audio no permitido');
          return;
        }
        const durationSec = Math.max(1, Math.round((Date.now() - state.recordStartTime) / 1000));
        const mins = Math.floor(durationSec / 60);
        const secs = (durationSec % 60).toString().padStart(2, '0');

        state.pendingAttachment = {
          type: 'voice',
          name: `nota_de_voz_${Date.now()}.webm`,
          size: audioBlob.size,
          dataUrl,
          duration: `${mins}:${secs}`
        };
        sendMessage();
      };
      reader.readAsDataURL(audioBlob);
    };

    state.mediaRecorder.start();
    state.recordStartTime = Date.now();

    dom.voiceRecordingOverlay.classList.remove('hidden');
    dom.messageInput.classList.add('hidden');
    dom.actionBtn.classList.add('recording');

    state.recordInterval = setInterval(() => {
      const elapsed = Math.floor((Date.now() - state.recordStartTime) / 1000);
      const m = Math.floor(elapsed / 60);
      const s = (elapsed % 60).toString().padStart(2, '0');
      dom.recordingTimer.textContent = `${m}:${s}`;
    }, 1000);
  } catch (_err) {
    showToast('Permiso de micrófono no disponible');
    stopVoiceRecording(false);
  }
}

function stopVoiceRecording(save = true) {
  clearInterval(state.recordInterval);
  dom.voiceRecordingOverlay.classList.add('hidden');
  dom.messageInput.classList.remove('hidden');
  dom.actionBtn.classList.remove('recording');

  if (state.mediaRecorder && state.mediaRecorder.state !== 'inactive') {
    if (!save) {
      state.mediaRecorder.onstop = null;
    }
    state.mediaRecorder.stop();
  }
  state.mediaRecorder = null;
}

// --- Attachments Handling with Size Cap & ObjectURL Cleanup ---
function compressImageIfNeeded(file, maxDimension = 1280, quality = 0.85) {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/') || (file.size < 600 * 1024 && file.type !== 'image/svg+xml')) {
      const reader = new FileReader();
      reader.onload = (e) => resolve(e.target.result);
      reader.onerror = () => reject(new Error('No se pudo leer el archivo'));
      reader.readAsDataURL(file);
      return;
    }

    if (file.type === 'image/svg+xml') {
      reject(new Error('Formato SVG no permitido por seguridad'));
      return;
    }

    const objectUrl = URL.createObjectURL(file);
    const img = new Image();

    img.onload = () => {
      try {
        let { width, height } = img;
        if (width > maxDimension || height > maxDimension) {
          if (width > height) {
            height = Math.round((height * maxDimension) / width);
            width = maxDimension;
          } else {
            width = Math.round((width * maxDimension) / height);
            height = maxDimension;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);
        let encoded = canvas.toDataURL('image/jpeg', quality);
        if (encoded.length > MAX_SAFE_RAW_ATTACHMENT_BYTES) {
          encoded = canvas.toDataURL('image/jpeg', 0.62);
        }
        resolve(encoded);
      } catch (err) {
        reject(err);
      } finally {
        URL.revokeObjectURL(objectUrl);
      }
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('No se pudo procesar la imagen'));
    };

    img.src = objectUrl;
  });
}

async function handleSelectedFile(file) {
  if (!file) return;

  const isImage = file.type.startsWith('image/');
  const isAudio = file.type.startsWith('audio/');

  if (isAudio && file.size > MAX_VOICE_BYTES) {
    showToast('El audio supera el límite de 2.5 MB');
    return;
  }

  if (!isImage && file.size > MAX_FILE_BYTES) {
    showToast('El archivo supera el límite de 3.5 MB');
    return;
  }

  if (isImage && file.size > 15 * 1024 * 1024) {
    showToast('La imagen original supera el máximo procesable (15 MB)');
    return;
  }

  let dataUrl;
  try {
    dataUrl = await compressImageIfNeeded(file);
  } catch (err) {
    showToast(err.message || 'No se pudo adjuntar el archivo');
    return;
  }

  if (!isSafeDataUrl(dataUrl)) {
    showToast('Solo se permiten imágenes (PNG/JPEG/WebP/GIF), audio o PDF');
    return;
  }

  if (dataUrl.length > MAX_SAFE_RAW_ATTACHMENT_BYTES) {
    showToast('El archivo codificado supera el límite seguro (2.4 MB sin cifrar / 3.5 MB cifrado)');
    return;
  }

  state.pendingAttachment = {
    type: isImage ? 'image' : 'file',
    name: file.name,
    size: file.size,
    dataUrl
  };

  dom.previewItemContent.textContent = '';
  if (isImage && isSafeImageDataUrl(dataUrl)) {
    const thumb = document.createElement('img');
    thumb.className = 'preview-thumb';
    thumb.src = dataUrl;
    thumb.alt = file.name;
    const label = document.createElement('span');
    label.textContent = file.name;
    dom.previewItemContent.append(thumb, label);
  } else {
    dom.previewItemContent.appendChild(createSvgIcon('doc', 18));
    const label = document.createElement('span');
    label.textContent = `${file.name} (${formatFileSize(file.size)})`;
    dom.previewItemContent.appendChild(label);
  }

  dom.attachmentPreviewBar.classList.remove('hidden');
  updateActionBtnState();
  dom.attachMenu.classList.add('hidden');
  dom.attachBtn.setAttribute('aria-expanded', 'false');
}

function clearAttachment() {
  state.pendingAttachment = null;
  dom.attachmentPreviewBar.classList.add('hidden');
  dom.previewItemContent.textContent = '';
  dom.imageFileInput.value = '';
  dom.docFileInput.value = '';
  dom.audioFileInput.value = '';
  updateActionBtnState();
}

function updateActionBtnState() {
  const hasContent = dom.messageInput.value.trim().length > 0 || state.pendingAttachment !== null;
  if (hasContent) {
    dom.micIcon.classList.add('hidden');
    dom.sendIcon.classList.remove('hidden');
    dom.actionBtn.title = 'Enviar mensaje';
  } else {
    dom.micIcon.classList.remove('hidden');
    dom.sendIcon.classList.add('hidden');
    dom.actionBtn.title = 'Grabar nota de voz';
  }
}

// --- Lightbox Viewer ---
function openLightbox(src) {
  if (!isSafeImageDataUrl(src)) {
    showToast('Imagen bloqueada por seguridad');
    return;
  }
  dom.lightboxImage.src = src;
  dom.lightboxDownloadLink.href = src;
  dom.lightboxOverlay.classList.remove('hidden');
}

function closeLightbox() {
  dom.lightboxOverlay.classList.add('hidden');
  dom.lightboxImage.removeAttribute('src');
  dom.lightboxDownloadLink.removeAttribute('href');
}

// --- In-Chat Search Logic (Highlights with <mark> & Prev/Next Navigation) ---
function clearInChatHighlights() {
  const marks = dom.messagesContainer.querySelectorAll('mark.chat-highlight');
  marks.forEach((mark) => {
    const parent = mark.parentNode;
    if (!parent) return;
    parent.replaceChild(document.createTextNode(mark.textContent), mark);
    parent.normalize();
  });
  state.searchMatches = [];
  state.currentSearchIndex = -1;
}

function highlightTextNodes(rootEl, lowerQuery, matchesOut) {
  const walker = document.createTreeWalker(rootEl, NodeFilter.SHOW_TEXT, null);
  const textNodes = [];
  let node;
  while ((node = walker.nextNode())) {
    if (node.nodeValue && node.nodeValue.toLowerCase().includes(lowerQuery)) {
      textNodes.push(node);
    }
  }

  textNodes.forEach((textNode) => {
    const raw = textNode.nodeValue;
    const lower = raw.toLowerCase();
    const frag = document.createDocumentFragment();
    let cursor = 0;
    let idx = lower.indexOf(lowerQuery, cursor);

    while (idx !== -1) {
      if (idx > cursor) {
        frag.appendChild(document.createTextNode(raw.slice(cursor, idx)));
      }
      const mark = document.createElement('mark');
      mark.className = 'chat-highlight';
      mark.textContent = raw.slice(idx, idx + lowerQuery.length);
      frag.appendChild(mark);
      matchesOut.push(mark);

      cursor = idx + lowerQuery.length;
      idx = lower.indexOf(lowerQuery, cursor);
    }

    if (cursor < raw.length) {
      frag.appendChild(document.createTextNode(raw.slice(cursor)));
    }
    textNode.parentNode.replaceChild(frag, textNode);
  });
}

function focusSearchMatch(targetIdx) {
  const total = state.searchMatches.length;
  if (total === 0) {
    dom.searchMatchesCount.textContent = '0/0';
    dom.searchPrevBtn.disabled = true;
    dom.searchNextBtn.disabled = true;
    return;
  }

  state.searchMatches.forEach((m) => m.classList.remove('current'));
  state.currentSearchIndex = ((targetIdx % total) + total) % total;
  const activeMark = state.searchMatches[state.currentSearchIndex];
  activeMark.classList.add('current');
  dom.searchMatchesCount.textContent = `${state.currentSearchIndex + 1}/${total}`;
  dom.searchPrevBtn.disabled = false;
  dom.searchNextBtn.disabled = false;

  activeMark.scrollIntoView({
    behavior: prefersReducedMotion() ? 'auto' : 'smooth',
    block: 'center'
  });
}

function handleInChatSearch(query) {
  clearInChatHighlights();
  const cleanQuery = String(query || '').toLowerCase().trim();

  if (!cleanQuery) {
    focusSearchMatch(-1);
    return;
  }

  const searchableNodes = dom.messagesContainer.querySelectorAll(
    '.message-row .msg-text, .message-row .msg-author, .message-row .file-name'
  );
  const found = [];
  searchableNodes.forEach((el) => highlightTextNodes(el, cleanQuery, found));
  state.searchMatches = found;
  focusSearchMatch(0);
}

// --- Event Listeners Setup ---
function setupEvents() {
  let lastTypingTime = 0;

  dom.messageInput.addEventListener('input', () => {
    if (dom.messageInput.scrollHeight > 46 || dom.messageInput.style.height !== '') {
      dom.messageInput.style.height = 'auto';
      dom.messageInput.style.height = Math.min(dom.messageInput.scrollHeight, 120) + 'px';
    }
    updateActionBtnState();

    const now = Date.now();
    if (now - lastTypingTime > 1200) {
      lastTypingTime = now;
      broadcastPacket({
        type: 'TYPING',
        userId: state.currentUser.id,
        userName: state.currentUser.name
      });
    }
  });

  dom.messageInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  });

  dom.actionBtn.addEventListener('click', () => {
    const hasContent = dom.messageInput.value.trim().length > 0 || state.pendingAttachment !== null;
    if (hasContent) {
      sendMessage();
    } else if (!state.mediaRecorder) {
      startVoiceRecording();
    } else {
      stopVoiceRecording(true);
    }
  });

  dom.cancelVoiceBtn.addEventListener('click', () => stopVoiceRecording(false));

  // Attachments Dropdown
  dom.attachBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const isHidden = dom.attachMenu.classList.toggle('hidden');
    dom.attachBtn.setAttribute('aria-expanded', isHidden ? 'false' : 'true');
    dom.quickEmojisMenu.classList.add('hidden');
    dom.emojiBtn.setAttribute('aria-expanded', 'false');
  });

  dom.attachMenu.querySelectorAll('label.attach-item').forEach((label) => {
    label.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        const input = label.querySelector('input[type="file"]');
        if (input) input.click();
      }
    });
  });

  dom.imageFileInput.addEventListener('change', (e) => handleSelectedFile(e.target.files[0]));
  dom.docFileInput.addEventListener('change', (e) => handleSelectedFile(e.target.files[0]));
  dom.audioFileInput.addEventListener('change', (e) => handleSelectedFile(e.target.files[0]));
  dom.cancelAttachmentBtn.addEventListener('click', clearAttachment);

  // Emoji Picker
  dom.emojiBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    const isHidden = dom.quickEmojisMenu.classList.toggle('hidden');
    dom.emojiBtn.setAttribute('aria-expanded', isHidden ? 'false' : 'true');
    dom.attachMenu.classList.add('hidden');
    dom.attachBtn.setAttribute('aria-expanded', 'false');
  });

  dom.quickEmojisMenu.querySelectorAll('.emoji-opt').forEach((opt) => {
    opt.addEventListener('click', () => {
      dom.messageInput.value += opt.textContent;
      dom.quickEmojisMenu.classList.add('hidden');
      dom.emojiBtn.setAttribute('aria-expanded', 'false');
      updateActionBtnState();
      dom.messageInput.focus();
    });
  });

  document.addEventListener('click', () => {
    dom.attachMenu.classList.add('hidden');
    dom.attachBtn.setAttribute('aria-expanded', 'false');
    dom.quickEmojisMenu.classList.add('hidden');
    dom.emojiBtn.setAttribute('aria-expanded', 'false');
  });

  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (!dom.lightboxOverlay.classList.contains('hidden')) {
      closeLightbox();
    } else if (!dom.roomModal.classList.contains('hidden')) {
      dom.roomModal.classList.add('hidden');
    } else if (!dom.profileModal.classList.contains('hidden')) {
      dom.profileModal.classList.add('hidden');
    } else if (!dom.chatSearchBar.classList.contains('hidden')) {
      dom.chatSearchBar.classList.add('hidden');
      dom.inChatSearchInput.value = '';
      handleInChatSearch('');
    }
    dom.attachMenu.classList.add('hidden');
    dom.quickEmojisMenu.classList.add('hidden');
  });

  // In-Chat Search Bar Toggle, Input & Prev/Next
  dom.toggleSearchBtn.addEventListener('click', () => {
    dom.chatSearchBar.classList.toggle('hidden');
    if (!dom.chatSearchBar.classList.contains('hidden')) {
      dom.inChatSearchInput.focus();
    } else {
      dom.inChatSearchInput.value = '';
      handleInChatSearch('');
    }
  });

  dom.closeSearchBtn.addEventListener('click', () => {
    dom.chatSearchBar.classList.add('hidden');
    dom.inChatSearchInput.value = '';
    handleInChatSearch('');
  });

  dom.inChatSearchInput.addEventListener('input', (e) => {
    handleInChatSearch(e.target.value);
  });

  dom.inChatSearchInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && state.searchMatches.length > 0) {
      e.preventDefault();
      focusSearchMatch(state.currentSearchIndex + (e.shiftKey ? -1 : 1));
    }
  });

  dom.searchPrevBtn.addEventListener('click', () => {
    focusSearchMatch(state.currentSearchIndex - 1);
  });

  dom.searchNextBtn.addEventListener('click', () => {
    focusSearchMatch(state.currentSearchIndex + 1);
  });

  // Drag and drop support
  window.addEventListener('dragenter', (e) => {
    e.preventDefault();
    dom.dragDropOverlay.classList.remove('hidden');
  });

  dom.dragDropOverlay.addEventListener('dragleave', (e) => {
    e.preventDefault();
    dom.dragDropOverlay.classList.add('hidden');
  });

  dom.dragDropOverlay.addEventListener('dragover', (e) => e.preventDefault());

  dom.dragDropOverlay.addEventListener('drop', (e) => {
    e.preventDefault();
    dom.dragDropOverlay.classList.add('hidden');
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      handleSelectedFile(e.dataTransfer.files[0]);
    }
  });

  // Clipboard paste (Ctrl+V) images
  window.addEventListener('paste', (e) => {
    if (e.clipboardData && e.clipboardData.files.length > 0) {
      handleSelectedFile(e.clipboardData.files[0]);
    }
  });

  // Theme Toggle
  dom.themeToggleBtn.addEventListener('click', () => {
    const current = dom.html.getAttribute('data-theme');
    const next = current === 'dark' ? 'light' : 'dark';
    dom.html.setAttribute('data-theme', next);
    localStorage.setItem(STORAGE_PREFIX + 'theme', next);
  });

  const savedTheme = localStorage.getItem(STORAGE_PREFIX + 'theme');
  if (savedTheme === 'light' || savedTheme === 'dark') {
    dom.html.setAttribute('data-theme', savedTheme);
  }

  // Sidebar Mobile Toggle
  dom.sidebarToggleBtn.addEventListener('click', () => {
    dom.sidebar.classList.toggle('open');
  });

  // Room Modal triggers
  const openRoomModal = () => {
    dom.roomModal.classList.remove('hidden');
    dom.roomCodeInput.focus();
  };
  dom.menuBtn.addEventListener('click', openRoomModal);
  dom.newRoomBtn.addEventListener('click', openRoomModal);
  dom.joinRoomBtn.addEventListener('click', openRoomModal);
  dom.shareCodeBtn.addEventListener('click', openRoomModal);

  dom.closeRoomModal.addEventListener('click', () => {
    dom.roomModal.classList.add('hidden');
  });

  dom.roomModal.addEventListener('click', (e) => {
    if (e.target === dom.roomModal) dom.roomModal.classList.add('hidden');
  });

  dom.joinRoomForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const code = dom.roomCodeInput.value.trim();
    if (code) {
      connectToRoom(code);
      dom.roomModal.classList.add('hidden');
      dom.roomCodeInput.value = '';
    }
  });

  dom.createRandomRoomBtn.addEventListener('click', () => {
    connectToRoom(generateRoomCode());
    dom.roomModal.classList.add('hidden');
  });

  dom.copyCodeDirect.addEventListener('click', () => {
    navigator.clipboard.writeText(state.currentRoom).then(() => {
      showToast('Código copiado al portapapeles');
    }).catch(() => {});
  });

  dom.copyLinkDirect.addEventListener('click', () => {
    const shareUrl = `${window.location.origin}${window.location.pathname}?room=${encodeURIComponent(state.currentRoom)}`;
    navigator.clipboard.writeText(shareUrl).then(() => {
      showToast('Enlace de invitación copiado');
    }).catch(() => {});
  });

  // Profile Modal
  const openProfileModal = () => {
    dom.profileModal.classList.remove('hidden');
    dom.userDisplayNameInput.focus();
  };
  dom.openProfileBtn.addEventListener('click', openProfileModal);
  dom.myAvatarPreview.addEventListener('click', openProfileModal);
  dom.closeProfileModal.addEventListener('click', () => {
    dom.profileModal.classList.add('hidden');
  });
  dom.profileModal.addEventListener('click', (e) => {
    if (e.target === dom.profileModal) dom.profileModal.classList.add('hidden');
  });

  dom.avatarColorPalette.querySelectorAll('.color-dot').forEach((dot) => {
    dot.addEventListener('click', () => {
      state.currentUser.color = sanitizeColor(dot.getAttribute('data-color'), DEFAULT_PALETTE[0]);
      renderUserProfileUI();
    });
  });

  dom.saveProfileBtn.addEventListener('click', () => {
    const name = dom.userDisplayNameInput.value.trim();
    if (name) {
      state.currentUser.name = name;
      saveUserProfile();
      renderUserProfileUI();
      dom.profileModal.classList.add('hidden');
      showToast('Perfil actualizado');

      broadcastPacket({
        type: 'HANDSHAKE',
        user: {
          id: state.currentUser.id,
          name: state.currentUser.name,
          color: sanitizeColor(state.currentUser.color)
        }
      });
    }
  });

  // Lightbox close
  dom.closeLightboxBtn.addEventListener('click', closeLightbox);
  dom.lightboxOverlay.addEventListener('click', (e) => {
    if (e.target === dom.lightboxOverlay) closeLightbox();
  });

  // Accessible Confirm Clear Dialog (Replaces native blocking dialog)
  dom.clearChatBtn.addEventListener('click', () => {
    if (typeof dom.confirmClearDialog.showModal === 'function') {
      dom.confirmClearDialog.showModal();
    }
  });

  const closeClearModal = () => {
    if (dom.confirmClearDialog.open) {
      dom.confirmClearDialog.close();
    }
  };
  dom.closeClearDialog.addEventListener('click', closeClearModal);
  dom.cancelClearBtn.addEventListener('click', closeClearModal);
  dom.confirmClearDialog.addEventListener('click', (e) => {
    if (e.target === dom.confirmClearDialog) closeClearModal();
  });

  dom.confirmClearBtn.addEventListener('click', async () => {
    closeClearModal();
    state.messages = [];
    await clearRoomHistory(state.currentRoom);
    renderAllMessages();
    renderRecentRoomsUI();
    broadcastPacket({ type: 'CLEAR_CHAT' });
    try {
      await fetch('/api/clear', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ room: state.currentRoom })
      });
    } catch (_err) {}
    showToast('Historial limpiado');
  });

  // Sidebar search filter for recent rooms
  dom.searchInput.addEventListener('input', (e) => {
    filterSidebarRooms(e.target.value);
  });

  const triggerLifecycleSync = () => {
    const now = Date.now();
    if (!state.currentRoom || now - state.lastLifecycleSyncAt < 1500) return;
    state.lastLifecycleSyncAt = now;
    flushPendingUploads(state.currentRoom);
    syncMissedMessages(state.currentRoom);
    if (!state.eventSource || state.eventSource.readyState === 2) {
      setupServerSSE(state.currentRoom, true);
    }
    if (state.peers.size === 0 && (!state.peerInstance || state.peerInstance.destroyed)) {
      initPeerConnection(state.currentRoom, 0);
    }
  };

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) triggerLifecycleSync();
  });
  window.addEventListener('focus', triggerLifecycleSync);
  window.addEventListener('online', triggerLifecycleSync);

  window.addEventListener('beforeunload', () => {
    stopRoomLoops();
    closeServerSSE();
    if (state.peerInstance) {
      state.peerInstance.destroy();
    }
  });
}

// --- Application Bootstrapping ---
function init() {
  updateE2ENotice();
  loadUserProfile();
  loadRecentRooms();
  setupEvents();

  const urlParams = new URLSearchParams(window.location.search);
  const roomFromUrl = urlParams.get('room');
  const initialRoom = roomFromUrl || generateRoomCode();

  connectToRoom(initialRoom);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}
