import React, { useState, useEffect, useRef, useMemo } from "react";
import { initializeApp, getApps } from "firebase/app";
import { getDatabase, ref, set, push, onValue, remove, update } from "firebase/database";
import {
  Send,
  LogOut,
  Lock,
  Share2,
  Check,
  CheckCheck,
  Trash2,
  X,
  Search,
  ArrowLeft,
  Menu,
  MessageSquare,
  KeyRound,
  Plus,
  FileText,
  Shield,
  Ban,
  UserCheck,
  Clock,
  Eye,
} from "lucide-react";

const FALLBACK_FIREBASE_CONFIG = {
  apiKey: "AIzaSyAyYwfIHy0YYNjFoAu_B-W49XcZ9XDb2Pg",
  authDomain: "koruma-f1640.firebaseapp.com",
  databaseURL: "https://koruma-f1640-default-rtdb.firebaseio.com",
  projectId: "koruma-f1640",
  storageBucket: "koruma-f1640.firebasestorage.app",
  messagingSenderId: "1042468681792",
  appId: "1:1042468681792:web:812105890247feedab87a5",
  measurementId: "G-EXMHLYG52C",
};

const FIREBASE_CONFIG =
  typeof window !== "undefined" && window.__FIREBASE_CONFIG__
    ? window.__FIREBASE_CONFIG__
    : FALLBACK_FIREBASE_CONFIG;

const STORAGE_PREFIX = "note_app_";
const DB_ROOT = "note_app";
const SHARED_NOTES_KEY = "shared";
const ONE_HOUR_MS = 60 * 60 * 1000;

const DARK_THEME = {
  bg: "bg-[#0b131e] text-[#f5f5f5]",
  panel: "bg-[#17212b] text-[#f5f5f5]",
  header: "bg-[#17212b] border-[#0e1621] text-white",
  hover: "hover:bg-[#202b36]",
  activeRow: "bg-[#2b5278]",
  border: "border-[#0e1621]",
  divider: "border-[#232e3c]",
  input: "bg-[#242f3d] text-white placeholder-[#708499] border border-[#2f3d4f]",
  muted: "text-[#7f91a4]",
  chatBg: "bg-[#0e1621]",
  msgOut: "bg-[#2b87d1] text-white border border-[#4aa3eb]/40",
  msgIn: "bg-[#263849] text-[#f5f5f5] border border-[#3a5268]/50",
  accent: "bg-[#1d4ed8] hover:bg-[#1e40af] text-white",
  accentText: "text-[#60a5fa]",
};

const AVATAR_COLORS = [
  "bg-[#e17076]",
  "bg-[#faa774]",
  "bg-[#a695e7]",
  "bg-[#7bc862]",
  "bg-[#6ec9cb]",
  "bg-[#65aadd]",
  "bg-[#ee7aae]",
];

function getAvatarColor(str) {
  const s = String(str || "n");
  let sum = 0;
  for (let i = 0; i < s.length; i++) sum += s.charCodeAt(i);
  return AVATAR_COLORS[sum % AVATAR_COLORS.length];
}

function getInitials(name) {
  const clean = String(name || "N").trim();
  const parts = clean.split(/\s+/);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return clean.slice(0, 2).toUpperCase();
}

function normalizeNick(name) {
  return String(name || "").trim().toLocaleLowerCase("tr");
}

function isReservedFdName(rawName) {
  return String(rawName || "").trim().toLocaleUpperCase("tr") === "FD";
}

function hashSecret(secret) {
  const input = `note_fd_salt::${String(secret || "")}`;
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 =
    Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^
    Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 =
    Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^
    Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16);
}

