// Client-side End-to-End Encryption (E2EE) using Web Crypto API (ECDH P-256 + AES-GCM-256)

const PRIV_KEY_PREFIX = "chatly_e2ee_priv_";
const sharedKeyCache = new Map();

const toBase64 = (buffer) => {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
};

const fromBase64 = (b64) => {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
};

export const ensureE2EEKeys = async (user, axiosInstance) => {
  if (!user?._id || typeof window === "undefined" || !window.crypto?.subtle) {
    return user;
  }

  try {
    const storageKey = `${PRIV_KEY_PREFIX}${user._id}`;
    const existingPriv = localStorage.getItem(storageKey);

    if (existingPriv && user.publicKey) {
      return user;
    }

    const keyPair = await window.crypto.subtle.generateKey(
      { name: "ECDH", namedCurve: "P-256" },
      true,
      ["deriveKey"]
    );

    const [privJwk, pubJwk] = await Promise.all([
      window.crypto.subtle.exportKey("jwk", keyPair.privateKey),
      window.crypto.subtle.exportKey("jwk", keyPair.publicKey),
    ]);

    localStorage.setItem(storageKey, JSON.stringify(privJwk));
    const publicKeyStr = JSON.stringify(pubJwk);
    await axiosInstance.put("/auth/public-key", { publicKey: publicKeyStr });
    sharedKeyCache.clear();

    return { ...user, publicKey: publicKeyStr };
  } catch (err) {
    console.warn("E2EE key setup skipped:", err?.message || err);
    return user;
  }
};

const getSharedAesKey = async (myUserId, peerPublicKeyStr) => {
  if (!myUserId || !peerPublicKeyStr || !window.crypto?.subtle) return null;

  const cacheKey = `${myUserId}:${peerPublicKeyStr}`;
  if (sharedKeyCache.has(cacheKey)) {
    return sharedKeyCache.get(cacheKey);
  }

  const privStr = localStorage.getItem(`${PRIV_KEY_PREFIX}${myUserId}`);
  if (!privStr) return null;

  const [myPrivateKey, peerPublicKey] = await Promise.all([
    window.crypto.subtle.importKey(
      "jwk",
      JSON.parse(privStr),
      { name: "ECDH", namedCurve: "P-256" },
      false,
      ["deriveKey"]
    ),
    window.crypto.subtle.importKey(
      "jwk",
      JSON.parse(peerPublicKeyStr),
      { name: "ECDH", namedCurve: "P-256" },
      false,
      []
    ),
  ]);

  const aesKey = await window.crypto.subtle.deriveKey(
    { name: "ECDH", public: peerPublicKey },
    myPrivateKey,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );

  sharedKeyCache.set(cacheKey, aesKey);
  return aesKey;
};

export const encryptMessageText = async (plaintext, myUserId, peerPublicKeyStr) => {
  if (!plaintext) return null;
  const aesKey = await getSharedAesKey(myUserId, peerPublicKeyStr);
  if (!aesKey) return null;

  const iv = window.crypto.getRandomValues(new Uint8Array(12));
  const encoded = new TextEncoder().encode(plaintext);
  const cipherBuffer = await window.crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    aesKey,
    encoded
  );

  return {
    text: toBase64(cipherBuffer),
    iv: toBase64(iv.buffer),
    isEncrypted: true,
  };
};

export const decryptMessageText = async (ciphertextB64, ivB64, myUserId, peerPublicKeyStr) => {
  try {
    const aesKey = await getSharedAesKey(myUserId, peerPublicKeyStr);
    if (!aesKey) return "🔒 Encrypted message (key unavailable)";

    const decryptedBuffer = await window.crypto.subtle.decrypt(
      { name: "AES-GCM", iv: new Uint8Array(fromBase64(ivB64)) },
      aesKey,
      fromBase64(ciphertextB64)
    );

    return new TextDecoder().decode(decryptedBuffer);
  } catch {
    return "🔒 Encrypted message (key changed)";
  }
};
