// Only the dashboard's algorithms and key encodings. Never patch window.crypto.
import { gcm } from "@noble/ciphers/aes.js";
import { p256 } from "@noble/curves/nist.js";
import { equalBytes } from "@noble/curves/utils.js";
import { hkdf } from "@noble/hashes/hkdf.js";
import { hmac } from "@noble/hashes/hmac.js";
import { pbkdf2Async } from "@noble/hashes/pbkdf2.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, concatBytes, hexToBytes, randomBytes } from "@noble/hashes/utils.js";

function check(ok) {
  if (!ok) throw new Error("Unsupported LAN dashboard crypto operation or invalid key");
}

// Opaque handles prevent accidental serialization of key material.
const keys = new WeakMap();
function handle(type, bytes, extractable = false) {
  const key = Object.freeze({});
  keys.set(key, { type, bytes, extractable });
  return key;
}
function read(key, type) {
  const entry = keys.get(key);
  check(entry?.type === type);
  return entry.bytes;
}

// Standard uncompressed P-256 SPKI and PKCS#8 (including the public point) + RFC 5958/5915 DER parser.
const spki = hexToBytes("3059301306072a8648ce3d020106082a8648ce3d030107034200");
const pkcs8 = hexToBytes("308187020100301306072a8648ce3d020106082a8648ce3d030107046d306b0201010420");
const pubTag = hexToBytes("a144034200");
const EC_P256_ALG_ID = hexToBytes("301306072a8648ce3d020106082a8648ce3d030107");
const OID_PRIME256V1 = hexToBytes("06082a8648ce3d030107");

function readDerTlv(bytes, offset, end) {
  check(offset + 2 <= end);
  const tag = bytes[offset];
  let lenByte = bytes[offset + 1];
  let len = 0;
  let hdrLen = 2;
  if ((lenByte & 0x80) === 0) {
    len = lenByte;
  } else {
    const count = lenByte & 0x7f;
    check(count >= 1 && count <= 3 && offset + 2 + count <= end);
    for (let i = 0; i < count; i++) {
      len = (len << 8) | bytes[offset + 2 + i];
    }
    hdrLen = 2 + count;
  }
  const valueStart = offset + hdrLen;
  const valueEnd = valueStart + len;
  check(valueEnd <= end);
  return { tag, valueStart, valueEnd, next: valueEnd };
}

// Parses any valid RFC 5958 / RFC 5915 P-256 PKCS#8 DER layout (Chromium, Node, Firefox, Safari).
function parseP256Pkcs8PrivateKey(raw) {
  const bytes = raw instanceof Uint8Array ? raw : new Uint8Array(raw);
  const outer = readDerTlv(bytes, 0, bytes.length);
  check(outer.tag === 0x30 && outer.next === bytes.length);

  // version INTEGER(0)
  const ver = readDerTlv(bytes, outer.valueStart, outer.valueEnd);
  check(ver.tag === 0x02 && ver.valueEnd - ver.valueStart === 1 && bytes[ver.valueStart] === 0);

  // privateKeyAlgorithm AlgorithmIdentifier (id-ecPublicKey + prime256v1)
  const alg = readDerTlv(bytes, ver.next, outer.valueEnd);
  check(alg.tag === 0x30 && equalBytes(bytes.subarray(ver.next, alg.next), EC_P256_ALG_ID));

  // privateKey OCTET STRING wrapping ECPrivateKey SEQUENCE
  const pkOctet = readDerTlv(bytes, alg.next, outer.valueEnd);
  check(pkOctet.tag === 0x04);
  const ecSeq = readDerTlv(bytes, pkOctet.valueStart, pkOctet.valueEnd);
  check(ecSeq.tag === 0x30 && ecSeq.next === pkOctet.valueEnd);

  // ECPrivateKey version INTEGER(1)
  const ecVer = readDerTlv(bytes, ecSeq.valueStart, ecSeq.valueEnd);
  check(ecVer.tag === 0x02 && ecVer.valueEnd - ecVer.valueStart === 1 && bytes[ecVer.valueStart] === 1);

  // ECPrivateKey privateKey OCTET STRING (32-byte scalar, or left-padded/unsigned)
  const privOctet = readDerTlv(bytes, ecVer.next, ecSeq.valueEnd);
  check(privOctet.tag === 0x04);
  let privSlice = bytes.subarray(privOctet.valueStart, privOctet.valueEnd);
  if (privSlice.length === 33 && privSlice[0] === 0) privSlice = privSlice.subarray(1);
  check(privSlice.length >= 1 && privSlice.length <= 32);
  const secret = new Uint8Array(32);
  secret.set(privSlice, 32 - privSlice.length);
  check(p256.utils.isValidSecretKey(secret));

  const derivedPub = p256.getPublicKey(secret, false);
  let pos = privOctet.next;
  while (pos < ecSeq.valueEnd) {
    const opt = readDerTlv(bytes, pos, ecSeq.valueEnd);
    if (opt.tag === 0xa0) {
      check(equalBytes(bytes.subarray(opt.valueStart, opt.valueEnd), OID_PRIME256V1));
    } else if (opt.tag === 0xa1) {
      const bitStr = readDerTlv(bytes, opt.valueStart, opt.valueEnd);
      check(bitStr.tag === 0x03 && bitStr.next === opt.valueEnd && bytes[bitStr.valueStart] === 0);
      const embeddedPub = bytes.subarray(bitStr.valueStart + 1, bitStr.valueEnd);
      check(equalBytes(embeddedPub, derivedPub));
    } else {
      check(false);
    }
    pos = opt.next;
  }
  return secret;
}
const encode = bytes => btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
function coordinate(s) {
  check(typeof s === "string" && /^[A-Za-z0-9_-]{43}$/.test(s));
  return Uint8Array.from(atob(s.replaceAll("-", "+").replaceAll("_", "/")), c => c.charCodeAt(0));
}
function curve(alg) {
  check(alg.name === "ECDH" && alg.namedCurve === "P-256");
}
function cipher(alg, key) {
  check(alg.name === "AES-GCM" && alg.tagLength === 128 && alg.iv.length === 12);
  return gcm(read(key, "AES-GCM"), alg.iv, alg.additionalData);
}