function formatClock(ts) {
  if (!ts) return "";
  try {
    return new Date(Number(ts)).toLocaleTimeString("tr-TR", {
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "";
  }
}

function formatDateTime(ts) {
  if (!ts) return "";
  try {
    return new Date(Number(ts)).toLocaleString("tr-TR", {
      day: "2-digit",
      month: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "";
  }
}

export default function App() {
  const [nickname, setNickname] = useState("");
  const [activeSessionNick, setActiveSessionNick] = useState("");
  const [passwordInput, setPasswordInput] = useState("");
  const [autoClearOnClose, setAutoClearOnClose] = useState(() =>
    typeof window !== "undefined" &&
    window.localStorage.getItem(`${STORAGE_PREFIX}auto_clear_dm`) === "1"
  );
  const [storedFdAuth, setStoredFdAuth] = useState(() => {
    if (typeof window === "undefined") return null;
    try {
      return JSON.parse(
        window.localStorage.getItem(`${STORAGE_PREFIX}fd_auth`) || "null"
      );
    } catch {
      return null;
    }
  });
  const [userPasswords, setUserPasswords] = useState(() => {
    if (typeof window === "undefined") return {};
    try {
      return JSON.parse(
        window.localStorage.getItem(`${STORAGE_PREFIX}user_pass`) || "{}"
      );
    } catch {
      return {};
    }
  });
  const [isFdAuthenticated, setIsFdAuthenticated] = useState(false);
  const [entered, setEntered] = useState(false);

  const [myId] = useState(() => {
    if (typeof window === "undefined") return "note_guest";
    const existing = window.localStorage.getItem(`${STORAGE_PREFIX}uid`);
    if (existing) return existing;
    const created = "note_" + Math.random().toString(36).slice(2, 9);
    window.localStorage.setItem(`${STORAGE_PREFIX}uid`, created);
    return created;
  });

  const [toast, setToast] = useState("");
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [nowTick, setNowTick] = useState(() => Date.now());

  const [storedSecretAuth, setStoredSecretAuth] = useState(() => {
    if (typeof window === "undefined") return null;
    try {
      return JSON.parse(
        window.localStorage.getItem(`${STORAGE_PREFIX}secret_room_auth`) ||
          "null"
      );
    } catch {
      return null;
    }
  });
  const [secretModalOpen, setSecretModalOpen] = useState(false);
  const [secretModalMode, setSecretModalMode] = useState("verify");
  const [secretPassInput, setSecretPassInput] = useState("");
  const [secretPassConfirm, setSecretPassConfirm] = useState("");
  const [secretUnlocked, setSecretUnlocked] = useState(false);
  const [secretMessages, setSecretMessages] = useState(() => {
    if (typeof window === "undefined") return [];
    try {
      const saved = JSON.parse(
        window.localStorage.getItem(`${STORAGE_PREFIX}secret_room_msgs_v1`) ||
          "[]"
      );
      if (!Array.isArray(saved)) return [];
      const cutoff = Date.now() - ONE_HOUR_MS;
      return saved.filter((m) => !m?.ts || Number(m.ts) >= cutoff);
    } catch {
      return [];
    }
  });
  const [secretExpiredCount, setSecretExpiredCount] = useState(0);
  const [secretInput, setSecretInput] = useState("");
  const [selectedSecretMsgId, setSelectedSecretMsgId] = useState(null);

  const [notes, setNotes] = useState(() => {
    if (typeof window === "undefined") return [];
    try {
      return JSON.parse(
        window.localStorage.getItem(`${STORAGE_PREFIX}notes_v1`) || "[]"
      );
    } catch {
      return [];
    }
  });
  const [activeNoteId, setActiveNoteId] = useState(null);
  const [noteMessagesMap, setNoteMessagesMap] = useState(() => {
    if (typeof window === "undefined") return {};
    try {
      return JSON.parse(
        window.localStorage.getItem(`${STORAGE_PREFIX}note_msgs_v1`) || "{}"
      );
    } catch {
      return {};
    }
  });
  const [noteInput, setNoteInput] = useState("");
  const [newNoteModalOpen, setNewNoteModalOpen] = useState(false);
  const [newNoteTitle, setNewNoteTitle] = useState("");

  const [adminPanelOpen, setAdminPanelOpen] = useState(false);
  const [usersRegistry, setUsersRegistry] = useState(() => {
    if (typeof window === "undefined") return {};
    try {
      return JSON.parse(
        window.localStorage.getItem(`${STORAGE_PREFIX}users_registry`) || "{}"
      );
    } catch {
      return {};
    }
  });
  const [loginLogs, setLoginLogs] = useState([]);

  const [dbReady, setDbReady] = useState(false);
  const dbRef = useRef(null);
  const noteBottomRef = useRef(null);
  const secretBottomRef = useRef(null);
  const purgeInFlightRef = useRef(new Set());
  const pendingSyncRef = useRef([]);

  const tg = DARK_THEME;
  const effectiveNick = entered ? activeSessionNick : nickname;
  const isFdAdmin =
    entered && isReservedFdName(effectiveNick) && isFdAuthenticated;
  const myDisplayNick = isFdAdmin ? "FD" : effectiveNick.trim() || "Kullanıcı";

  function canDeleteNote(note) {
    if (isFdAdmin) return true;
    if (!note) return false;
    if (note.authorId) return note.authorId === myId;
    return normalizeNick(note.authorName) === normalizeNick(myDisplayNick);
  }

  function canDeleteNoteMsg(msg) {
    if (isFdAdmin) return true;
    if (!msg) return false;
    if (msg.senderId) return msg.senderId === myId;
    return normalizeNick(msg.senderName) === normalizeNick(myDisplayNick);
  }

  const activeNote = useMemo(
    () => notes.find((n) => n.id === activeNoteId) || null,
    [notes, activeNoteId]
  );
  const filteredNotes = useMemo(() => {
    const q = searchQuery.trim().toLocaleLowerCase("tr");
    return notes
      .filter((n) =>
        q ? (n.title || "").toLocaleLowerCase("tr").includes(q) : true
      )
      .sort((a, b) => Number(b.updatedAt || 0) - Number(a.updatedAt || 0));
  }, [notes, searchQuery]);

  const activeNoteMessages = useMemo(() => {
    if (!activeNoteId) return [];
    return (noteMessagesMap[activeNoteId] || [])
      .sort((a, b) => (a.ts || 0) - (b.ts || 0))
      .slice(-150);
  }, [activeNoteId, noteMessagesMap]);

  const pendingUsers = useMemo(
    () =>
      Object.entries(usersRegistry)
        .filter(([, u]) => u && u.status === "pending")
        .sort(
          (a, b) =>
            Number(b[1]?.requestedAt || 0) - Number(a[1]?.requestedAt || 0)
        ),
    [usersRegistry]
  );

  const managedUsers = useMemo(
    () =>
      Object.entries(usersRegistry)
        .filter(([, u]) => u && u.status !== "pending")
        .sort(
          (a, b) =>
            Number(b[1]?.lastLoginAt || 0) - Number(a[1]?.lastLoginAt || 0)
        ),
    [usersRegistry]
  );

  useEffect(() => {
    const t = setInterval(() => setNowTick(Date.now()), 30000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(""), 2600);
    return () => clearTimeout(t);
  }, [toast]);
  useEffect(() => {
    if (typeof window === "undefined") return;
    window.localStorage.setItem(
      `${STORAGE_PREFIX}auto_clear_dm`,
      autoClearOnClose ? "1" : "0"
    );
  }, [autoClearOnClose]);
  useEffect(() => {
    if (typeof window !== "undefined")
      window.localStorage.setItem(
        `${STORAGE_PREFIX}user_pass`,
        JSON.stringify(userPasswords)
      );
  }, [userPasswords]);
  useEffect(() => {
    if (typeof window !== "undefined")
      window.localStorage.setItem(
        `${STORAGE_PREFIX}users_registry`,
        JSON.stringify(usersRegistry)
      );
  }, [usersRegistry]);
  useEffect(() => {
    if (typeof window !== "undefined")
      window.localStorage.setItem(
        `${STORAGE_PREFIX}notes_v1`,
        JSON.stringify(notes)
      );
  }, [notes]);
  useEffect(() => {
    if (typeof window !== "undefined")
      window.localStorage.setItem(
        `${STORAGE_PREFIX}note_msgs_v1`,
        JSON.stringify(noteMessagesMap)
      );
  }, [noteMessagesMap]);
  useEffect(() => {
    if (typeof window === "undefined") return;
    const cutoff = Date.now() - ONE_HOUR_MS;
    const active = secretMessages.filter(
      (m) => !m?.ts || Number(m.ts) >= cutoff
    );
    window.localStorage.setItem(
      `${STORAGE_PREFIX}secret_room_msgs_v1`,
      JSON.stringify(active)
    );
  }, [secretMessages]);

  useEffect(() => {
    if (!FIREBASE_CONFIG || !FIREBASE_CONFIG.databaseURL) return;
    try {
      const app = getApps().length
        ? getApps()[0]
        : initializeApp(FIREBASE_CONFIG);
      dbRef.current = getDatabase(app);
      setDbReady(true);
      if (pendingSyncRef.current.length > 0) {
        const queue = [...pendingSyncRef.current];
        pendingSyncRef.current = [];
        queue.forEach((fn) => fn(dbRef.current));
      }
    } catch (err) {
      console.error("Firebase hatası:", err);
    }
  }, []);

  function runDbWrite(fn) {
    if (dbRef.current) {
      try {
        fn(dbRef.current);
      } catch (err) {
        console.error("DB yazma hatası:", err);
      }
    } else {
      pendingSyncRef.current.push(fn);
    }
  }

  useEffect(() => {
    if (!dbReady || !dbRef.current) return;
    const unsubFd = onValue(
      ref(dbRef.current, `${DB_ROOT}/admin_config/fd`),
      (snap) => {
        const val = snap.val();
        if (val?.passwordHash) {
          setStoredFdAuth(val);
          window.localStorage.setItem(
            `${STORAGE_PREFIX}fd_auth`,
            JSON.stringify(val)
          );
        }
      }
    );
    const unsubSec = onValue(
      ref(dbRef.current, `${DB_ROOT}/secret_room_config`),
      (snap) => {
        const val = snap.val();
        if (val?.passwordHash) {
          setStoredSecretAuth(val);
          window.localStorage.setItem(
            `${STORAGE_PREFIX}secret_room_auth`,
            JSON.stringify(val)
          );
        }
      }
    );
    const unsubUsers = onValue(
      ref(dbRef.current, `${DB_ROOT}/users_registry`),
      (snap) => {
        const val = snap.val();
        setUsersRegistry(val && typeof val === "object" ? val : {});
      }
    );
    const unsubLogs = onValue(
      ref(dbRef.current, `${DB_ROOT}/login_logs`),
      (snap) => {
        const val = snap.val() || {};
        const list = Object.entries(val)
          .map(([id, item]) => ({ id, ...item }))
          .sort((a, b) => Number(b?.ts || 0) - Number(a?.ts || 0))
          .slice(0, 100);
        setLoginLogs(list);
      }
    );
    return () => {
      unsubFd();
      unsubSec();
      unsubUsers();
      unsubLogs();
    };
  }, [dbReady]);

  useEffect(() => {
    if (!entered || !dbReady || !dbRef.current) return;
    return onValue(
      ref(dbRef.current, `${DB_ROOT}/notes/${SHARED_NOTES_KEY}`),
      (snap) => {
        const val = snap.val() || {};
        const list = Object.entries(val)
          .map(([fbKey, item]) => ({ id: item?.id || fbKey, fbKey, ...item }))
          .filter((n) => n?.title);
        setNotes(list);
      }
    );
  }, [entered, dbReady]);

  function purgeExpiredMessagesAtPath(dbPath, noticePath, entries, currentNow) {
    if (!dbPath || !Array.isArray(entries) || entries.length === 0) return;
    const expired = entries.filter(
      (m) => m?.ts && currentNow - Number(m.ts) >= ONE_HOUR_MS
    );
    if (!expired.length) return;
    let addedCount = 0;
    expired.forEach((m) => {
      const key = m.fbKey || m.id;
      if (!key || purgeInFlightRef.current.has(key)) return;
      purgeInFlightRef.current.add(key);
      addedCount += 1;
      runDbWrite((db) => remove(ref(db, `${dbPath}/${key}`)));
    });
    if (addedCount > 0 && noticePath) {
      runDbWrite((db) =>
        push(ref(db, noticePath), { count: addedCount, ts: currentNow })
      );
    }
  }

  useEffect(() => {
    if (!entered || !secretUnlocked) {
      setSecretExpiredCount(0);
      return;
    }
    if (!dbReady || !dbRef.current) return;
    const msgsPath = `${DB_ROOT}/secret_room/messages`;
    const noticePath = `${DB_ROOT}/secret_room/expired_notices`;
    const unsubMsgs = onValue(ref(dbRef.current, msgsPath), (snap) => {
      const val = snap.val() || {};
      const entries = Object.entries(val)
        .map(([fbKey, item]) => ({ id: item?.id || fbKey, fbKey, ...item }))
        .sort((a, b) => (a.ts || 0) - (b.ts || 0));
      purgeExpiredMessagesAtPath(msgsPath, noticePath, entries, Date.now());
      const remoteList = entries
        .filter(
          (m) =>
            (!m?.ts || Date.now() - Number(m.ts) < ONE_HOUR_MS) &&
            !m?.deletedFor?.[myId]
        )
        .slice(-150);
      setSecretMessages((prev) => {
        const prevActive = prev.filter(
          (p) => !p?.ts || Date.now() - Number(p.ts) < ONE_HOUR_MS
        );
        const localPending = prevActive.filter(
          (p) =>
            String(p.id || "").startsWith("sec_") &&
            !remoteList.some((r) => r.id === p.id)
        );
        return [...remoteList, ...localPending].slice(-150);
      });
    });
    const unsubNotices = onValue(ref(dbRef.current, noticePath), (snap) => {
      const val = snap.val() || {};
      setSecretExpiredCount(
        Object.values(val).reduce(
          (acc, item) => acc + (Number(item?.count) || 1),
          0
        )
      );
    });
    return () => {
      unsubMsgs();
      unsubNotices();
    };
  }, [entered, secretUnlocked, dbReady, myId, nowTick]);

  useEffect(() => {
    if (secretUnlocked && secretBottomRef.current)
      secretBottomRef.current.scrollIntoView({ behavior: "smooth" });
  }, [secretMessages, secretUnlocked]);

  useEffect(() => {
    if (!entered || !activeNoteId || !dbReady || !dbRef.current) {
      return;
    }
    const msgsPath = `${DB_ROOT}/note_messages/${SHARED_NOTES_KEY}/${activeNoteId}`;
    const unsubMsgs = onValue(ref(dbRef.current, msgsPath), (snap) => {
      const val = snap.val() || {};
      const entries = Object.entries(val)
        .map(([fbKey, item]) => ({ id: item?.id || fbKey, fbKey, ...item }))
        .sort((a, b) => (a.ts || 0) - (b.ts || 0));
      setNoteMessagesMap((prev) => ({
        ...prev,
        [activeNoteId]: entries,
      }));
    });
    return () => {
      unsubMsgs();
    };
  }, [entered, activeNoteId, dbReady]);

  useEffect(() => {
    if (activeNoteId && noteBottomRef.current)
      noteBottomRef.current.scrollIntoView({ behavior: "smooth" });
  }, [activeNoteMessages, activeNoteId]);

  function resetToCleanLogin() {
    setActiveSessionNick("");
    setNickname("");
    setPasswordInput("");
    setIsFdAuthenticated(false);
    setAdminPanelOpen(false);
    setSecretModalOpen(false);
    setSecretPassInput("");
    setSecretPassConfirm("");
    setNewNoteModalOpen(false);
    setNewNoteTitle("");
    setActiveNoteId(null);
    setSecretUnlocked(false);
    setSelectedSecretMsgId(null);
    setDrawerOpen(false);
    setEntered(false);
  }

  function recordLoginLog(userKey, displayNick, outcome) {
    runDbWrite((db) =>
      push(ref(db, `${DB_ROOT}/login_logs`), {
        userKey,
        nickname: displayNick,
        outcome,
        ts: Date.now(),
      })
    );
  }

  function handleEnter(e) {
    if (e) e.preventDefault();
    const cleanNick = nickname.trim();
    const pass = passwordInput.trim();
    if (!cleanNick || pass.length < 4) return resetToCleanLogin();

    if (isReservedFdName(cleanNick)) {
      const incomingHash = hashSecret(pass);
      if (!storedFdAuth?.passwordHash) {
        const rec = {
          passwordHash: incomingHash,
          ownerId: myId,
          createdAt: Date.now(),
        };
        setStoredFdAuth(rec);
        window.localStorage.setItem(
          `${STORAGE_PREFIX}fd_auth`,
          JSON.stringify(rec)
        );
        runDbWrite((db) => set(ref(db, `${DB_ROOT}/admin_config/fd`), rec));
      } else if (incomingHash !== storedFdAuth.passwordHash) {
        return resetToCleanLogin();
      }
      recordLoginLog("fd", "FD", "approved");
      setPasswordInput("");
      setNickname("");
      setActiveSessionNick("FD");
      setIsFdAuthenticated(true);
      setEntered(true);
      return;
    }

    const userKey = normalizeNick(cleanNick);
    const incomingHash = hashSecret(pass);
    const existingRecord = usersRegistry[userKey];

    if (existingRecord?.status === "blocked") {
      recordLoginLog(userKey, cleanNick, "blocked");
      return resetToCleanLogin();
    }

    const savedHash = existingRecord?.passwordHash || userPasswords[userKey];
    if (savedHash && savedHash !== incomingHash) {
      return resetToCleanLogin();
    }

    if (!existingRecord) {
      const now = Date.now();
      const pendingRecord = {
        nickname: cleanNick,
        passwordHash: incomingHash,
        status: "pending",
        requestedAt: now,
        lastLoginAt: now,
      };
      setUserPasswords((prev) => ({ ...prev, [userKey]: incomingHash }));
      setUsersRegistry((prev) => ({ ...prev, [userKey]: pendingRecord }));
      runDbWrite((db) =>
        set(ref(db, `${DB_ROOT}/users_registry/${userKey}`), pendingRecord)
      );
      recordLoginLog(userKey, cleanNick, "pending");
      return resetToCleanLogin();
    }

    if (existingRecord.status !== "approved") {
      recordLoginLog(userKey, cleanNick, "pending");
      return resetToCleanLogin();
    }

    setUserPasswords((prev) => ({ ...prev, [userKey]: incomingHash }));
    runDbWrite((db) =>
      update(ref(db, `${DB_ROOT}/users_registry/${userKey}`), {
        lastLoginAt: Date.now(),
      })
    );
    recordLoginLog(userKey, cleanNick, "approved");

    setPasswordInput("");
    setNickname("");
    setIsFdAuthenticated(false);
    setActiveSessionNick(cleanNick);
    setEntered(true);
  }

  function handleApproveUser(userKey) {
    if (!userKey) return;
    setUsersRegistry((prev) =>
      prev[userKey]
        ? {
            ...prev,
            [userKey]: {
              ...prev[userKey],
              status: "approved",
              approvedAt: Date.now(),
            },
          }
        : prev
    );
    runDbWrite((db) =>
      update(ref(db, `${DB_ROOT}/users_registry/${userKey}`), {
        status: "approved",
        approvedAt: Date.now(),
      })
    );
    setToast("Kullanıcı onaylandı.");
  }

  function handleBlockUser(userKey) {
    if (!userKey) return;
    setUsersRegistry((prev) =>
      prev[userKey]
        ? {
            ...prev,
            [userKey]: {
              ...prev[userKey],
              status: "blocked",
              blockedAt: Date.now(),
            },
          }
        : prev
    );
    runDbWrite((db) =>
      update(ref(db, `${DB_ROOT}/users_registry/${userKey}`), {
        status: "blocked",
        blockedAt: Date.now(),
      })
    );
    setToast("Kullanıcı engellendi.");
  }

  function handleUnblockUser(userKey) {
    if (!userKey) return;
    setUsersRegistry((prev) =>
      prev[userKey]
        ? {
            ...prev,
            [userKey]: {
              ...prev[userKey],
              status: "approved",
              blockedAt: null,
            },
          }
        : prev
    );
    runDbWrite((db) =>
      update(ref(db, `${DB_ROOT}/users_registry/${userKey}`), {
        status: "approved",
        blockedAt: null,
      })
    );
    setToast("Engel kaldırıldı.");
  }

  function handleCopyInvite() {
    const shareUrl =
      typeof window !== "undefined" && window.location?.origin
        ? window.location.origin
        : "";
    navigator.clipboard
      ?.writeText(shareUrl ? `Not Defterim: ${shareUrl}` : "Not Defterim")
      .catch(() => {});
    setCopiedInvite(true);
    setToast("Bağlantı kopyalandı.");
    setTimeout(() => setCopiedInvite(false), 2000);
  }

  function handleCreateNote(e) {
    if (e) e.preventDefault();
    const title = newNoteTitle.trim();
    if (!title) return;
    const now = Date.now();
    const note = {
      id: "note_" + now + "_" + Math.random().toString(36).slice(2, 6),
      title,
      authorId: myId,
      authorName: myDisplayNick,
      createdAt: now,
      updatedAt: now,
    };
    setNotes((prev) => [note, ...prev]);
    runDbWrite((db) =>
      set(ref(db, `${DB_ROOT}/notes/${SHARED_NOTES_KEY}/${note.id}`), note)
    );
    setNewNoteTitle("");
    setNewNoteModalOpen(false);
    setSecretUnlocked(false);
    setActiveNoteId(note.id);
    setToast("Not oluşturuldu.");
  }

  function handleDeleteNote(note) {
    const noteObj = typeof note === "string" ? notes.find((n) => n.id === note) : note;
    if (!noteObj || !canDeleteNote(noteObj)) {
      setToast("Bu notu yalnızca sahibi veya FD silebilir.");
      return;
    }
    const noteId = noteObj.id;
    setNotes((prev) => prev.filter((n) => n.id !== noteId));
    setNoteMessagesMap((prev) => {
      const next = { ...prev };
      delete next[noteId];
      return next;
    });
    if (activeNoteId === noteId) setActiveNoteId(null);
    runDbWrite((db) => {
      remove(ref(db, `${DB_ROOT}/notes/${SHARED_NOTES_KEY}/${noteId}`));
      remove(ref(db, `${DB_ROOT}/note_messages/${SHARED_NOTES_KEY}/${noteId}`));
    });
    setToast("Not silindi.");
  }

  function handleCloseNote() {
    if (activeNoteId && autoClearOnClose) {
      if (isFdAdmin) {
        setNoteMessagesMap((prev) => {
          const next = { ...prev };
          delete next[activeNoteId];
          return next;
        });
        runDbWrite((db) => {
          remove(
            ref(db, `${DB_ROOT}/note_messages/${SHARED_NOTES_KEY}/${activeNoteId}`)
          );
        });
        setToast("Not kapatılırken temizlendi.");
      } else {
        const currentMsgs = noteMessagesMap[activeNoteId] || [];
        const mineMsgs = currentMsgs.filter((m) => canDeleteNoteMsg(m));
        setNoteMessagesMap((prev) => ({
          ...prev,
          [activeNoteId]: currentMsgs.filter((m) => !canDeleteNoteMsg(m)),
        }));
        mineMsgs.forEach((m) => {
          if (m.fbKey) {
            runDbWrite((db) =>
              remove(
                ref(
                  db,
                  `${DB_ROOT}/note_messages/${SHARED_NOTES_KEY}/${activeNoteId}/${m.fbKey}`
                )
              )
            );
          }
        });
        if (mineMsgs.length > 0) setToast("Kendi mesajlarınız temizlendi.");
      }
    }
    setActiveNoteId(null);
  }

  function handleSendNoteMsg(e) {
    e.preventDefault();
    if (!activeNoteId || !noteInput.trim()) return;
    const clean = noteInput.trim();
    setNoteInput("");
    const now = Date.now();
    const msg = {
      id: "nm_" + now + "_" + Math.random().toString(36).slice(2, 5),
      senderId: myId,
      senderName: myDisplayNick,
      text: clean,
      ts: now,
    };
    setNoteMessagesMap((prev) => ({
      ...prev,
      [activeNoteId]: [...(prev[activeNoteId] || []).slice(-149), msg],
    }));
    setNotes((prev) =>
      prev.map((n) =>
        n.id === activeNoteId
          ? {
              ...n,
              updatedAt: now,
              lastPreview: clean,
            }
          : n
      )
    );
    runDbWrite((db) => {
      push(
        ref(db, `${DB_ROOT}/note_messages/${SHARED_NOTES_KEY}/${activeNoteId}`),
        msg
      );
      set(
        ref(db, `${DB_ROOT}/notes/${SHARED_NOTES_KEY}/${activeNoteId}/updatedAt`),
        now
      );
      set(
        ref(
          db,
          `${DB_ROOT}/notes/${SHARED_NOTES_KEY}/${activeNoteId}/lastPreview`
        ),
        clean
      );
    });
  }

  function handleDeleteNoteMsg(msg) {
    if (!activeNoteId || !msg) return;
    if (!canDeleteNoteMsg(msg)) {
      setToast("Bu mesajı yalnızca yazan kişi veya FD silebilir.");
      return;
    }
    const key = msg.fbKey || msg.id;
    setNoteMessagesMap((prev) => ({
      ...prev,
      [activeNoteId]: (prev[activeNoteId] || []).filter(
        (item) => (item.fbKey || item.id) !== key
      ),
    }));
    if (msg.fbKey) {
      runDbWrite((db) =>
        remove(
          ref(
            db,
            `${DB_ROOT}/note_messages/${SHARED_NOTES_KEY}/${activeNoteId}/${msg.fbKey}`
          )
        )
      );
    }
    setToast("Mesaj silindi.");
  }

  function handleClearActiveNoteMsgs() {
    if (!activeNoteId) return;
    if (isFdAdmin) {
      setNoteMessagesMap((prev) => {
        const next = { ...prev };
        delete next[activeNoteId];
        return next;
      });
      runDbWrite((db) => {
        remove(
          ref(db, `${DB_ROOT}/note_messages/${SHARED_NOTES_KEY}/${activeNoteId}`)
        );
      });
      setToast("Tüm mesajlar temizlendi.");
      return;
    }

    const currentMsgs = noteMessagesMap[activeNoteId] || [];
    const mineMsgs = currentMsgs.filter((m) => canDeleteNoteMsg(m));
    if (mineMsgs.length === 0) {
      setToast("Silebileceğiniz kendi mesajınız yok.");
      return;
    }
    setNoteMessagesMap((prev) => ({
      ...prev,
      [activeNoteId]: currentMsgs.filter((m) => !canDeleteNoteMsg(m)),
    }));
    mineMsgs.forEach((m) => {
      if (m.fbKey) {
        runDbWrite((db) =>
          remove(
            ref(
              db,
              `${DB_ROOT}/note_messages/${SHARED_NOTES_KEY}/${activeNoteId}/${m.fbKey}`
            )
          )
        );
      }
    });
    setToast("Kendi mesajlarınız temizlendi.");
  }

  function handleVerifySecretPass(e) {
    if (e) e.preventDefault();
    const pass = secretPassInput.trim();
    if (pass.length < 4) return resetToCleanLogin();
    const incomingHash = hashSecret(pass);

    if (
      isFdAdmin &&
      (secretModalMode === "set" || !storedSecretAuth?.passwordHash)
    ) {
      if (secretPassConfirm.trim() !== pass) return resetToCleanLogin();
      const rec = {
        passwordHash: incomingHash,
        createdBy: "FD",
        createdAt: Date.now(),
      };
      setStoredSecretAuth(rec);
      window.localStorage.setItem(
        `${STORAGE_PREFIX}secret_room_auth`,
        JSON.stringify(rec)
      );
      runDbWrite((db) =>
        set(ref(db, `${DB_ROOT}/secret_room_config`), rec)
      );
      setActiveNoteId(null);
      setSecretUnlocked(true);
      setSecretModalOpen(false);
      setSecretPassInput("");
      setSecretPassConfirm("");
      setToast("Şifre güncellendi.");
      return;
    }

    if (
      !storedSecretAuth?.passwordHash ||
      incomingHash !== storedSecretAuth.passwordHash
    ) {
      return resetToCleanLogin();
    }
    setActiveNoteId(null);
    setSecretUnlocked(true);
    setSecretModalOpen(false);
    setSecretPassInput("");
    setSecretPassConfirm("");
  }

  function handleSendSecretMsg(e) {
    e.preventDefault();
    if (!secretUnlocked || !secretInput.trim()) return;
    const clean = secretInput.trim();
    setSecretInput("");
    const now = Date.now();
    const msg = {
      id: "sec_" + now + "_" + Math.random().toString(36).slice(2, 5),
      senderId: myId,
      senderName: myDisplayNick,
      text: clean,
      ts: now,
      seenBy: { [myId]: { name: myDisplayNick, ts: now } },
    };
    setSecretMessages((prev) => [...prev.slice(-149), msg]);
    runDbWrite((db) =>
      push(ref(db, `${DB_ROOT}/secret_room/messages`), msg)
    );
  }

  function handleClickSecretMsg(msg) {
    const key = msg.fbKey || msg.id;
    setSelectedSecretMsgId((prev) => (prev === key ? null : key));
    if (msg.fbKey) {
      runDbWrite((db) =>
        set(
          ref(db, `${DB_ROOT}/secret_room/messages/${msg.fbKey}/seenBy/${myId}`),
          { name: myDisplayNick, ts: Date.now() }
        )
      );
    }
  }

  function handleDeleteSecretMsg(msg) {
    const key = msg.fbKey || msg.id;
    if (key) {
      if (!msg.ts || Date.now() - Number(msg.ts) < ONE_HOUR_MS) {
        runDbWrite((db) =>
          set(
            ref(
              db,
              `${DB_ROOT}/secret_room/messages/${key}/deletedFor/${myId}`
            ),
            true
          )
        );
      } else {
        runDbWrite((db) =>
          remove(ref(db, `${DB_ROOT}/secret_room/messages/${key}`))
        );
      }
    }
    setSecretMessages((prev) =>
      prev.filter((item) => (item.fbKey || item.id) !== key)
    );
    if (selectedSecretMsgId === key) setSelectedSecretMsgId(null);
    setToast("Mesaj silindi.");
  }

  function handleClearSecretRoom() {
    runDbWrite((db) => {
      remove(ref(db, `${DB_ROOT}/secret_room/messages`));
      remove(ref(db, `${DB_ROOT}/secret_room/expired_notices`));
    });
    if (typeof window !== "undefined") {
      window.localStorage.removeItem(`${STORAGE_PREFIX}secret_room_msgs_v1`);
    }
    setSecretMessages([]);
    setSecretExpiredCount(0);
    setSelectedSecretMsgId(null);
    setToast("Temizlendi.");
  }

  const hasRightPaneActive = Boolean(activeNote || secretUnlocked);

  if (!entered) {
    return (
      <div
        className={`min-h-[100dvh] ${tg.bg} flex flex-col justify-between p-3.5`}
      >
        <header className="w-full max-w-md mx-auto flex items-center gap-2">
          <Lock className={`w-4 h-4 ${tg.accentText}`} />
          <span className="font-bold text-sm tracking-wide uppercase">
            Not Defterim
          </span>
        </header>
        <main className="w-full max-w-sm mx-auto my-auto">
          <div
            className={`${tg.panel} rounded-2xl shadow-xl border ${tg.divider} p-5 space-y-4`}
          >
            <div className="flex items-center gap-3 pb-2.5 border-b border-white/10">
              <div className="w-10 h-10 rounded-xl flex items-center justify-center bg-[#1e3a5f] text-sky-300">
                <Lock className="w-5 h-5" />
              </div>
              <div>
                <h1 className="text-base font-bold">Not Defterim</h1>
                <p className={`text-xs ${tg.muted}`}>Kullanıcı Girişi</p>
              </div>
            </div>
            <form onSubmit={handleEnter} className="space-y-3.5">
              <div className="space-y-1">
                <label className={`block text-xs font-semibold ${tg.muted}`}>
                  Kullanıcı Adı
                </label>
                <input
                  type="text"
                  maxLength={20}
                  autoComplete="off"
                  value={nickname}
                  onChange={(e) => setNickname(e.target.value)}
                  placeholder="Kullanıcı adınız"
                  className={`w-full px-3.5 py-2 rounded-lg text-sm outline-none focus:ring-2 focus:ring-[#2563eb] ${tg.input}`}
                />
              </div>
              <div className="space-y-1">
                <label className={`block text-xs font-semibold ${tg.muted}`}>
                  Şifre
                </label>
                <input
                  type="password"
                  autoComplete="current-password"
                  value={passwordInput}
                  onChange={(e) => setPasswordInput(e.target.value)}
                  placeholder="••••••••"
                  className={`w-full px-3.5 py-2 rounded-lg text-sm outline-none focus:ring-2 focus:ring-[#2563eb] ${tg.input}`}
                />
              </div>
              <button
                type="submit"
                className={`w-full py-2.5 rounded-lg font-semibold text-sm shadow ${tg.accent}`}
              >
                Giriş Yap
              </button>
            </form>
          </div>
        </main>
        <footer
          className={`w-full max-w-md mx-auto text-center text-[11px] ${tg.muted}`}
        >
          Not Defterim
        </footer>
      </div>
    );
  }

  return (
    <div className={`h-[100dvh] w-full overflow-hidden flex flex-col ${tg.bg}`}>
      {toast && (
        <div className="fixed top-14 left-1/2 -translate-x-1/2 z-[70] bg-black/80 text-white text-xs font-medium px-3.5 py-1.5 rounded-full shadow-lg">
          {toast}
        </div>
      )}
      <div className="flex-1 min-h-0 flex overflow-hidden relative">
        <aside
          className={`${
            hasRightPaneActive ? "hidden md:flex" : "flex"
          } flex-col w-full md:w-[340px] lg:w-[380px] shrink-0 ${tg.panel} border-r ${tg.divider}`}
        >
          <header
            className={`h-12 px-2.5 flex items-center justify-between gap-2 shrink-0 ${tg.header}`}
          >
            <div className="flex items-center gap-1.5 min-w-0">
              <button
                type="button"
                onClick={() => setDrawerOpen(true)}
                className="p-1.5 rounded-full hover:bg-white/10"
              >
                <Menu className="w-5 h-5" />
              </button>
              <span className="font-bold text-base truncate">Notlarım</span>
              {isFdAdmin && (
                <span className="px-1.5 py-0.5 rounded bg-amber-400 text-slate-950 text-[10px] font-black">
                  FD
                </span>
              )}
            </div>
            <div className="flex items-center gap-1 shrink-0">
              {isFdAdmin && (
                <button
                  type="button"
                  onClick={() => setAdminPanelOpen(true)}
                  className="relative px-2 py-1 rounded-full bg-amber-400/20 text-amber-300 border border-amber-400/40 text-xs font-semibold inline-flex items-center gap-1"
                  title="FD Yönetici Paneli"
                >
                  <Shield className="w-3.5 h-3.5" />
                  <span>Panel</span>
                  {pendingUsers.length > 0 && (
                    <span className="px-1 rounded-full bg-amber-400 text-slate-950 text-[10px] font-black">
                      {pendingUsers.length}
                    </span>
                  )}
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setNewNoteTitle("");
                  setNewNoteModalOpen(true);
                }}
                className="px-2.5 py-1 rounded-full bg-[#2481cc] hover:bg-[#1e70b3] text-white text-xs font-semibold inline-flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Yeni Not Oluştur</span>
              </button>
              <button
                type="button"
                onClick={handleCopyInvite}
                className="p-1.5 rounded-full hover:bg-white/10"
              >
                {copiedInvite ? (
                  <Check className="w-4 h-4 text-emerald-300" />
                ) : (
                  <Share2 className="w-4 h-4" />
                )}
              </button>
            </div>
          </header>
          <div className={`p-2 border-b ${tg.divider}`}>
            <div
              className={`flex items-center gap-2 px-3 py-1.5 rounded-full ${tg.input}`}
            >
              <Search className={`w-4 h-4 shrink-0 ${tg.muted}`} />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Notlarda ara..."
                className="w-full bg-transparent text-xs outline-none"
              />
              {searchQuery && (
                <button type="button" onClick={() => setSearchQuery("")}>
                  <X className={`w-4 h-4 ${tg.muted}`} />
                </button>
              )}
            </div>
          </div>
          <div className="flex-1 min-h-0 overflow-y-auto">
            {filteredNotes.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-full px-6 text-center space-y-3">
                <div className="w-14 h-14 rounded-full flex items-center justify-center bg-[#202b36]">
                  <FileText className={`w-7 h-7 ${tg.accentText}`} />
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setNewNoteTitle("");
                    setNewNoteModalOpen(true);
                  }}
                  className={`px-4 py-2 rounded-full text-xs font-semibold inline-flex items-center gap-2 shadow ${tg.accent}`}
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Yeni Not Oluştur</span>
                </button>
              </div>
            ) : (
              filteredNotes.map((note) => {
                const isSelected = activeNoteId === note.id;
                const msgs = noteMessagesMap[note.id] || [];
                const lastMsg = msgs[msgs.length - 1];
                const author = note.authorName || lastMsg?.senderName;
                const allowDelete = canDeleteNote(note);
                return (
                  <div
                    key={note.id}
                    className={`w-full px-3 py-2.5 flex items-center gap-2.5 border-b ${tg.divider} ${
                      isSelected ? tg.activeRow : tg.hover
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setSecretUnlocked(false);
                        setActiveNoteId(note.id);
                      }}
                      className="flex items-center gap-2.5 min-w-0 flex-1 text-left"
                    >
                      <div
                        className={`w-11 h-11 rounded-full ${getAvatarColor(
                          note.title
                        )} flex items-center justify-center text-white font-bold text-xs shrink-0`}
                      >
                        {getInitials(note.title)}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-sm truncate">
                            {note.title}
                          </span>
                          <span
                            className={`text-[11px] shrink-0 ${
                              isSelected ? "text-white/80" : tg.muted
                            }`}
                          >
                            {formatClock(lastMsg?.ts || note.updatedAt)}
                          </span>
                        </div>
                        <p
                          className={`text-xs truncate mt-0.5 ${
                            isSelected ? "text-white/80" : tg.muted
                          }`}
                        >
                          {author ? `${author}: ` : ""}
                          {lastMsg?.text || note.lastPreview || "Henüz mesaj yok"}
                        </p>
                      </div>
                    </button>
                    {allowDelete && (
                      <button
                        type="button"
                        onClick={() => handleDeleteNote(note)}
                        className="p-1.5 rounded-full hover:bg-white/10 text-[#9fb1c4] hover:text-rose-400 shrink-0"
                        title="Notu sil"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </aside>

        <main
          className={`${
            hasRightPaneActive ? "flex" : "hidden md:flex"
          } flex-1 min-h-0 flex-col ${tg.chatBg}`}
        >
          {secretUnlocked ? (
            <>
              <header
                className={`h-12 px-2.5 flex items-center justify-between gap-2 shrink-0 ${tg.header}`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <button
                    type="button"
                    onClick={() => setSecretUnlocked(false)}
                    className="p-1.5 rounded-full hover:bg-white/10 md:hidden"
                  >
                    <ArrowLeft className="w-4 h-4" />
                  </button>
                  <div className="w-8 h-8 rounded-full bg-[#2481cc] text-white flex items-center justify-center shrink-0">
                    <KeyRound className="w-4 h-4" />
                  </div>
                  <div className="font-bold text-sm truncate">Şifre Ayarları</div>
                </div>
                <div className="flex items-center gap-0.5">
                  <button
                    type="button"
                    onClick={handleClearSecretRoom}
                    className="p-1.5 rounded-full hover:bg-white/10"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setSecretUnlocked(false)}
                    className="p-1.5 rounded-full hover:bg-white/10"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </header>
              <div className="flex-1 min-h-0 overflow-y-auto px-2.5 sm:px-5 py-2.5 space-y-2">
                {secretExpiredCount > 0 && (
                  <div className="flex justify-center">
                    <div className="px-3 py-1 rounded-xl text-[11px] italic bg-[#182533] text-[#9fb1c4]">
                      {secretExpiredCount} mesaj zaman aşımı nedeniyle silindi
                    </div>
                  </div>
                )}
                {secretMessages.length === 0 ? (
                  <div className="h-full flex items-center justify-center">
                    <div className="px-3.5 py-1.5 rounded-2xl text-xs bg-[#182533] text-[#7f91a4]">
                      Mesaj yok
                    </div>
                  </div>
                ) : (
                  secretMessages.map((m) => {
                    const key = m.fbKey || m.id;
                    const mine = m.senderId === myId;
                    const expiresAt = m.ts ? Number(m.ts) + ONE_HOUR_MS : null;
                    const seenList = m.seenBy ? Object.values(m.seenBy) : [];
                    const isExpanded = selectedSecretMsgId === key;
                    return (
                      <div
                        key={key}
                        className={`flex flex-col ${
                          mine ? "items-end" : "items-start"
                        }`}
                      >
                        <div
                          className={`flex items-center gap-1.5 ${
                            mine ? "justify-end" : "justify-start"
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => handleDeleteSecretMsg(m)}
                            className={`p-1 rounded-full opacity-70 hover:opacity-100 ${
                              mine ? "order-1" : "order-2"
                            } hover:bg-white/10 text-[#9fb1c4]`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                          <div
                            onClick={() => handleClickSecretMsg(m)}
                            className={`cursor-pointer ${
                              mine ? "order-2" : "order-1"
                            } max-w-[78%] sm:max-w-[65%] px-3 py-1.5 rounded-2xl text-sm ${
                              mine
                                ? `${tg.msgOut} rounded-br-sm`
                                : `${tg.msgIn} rounded-bl-sm`
                            }`}
                          >
                            <div className="text-[10px] font-bold opacity-85 mb-0.5">
                              {m.senderName || myDisplayNick}
                            </div>
                            <div className="break-words whitespace-pre-wrap">
                              {m.text}
                            </div>
                            <div
                              className={`flex flex-wrap items-center justify-end gap-1.5 text-[10px] mt-0.5 ${
                                mine ? "text-white/80" : "text-[#b6cce0]"
                              }`}
                            >
                              <span>{formatClock(m.ts)}</span>
                              {expiresAt && (
                                <span>• Silinme: {formatClock(expiresAt)}</span>
                              )}
                              {mine && <CheckCheck className="w-3.5 h-3.5" />}
                            </div>
                          </div>
                        </div>
                        {isExpanded && (
                          <div className="mt-1 px-2.5 py-1 rounded-xl bg-[#182533] text-[10px] text-[#b6cce0] inline-flex items-center gap-1.5">
                            <Eye className="w-3 h-3 text-sky-300" />
                            <span>
                              Görenler:{" "}
                              {seenList.length > 0
                                ? seenList
                                    .map((s) => s?.name || "Kullanıcı")
                                    .join(", ")
                                : "Henüz kimse görmedi"}
                            </span>
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
                <div ref={secretBottomRef} />
              </div>
              <form
                onSubmit={handleSendSecretMsg}
                className={`p-2 sm:px-3.5 flex items-center gap-2 shrink-0 border-t ${tg.divider} ${tg.panel}`}
              >
                <input
                  type="text"
                  value={secretInput}
                  onChange={(e) => setSecretInput(e.target.value)}
                  placeholder="Mesaj yaz..."
                  className={`flex-1 px-3.5 py-2 rounded-full text-sm outline-none ${tg.input}`}
                />
                <button
                  type="submit"
                  disabled={!secretInput.trim()}
                  className="w-9 h-9 rounded-full bg-[#2481cc] disabled:opacity-40 text-white flex items-center justify-center shrink-0"
                >
                  <Send className="w-4 h-4 -ml-0.5" />
                </button>
              </form>
            </>
          ) : activeNote ? (
            <>
              <header
                className={`h-12 px-2.5 flex items-center justify-between gap-2 shrink-0 ${tg.header}`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <button
                    type="button"
                    onClick={handleCloseNote}
                    className="p-1.5 rounded-full hover:bg-white/10 md:hidden"
                  >
                    <ArrowLeft className="w-4 h-4" />
                  </button>
                  <div
                    className={`w-8 h-8 rounded-full ${getAvatarColor(
                      activeNote.title
                    )} flex items-center justify-center text-white font-bold text-xs shrink-0`}
                  >
                    {getInitials(activeNote.title)}
                  </div>
                  <div className="min-w-0">
                    <div className="font-bold text-sm truncate">
                      {activeNote.title}
                    </div>
                    <div className="text-[10px] text-white/75 truncate">
                      {autoClearOnClose ? "kapatınca sil" : "ortak not defteri"}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-0.5">
                  <button
                    type="button"
                    onClick={handleClearActiveNoteMsgs}
                    className="p-1.5 rounded-full hover:bg-white/10"
                    title={isFdAdmin ? "Tüm mesajları temizle" : "Kendi mesajlarınızı temizle"}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={handleCloseNote}
                    className="p-1.5 rounded-full hover:bg-white/10 hidden md:block"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </header>
              <div className="flex-1 min-h-0 overflow-y-auto px-2.5 sm:px-5 py-2.5 space-y-2">
                {activeNoteMessages.length === 0 ? (
                  <div className="h-full flex items-center justify-center">
                    <div className="px-3.5 py-1.5 rounded-2xl text-xs bg-[#182533] text-[#7f91a4]">
                      Mesaj yok
                    </div>
                  </div>
                ) : (
                  activeNoteMessages.map((m) => {
                    const mine = m.senderId === myId;
                    const allowDeleteMsg = canDeleteNoteMsg(m);
                    return (
                      <div
                        key={m.fbKey || m.id}
                        className={`flex items-center gap-1.5 ${
                          mine ? "justify-end" : "justify-start"
                        }`}
                      >
                        {allowDeleteMsg && (
                          <button
                            type="button"
                            onClick={() => handleDeleteNoteMsg(m)}
                            className={`p-1 rounded-full opacity-70 hover:opacity-100 ${
                              mine ? "order-1" : "order-2"
                            } hover:bg-white/10 text-[#9fb1c4]`}
                            title="Mesajı sil"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <div
                          className={`${
                            mine ? "order-2" : "order-1"
                          } max-w-[78%] sm:max-w-[65%] px-3 py-1.5 rounded-2xl text-sm ${
                            mine
                              ? `${tg.msgOut} rounded-br-sm`
                              : `${tg.msgIn} rounded-bl-sm`
                          }`}
                        >
                          <div className="text-[10px] font-bold opacity-85 mb-0.5">
                            {m.senderName || myDisplayNick}
                          </div>
                          <div className="break-words whitespace-pre-wrap">
                            {m.text}
                          </div>
                          <div
                            className={`flex items-center justify-end gap-1 text-[10px] mt-0.5 ${
                              mine ? "text-white/75" : "text-[#b6cce0]"
                            }`}
                          >
                            <span>{formatClock(m.ts)}</span>
                            {mine && <CheckCheck className="w-3.5 h-3.5" />}
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={noteBottomRef} />
              </div>
              <form
                onSubmit={handleSendNoteMsg}
                className={`p-2 sm:px-3.5 flex items-center gap-2 shrink-0 border-t ${tg.divider} ${tg.panel}`}
              >
                <input
                  type="text"
                  value={noteInput}
                  onChange={(e) => setNoteInput(e.target.value)}
                  placeholder="Mesaj yaz..."
                  className={`flex-1 px-3.5 py-2 rounded-full text-sm outline-none ${tg.input}`}
                />
                <button
                  type="submit"
                  disabled={!noteInput.trim()}
                  className="w-9 h-9 rounded-full bg-[#2481cc] disabled:opacity-40 text-white flex items-center justify-center shrink-0"
                >
                  <Send className="w-4 h-4 -ml-0.5" />
                </button>
              </form>
            </>
          ) : (
            <div className="h-full flex items-center justify-center">
              <div className="w-14 h-14 rounded-full bg-black/20 flex items-center justify-center">
                <MessageSquare className="w-7 h-7 text-white/70" />
              </div>
            </div>
          )}
        </main>
      </div>

      {drawerOpen && (
        <div className="fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-black/50"
            onClick={() => setDrawerOpen(false)}
          />
          <div
            className={`relative w-72 max-w-[82%] h-full ${tg.panel} shadow-2xl flex flex-col z-10`}
          >
            <div className={`p-4 ${tg.header} space-y-2.5`}>
              <div
                className={`w-12 h-12 rounded-full ${getAvatarColor(
                  myDisplayNick
                )} flex items-center justify-center text-white font-bold text-base`}
              >
                {getInitials(myDisplayNick)}
              </div>
              <div>
                <div className="font-bold text-sm">{myDisplayNick}</div>
                <div className="text-xs text-white/75">{notes.length} not</div>
              </div>
            </div>
            <div className="flex-1 py-1.5 space-y-0.5 text-sm">
              {isFdAdmin && (
                <button
                  type="button"
                  onClick={() => {
                    setDrawerOpen(false);
                    setAdminPanelOpen(true);
                  }}
                  className={`w-full px-4 py-2.5 flex items-center justify-between font-medium text-left text-amber-300 ${tg.hover}`}
                >
                  <span className="flex items-center gap-3">
                    <Shield className="w-4 h-4" />
                    <span>FD Yönetici Paneli</span>
                  </span>
                  {pendingUsers.length > 0 && (
                    <span className="px-1.5 py-0.5 rounded-full bg-amber-400 text-slate-950 text-[10px] font-black">
                      {pendingUsers.length}
                    </span>
                  )}
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setDrawerOpen(false);
                  setSecretModalMode(
                    isFdAdmin && !storedSecretAuth?.passwordHash
                      ? "set"
                      : "verify"
                  );
                  setSecretPassInput("");
                  setSecretPassConfirm("");
                  setSecretModalOpen(true);
                }}
                className={`w-full px-4 py-2.5 flex items-center gap-3 font-medium text-left ${tg.hover}`}
              >
                <KeyRound className={`w-4 h-4 ${tg.muted}`} />
                <span>Şifre Değiştir</span>
              </button>
              {isFdAdmin && (
                <button
                  type="button"
                  onClick={() => {
                    setDrawerOpen(false);
                    setSecretModalMode("set");
                    setSecretPassInput("");
                    setSecretPassConfirm("");
                    setSecretModalOpen(true);
                  }}
                  className={`w-full px-4 py-2.5 flex items-center gap-3 font-medium text-left text-amber-300 ${tg.hover}`}
                >
                  <Shield className="w-4 h-4" />
                  <span>Yeni Oda Şifresi Belirle</span>
                </button>
              )}
              <label
                className={`w-full px-4 py-2.5 flex items-center justify-between cursor-pointer ${tg.hover}`}
              >
                <span className="flex items-center gap-3 font-medium">
                  <Trash2 className={`w-4 h-4 ${tg.muted}`} />
                  Kapatınca sil
                </span>
                <input
                  type="checkbox"
                  checked={autoClearOnClose}
                  onChange={(e) => setAutoClearOnClose(e.target.checked)}
                  className="w-4 h-4 accent-[#2481cc]"
                />
              </label>
              <button
                type="button"
                onClick={() => {
                  handleCopyInvite();
                  setDrawerOpen(false);
                }}
                className={`w-full px-4 py-2.5 flex items-center gap-3 font-medium text-left ${tg.hover}`}
              >
                <Share2 className={`w-4 h-4 ${tg.muted}`} />
                <span>Bağlantıyı Kopyala</span>
              </button>
              <div className={`my-1.5 border-t ${tg.divider}`} />
              <button
                type="button"
                onClick={resetToCleanLogin}
                className={`w-full px-4 py-2.5 flex items-center gap-3 font-medium text-left text-rose-400 ${tg.hover}`}
              >
                <LogOut className="w-4 h-4" />
                <span>Çıkış</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {isFdAdmin && adminPanelOpen && (
        <div className="fixed inset-0 z-50 bg-black/65 flex items-center justify-center p-3">
          <div
            className={`w-full max-w-lg max-h-[88dvh] ${tg.panel} rounded-2xl border ${tg.divider} shadow-2xl flex flex-col overflow-hidden`}
          >
            <div
              className={`px-4 py-3 ${tg.header} flex items-center justify-between shrink-0`}
            >
              <div className="flex items-center gap-2 font-bold text-sm">
                <Shield className="w-4 h-4 text-amber-400" />
                <span>FD Yönetici Paneli</span>
              </div>
              <button
                type="button"
                onClick={() => setAdminPanelOpen(false)}
                className="p-1 rounded-full hover:bg-white/10"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-4 text-xs">
              <section className="space-y-2">
                <div className="font-bold text-amber-300 uppercase tracking-wide">
                  Onay Bekleyenler ({pendingUsers.length})
                </div>
                {pendingUsers.length === 0 ? (
                  <div className={`p-3 rounded-xl bg-[#0e1621] ${tg.muted}`}>
                    Bekleyen kullanıcı yok.
                  </div>
                ) : (
                  pendingUsers.map(([userKey, u]) => (
                    <div
                      key={userKey}
                      className="p-3 rounded-xl bg-[#0e1621] border border-white/10 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="font-bold text-sm truncate">
                          {u.nickname || userKey}
                        </div>
                        <div className={tg.muted}>
                          İlk giriş: {formatDateTime(u.requestedAt)}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleApproveUser(userKey)}
                          className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold inline-flex items-center gap-1"
                        >
                          <UserCheck className="w-3.5 h-3.5" />
                          <span>Onayla</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleBlockUser(userKey)}
                          className="px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-semibold inline-flex items-center gap-1"
                        >
                          <Ban className="w-3.5 h-3.5" />
                          <span>Engelle</span>
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </section>

              <section className="space-y-2">
                <div className="font-bold text-sky-300 uppercase tracking-wide">
                  Kullanıcılar ({managedUsers.length})
                </div>
                {managedUsers.length === 0 ? (
                  <div className={`p-3 rounded-xl bg-[#0e1621] ${tg.muted}`}>
                    Kayıtlı kullanıcı yok.
                  </div>
                ) : (
                  managedUsers.map(([userKey, u]) => {
                    const isBlocked = u.status === "blocked";
                    return (
                      <div
                        key={userKey}
                        className="p-3 rounded-xl bg-[#0e1621] border border-white/10 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="font-bold text-sm truncate">
                            {u.nickname || userKey}
                          </div>
                          <div className={tg.muted}>
                            Durum: {isBlocked ? "Engelli" : "Onaylı"} • Son:{" "}
                            {formatDateTime(u.lastLoginAt)}
                          </div>
                        </div>
                        {isBlocked ? (
                          <button
                            type="button"
                            onClick={() => handleUnblockUser(userKey)}
                            className="px-2.5 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-semibold shrink-0"
                          >
                            Engeli Kaldır
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleBlockUser(userKey)}
                            className="px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-semibold shrink-0"
                          >
                            Engelle
                          </button>
                        )}
                      </div>
                    );
                  })
                )}
              </section>

              <section className="space-y-2">
                <div className="font-bold text-emerald-300 uppercase tracking-wide flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5" />
                  <span>Giriş Saatleri</span>
                </div>
                {loginLogs.length === 0 ? (
                  <div className={`p-3 rounded-xl bg-[#0e1621] ${tg.muted}`}>
                    Henüz giriş kaydı yok.
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    {loginLogs.map((log) => (
                      <div
                        key={log.id}
                        className="px-3 py-2 rounded-lg bg-[#0e1621] flex items-center justify-between gap-2"
                      >
                        <span className="font-semibold truncate">
                          {log.nickname || log.userKey}
                        </span>
                        <span className={tg.muted}>
                          {log.outcome === "approved"
                            ? "Girdi"
                            : log.outcome === "blocked"
                            ? "Engelli"
                            : "Onay Bekliyor"}
                        </span>
                        <span className="shrink-0">
                          {formatDateTime(log.ts)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          </div>
        </div>
      )}

      {newNoteModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div
            className={`w-full max-w-sm ${tg.panel} rounded-2xl border ${tg.divider} shadow-2xl overflow-hidden`}
          >
            <div
              className={`px-4 py-3 ${tg.header} flex items-center justify-between`}
            >
              <div className="flex items-center gap-2 font-bold text-sm">
                <Plus className="w-4 h-4" />
                <span>Yeni Not Oluştur</span>
              </div>
              <button
                type="button"
                onClick={() => setNewNoteModalOpen(false)}
                className="p-1 rounded-full hover:bg-white/10"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleCreateNote} className="p-4 space-y-3">
              <input
                type="text"
                autoFocus
                maxLength={60}
                value={newNoteTitle}
                onChange={(e) => setNewNoteTitle(e.target.value)}
                placeholder="Not başlığı"
                className={`w-full px-3.5 py-2 rounded-lg text-sm outline-none ${tg.input}`}
              />
              <button
                type="submit"
                disabled={!newNoteTitle.trim()}
                className={`w-full py-2.5 rounded-lg text-sm font-semibold disabled:opacity-40 shadow ${tg.accent}`}
              >
                Oluştur
              </button>
            </form>
          </div>
        </div>
      )}

      {secretModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div
            className={`w-full max-w-sm ${tg.panel} rounded-2xl border ${tg.divider} shadow-2xl overflow-hidden`}
          >
            <div
              className={`px-4 py-3 ${tg.header} flex items-center justify-between`}
            >
              <div className="flex items-center gap-2 font-bold text-sm">
                <KeyRound className="w-4 h-4" />
                <span>
                  {isFdAdmin && secretModalMode === "set"
                    ? "Yeni Oda Şifresi Belirle"
                    : "Şifre Değiştir"}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setSecretModalOpen(false)}
                className="p-1 rounded-full hover:bg-white/10"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleVerifySecretPass} className="p-4 space-y-3">
              <p className={`text-xs ${tg.muted}`}>
                {isFdAdmin && secretModalMode === "set"
                  ? "Yalnızca FD için yeni oda şifresi belirle."
                  : "Devam etmek için şifreyi gir."}
              </p>
              <input
                type="password"
                autoFocus
                value={secretPassInput}
                onChange={(e) => setSecretPassInput(e.target.value)}
                placeholder="Şifre (min 4 karakter)"
                className={`w-full px-3.5 py-2 rounded-lg text-sm outline-none ${tg.input}`}
              />
              {isFdAdmin && secretModalMode === "set" && (
                <input
                  type="password"
                  value={secretPassConfirm}
                  onChange={(e) => setSecretPassConfirm(e.target.value)}
                  placeholder="Şifreyi tekrar gir"
                  className={`w-full px-3.5 py-2 rounded-lg text-sm outline-none ${tg.input}`}
                />
              )}
              <button
                type="submit"
                className={`w-full py-2.5 rounded-lg text-sm font-semibold shadow ${tg.accent}`}
              >
                Onayla
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