async function deriveBits(alg, base, length) {
  check(length === 256);
  if (alg.name === "ECDH") {
    return p256.getSharedSecret(read(base, "private"), read(alg.public, "public"), false).slice(1, 33);
  }
  check(alg.hash === "SHA-256");
  if (alg.name === "PBKDF2") {
    return pbkdf2Async(sha256, read(base, "PBKDF2"), alg.salt, { c: alg.iterations, dkLen: 32 });
  }
  check(alg.name === "HKDF");
  return hkdf(sha256, read(base, "HKDF"), alg.salt, alg.info, 32);
}

const subtle = {
  deriveBits,
  async digest(name, data) {
    check(name === "SHA-256");
    return sha256(data);
  },
  async deriveKey(alg, base, target, extractable) {
    check(!extractable && alg.name === "HKDF" && target.length === 256);
    check(target.name === "AES-GCM" || (target.name === "HMAC" && target.hash === "SHA-256"));
    return handle(target.name, await deriveBits(alg, base, 256));
  },
  async sign(name, key, data) {
    check(name === "HMAC");
    return hmac(sha256, read(key, name), data);
  },
  async encrypt(alg, key, data) {
    return cipher(alg, key).encrypt(data);
  },
  async decrypt(alg, key, data) {
    return cipher(alg, key).decrypt(data);
  },
  async generateKey(alg, extractable) {
    curve(alg);
    const secret = p256.utils.randomSecretKey();
    return {
      privateKey: handle("private", secret, extractable),
      publicKey: handle("public", p256.getPublicKey(secret, false), true),
    };
  },
  async exportKey(format, key) {
    check(keys.get(key)?.extractable);
    if (format === "pkcs8") {
      const secret = read(key, "private");
      return concatBytes(pkcs8, secret, pubTag, p256.getPublicKey(secret, false));
    }
    const pub = read(key, "public");
    if (format === "spki") return concatBytes(spki, pub);
    check(format === "jwk");
    return { kty: "EC", crv: "P-256", ext: true, key_ops: [], x: encode(pub.slice(1, 33)), y: encode(pub.slice(33)) };
  },
  async importKey(format, data, alg, extractable) {
    check(!extractable);
    if (format === "raw") {
      const name = alg.name ?? alg;
      check(name === "PBKDF2" || name === "HKDF" || (name === "AES-GCM" && data.length === 32));
      return handle(name, new Uint8Array(data));
    }
    curve(alg);
    if (format === "pkcs8") {
      const secret = parseP256Pkcs8PrivateKey(data);
      return handle("private", secret);
    }
    let pub;
    if (format === "jwk") {
      check(data.kty === "EC" && data.crv === "P-256" && !("d" in data));
      pub = concatBytes(Uint8Array.of(4), coordinate(data.x), coordinate(data.y));
    } else {
      check(format === "spki" && equalBytes(data.slice(0, spki.length), spki));
      pub = data.slice(spki.length);
    }
    check(pub.length === 65 && pub[0] === 4 && p256.utils.isValidPublicKey(pub));
    return handle("public", pub);
  },
};

function randomUUID() {
  const b = randomBytes(16);
  b[6] = (b[6] & 15) | 64;
  b[8] = (b[8] & 63) | 128;
  return bytesToHex(b).replace(/^(.{8})(.{4})(.{4})(.{4})(.+)$/, "$1-$2-$3-$4-$5");
}

const warning = document.createElement("p");
warning.className = "alert-strip";
warning.setAttribute("role", "alert");
warning.textContent = "局域网 HTTP 明文传输。令牌和绑定码可能泄露，攻击者可篡改页面并窃取密钥。 / Insecure LAN HTTP. Tokens can be intercepted and altered pages can steal keys.";
document.querySelector("main")?.prepend(warning);

const native = globalThis.crypto;
check(typeof native?.getRandomValues === "function");
const useFallback = location.protocol === "http:" && !globalThis.isSecureContext && !native.subtle;
export default useFallback ? { subtle, randomUUID, getRandomValues: native.getRandomValues.bind(native) } : native;
