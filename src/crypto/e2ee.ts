/**
 * Pure WebCrypto E2EE primitives (ECDH P-256 + HKDF-SHA256 + AES-256-GCM)
 * and minimal protobuf wire-format codec for XChat envelopes.
 */

export type ProtoFieldValue =
  | { readonly fieldNumber: number; readonly wireType: 0; readonly value: bigint }
  | { readonly fieldNumber: number; readonly wireType: 2; readonly value: Uint8Array };

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

/** Generate an extractable ECDH P-256 key pair. */
export async function generateEcdhKeyPair(): Promise<CryptoKeyPair> {
  return crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, [
    "deriveBits",
    "deriveKey",
  ]);
}

/** Export an ECDH public key in uncompressed SEC1 raw bytes. */
export async function exportPublicKeyRaw(publicKey: CryptoKey): Promise<Uint8Array> {
  const raw = await crypto.subtle.exportKey("raw", publicKey);
  return new Uint8Array(raw);
}

/** Import an uncompressed SEC1 raw ECDH P-256 public key. */
export async function importPublicKeyRaw(raw: Uint8Array): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    "raw",
    toArrayBuffer(raw),
    { name: "ECDH", namedCurve: "P-256" },
    true,
    [],
  );
}

/** Derive a shared AES-256-GCM key via ECDH + HKDF-SHA256. */
export async function deriveSharedAesKey(
  privateKey: CryptoKey,
  peerPublicKey: CryptoKey,
  options: { readonly salt?: Uint8Array; readonly info?: Uint8Array } = {},
): Promise<CryptoKey> {
  const secretBits = await crypto.subtle.deriveBits(
    { name: "ECDH", public: peerPublicKey },
    privateKey,
    256,
  );
  const secretView = new Uint8Array(secretBits);
  try {
    const hkdfKey = await crypto.subtle.importKey("raw", secretBits, "HKDF", false, ["deriveKey"]);
    const salt = options.salt ?? new Uint8Array(32);
    const info = options.info ?? new TextEncoder().encode("xchat-e2ee-v1");
    return await crypto.subtle.deriveKey(
      {
        name: "HKDF",
        hash: "SHA-256",
        salt: toArrayBuffer(salt),
        info: toArrayBuffer(info),
      },
      hkdfKey,
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"],
    );
  } finally {
    secretView.fill(0);
  }
}

/** Encrypt plaintext with AES-256-GCM using a fresh 12-byte random IV. */
export async function encryptAesGcm(
  key: CryptoKey,
  plaintext: Uint8Array,
  aad?: Uint8Array,
): Promise<{ readonly iv: Uint8Array; readonly ciphertext: Uint8Array }> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const params: AesGcmParams = {
    name: "AES-GCM",
    iv: toArrayBuffer(iv),
    tagLength: 128,
    ...(aad ? { additionalData: toArrayBuffer(aad) } : {}),
  };
  const ct = await crypto.subtle.encrypt(params, key, toArrayBuffer(plaintext));
  return { iv, ciphertext: new Uint8Array(ct) };
}

/** Decrypt AES-256-GCM ciphertext with IV and optional AAD. */
export async function decryptAesGcm(
  key: CryptoKey,
  iv: Uint8Array,
  ciphertext: Uint8Array,
  aad?: Uint8Array,
): Promise<Uint8Array> {
  if (iv.byteLength !== 12) {
    throw new RangeError(`AES-GCM IV must be 12 bytes, got ${iv.byteLength}`);
  }
  if (ciphertext.byteLength < 16) {
    throw new RangeError("AES-GCM ciphertext shorter than 16-byte authentication tag");
  }
  const params: AesGcmParams = {
    name: "AES-GCM",
    iv: toArrayBuffer(iv),
    tagLength: 128,
    ...(aad ? { additionalData: toArrayBuffer(aad) } : {}),
  };
  const pt = await crypto.subtle.decrypt(params, key, toArrayBuffer(ciphertext));
  return new Uint8Array(pt);
}

/** Encode an unsigned integer as a base-128 protobuf varint. */
export function encodeVarint(value: bigint | number): Uint8Array {
  let n: bigint;
  if (typeof value === "bigint") {
    n = value;
  } else {
    if (!Number.isFinite(value) || value < 0 || !Number.isSafeInteger(value)) {
      throw new RangeError("Protobuf varint must be a non-negative safe integer");
    }
    n = BigInt(value);
  }
  if (n < 0n) {
    throw new RangeError("Protobuf varint must be non-negative");
  }
  const bytes: number[] = [];
  do {
    let byte = Number(n & 0x7fn);
    n >>= 7n;
    if (n > 0n) byte |= 0x80;
    bytes.push(byte);
  } while (n > 0n);
  return new Uint8Array(bytes);
}

/** Decode a base-128 protobuf varint starting at `offset`. */
export function decodeVarint(
  bytes: Uint8Array,
  offset = 0,
): { readonly value: bigint; readonly nextOffset: number } {
  let result = 0n;
  let shift = 0n;
  let idx = offset;

  while (idx < bytes.length) {
    const byte = bytes[idx];
    if (byte === undefined) break;
    idx += 1;
    result |= BigInt(byte & 0x7f) << shift;
    if ((byte & 0x80) === 0) {
      return { value: result, nextOffset: idx };
    }
    shift += 7n;
    if (shift > 70n) {
      throw new RangeError("Protobuf varint overflow");
    }
  }
  throw new RangeError("Truncated protobuf varint");
}

function concatBytes(chunks: readonly Uint8Array[]): Uint8Array {
  let total = 0;
  for (const c of chunks) total += c.byteLength;
  const out = new Uint8Array(total);
  let pos = 0;
  for (const c of chunks) {
    out.set(c, pos);
    pos += c.byteLength;
  }
  return out;
}

const MAX_PROTO_FIELDS = 100_000;

/** Encode protobuf wire fields (varint wire type 0 and length-delimited wire type 2). */
export function encodeProtoFields(fields: readonly ProtoFieldValue[]): Uint8Array {
  const parts: Uint8Array[] = [];
  for (const field of fields) {
    if (!Number.isInteger(field.fieldNumber) || field.fieldNumber < 1) {
      throw new RangeError(`Invalid protobuf field number: ${field.fieldNumber}`);
    }
    const tag = (BigInt(field.fieldNumber) << 3n) | BigInt(field.wireType);
    parts.push(encodeVarint(tag));
    if (field.wireType === 0) {
      parts.push(encodeVarint(field.value));
    } else {
      parts.push(encodeVarint(field.value.byteLength));
      parts.push(field.value);
    }
  }
  return concatBytes(parts);
}

/** Decode protobuf wire fields (retaining wire types 0 and 2; skipping fixed-width 1 and 5). */
export function decodeProtoFields(bytes: Uint8Array): readonly ProtoFieldValue[] {
  const fields: ProtoFieldValue[] = [];
  let offset = 0;

  while (offset < bytes.byteLength) {
    if (fields.length >= MAX_PROTO_FIELDS) {
      throw new RangeError(`Protobuf field limit exceeded (${MAX_PROTO_FIELDS})`);
    }
    const tagDec = decodeVarint(bytes, offset);
    offset = tagDec.nextOffset;
    const fieldNumberBig = tagDec.value >> 3n;
    if (fieldNumberBig < 1n || fieldNumberBig > 0x1fffffffn) {
      throw new RangeError(`Invalid protobuf field number: ${fieldNumberBig}`);
    }
    const fieldNumber = Number(fieldNumberBig);
    const wireType = Number(tagDec.value & 0x7n);

    if (wireType === 0) {
      const valDec = decodeVarint(bytes, offset);
      offset = valDec.nextOffset;
      fields.push({ fieldNumber, wireType: 0, value: valDec.value });
    } else if (wireType === 2) {
      const lenDec = decodeVarint(bytes, offset);
      offset = lenDec.nextOffset;
      const remaining = BigInt(bytes.byteLength - offset);
      if (lenDec.value > remaining) {
        throw new RangeError("Truncated protobuf length-delimited field");
      }
      const len = Number(lenDec.value);
      fields.push({ fieldNumber, wireType: 2, value: bytes.slice(offset, offset + len) });
      offset += len;
    } else if (wireType === 1) {
      if (offset + 8 > bytes.byteLength) {
        throw new RangeError("Truncated protobuf fixed64 field");
      }
      offset += 8;
    } else if (wireType === 5) {
      if (offset + 4 > bytes.byteLength) {
        throw new RangeError("Truncated protobuf fixed32 field");
      }
      offset += 4;
    } else {
      throw new RangeError(`Unsupported protobuf wire type: ${wireType}`);
    }
  }

  return fields;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.byteLength; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function encodeAsn1Int(raw: Uint8Array): Uint8Array {
  let start = 0;
  while (start < raw.byteLength - 1 && raw[start] === 0) start += 1;
  const trimmed = raw.subarray(start);
  const needsZero = ((trimmed[0] ?? 0) & 0x80) !== 0;
  const len = trimmed.byteLength + (needsZero ? 1 : 0);
  const out = new Uint8Array(2 + len);
  out[0] = 0x02;
  out[1] = len;
  if (needsZero) {
    out[2] = 0x00;
    out.set(trimmed, 3);
  } else {
    out.set(trimmed, 2);
  }
  return out;
}

/**
 * Convert a 64-byte IEEE P1363 ECDSA P-256 signature (`r || s`, returned by WebCrypto)
 * to ASN.1 DER format expected by X's `CreateWebSessionBind` / `x-twitter-session-signature`.
 */
export function rawEcdsaToDer(rawSignature: Uint8Array): Uint8Array {
  if (rawSignature.byteLength !== 64) {
    throw new RangeError(`Expected 64-byte ECDSA P-256 signature, got ${rawSignature.byteLength}`);
  }
  const rRaw = rawSignature.subarray(0, 32);
  const sRaw = rawSignature.subarray(32, 64);
  if (rRaw.every((b) => b === 0) || sRaw.every((b) => b === 0)) {
    throw new RangeError("Invalid all-zero ECDSA signature component");
  }
  const r = encodeAsn1Int(rRaw);
  const s = encodeAsn1Int(sRaw);
  const bodyLen = r.byteLength + s.byteLength;
  const der = new Uint8Array(2 + bodyLen);
  der[0] = 0x30;
  der[1] = bodyLen;
  der.set(r, 2);
  der.set(s, 2 + r.byteLength);
  return der;
}

/** Generate an ECDSA P-256 keypair for X Web Session Binding (`CreateWebSessionBind`). */
export async function generateEcdsaSessionKeyPair(): Promise<CryptoKeyPair> {
  return crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, [
    "sign",
    "verify",
  ]);
}

/** Export an ECDSA P-256 public key as base64-encoded SPKI bytes. */
export async function exportPublicKeySpkiBase64(publicKey: CryptoKey): Promise<string> {
  const spki = await crypto.subtle.exportKey("spki", publicKey);
  return bytesToBase64(new Uint8Array(spki));
}

/** Sign a UTF-8 message with ECDSA P-256 SHA-256 and return a base64 DER signature. */
export async function signSessionBindMessage(
  privateKey: CryptoKey,
  message: string,
): Promise<string> {
  const data = new TextEncoder().encode(message);
  const raw = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, privateKey, data);
  return bytesToBase64(rawEcdsaToDer(new Uint8Array(raw)));
}

/**
 * Build the `x-twitter-session-{tokenhash,signature,timestamp}` attestation headers
 * used by `CreateWebSessionBind` (`ECDSA P-256 SHA-256` DER).
 */
export async function buildWebSessionBindHeaders(
  privateKey: CryptoKey,
  tokenHash: string,
  timestampMs: number = Date.now(),
): Promise<{
  readonly "x-twitter-session-tokenhash": string;
  readonly "x-twitter-session-signature": string;
  readonly "x-twitter-session-timestamp": string;
}> {
  const ts = String(Math.trunc(timestampMs));
  const signature = await signSessionBindMessage(privateKey, `${tokenHash}:${ts}`);
  return {
    "x-twitter-session-tokenhash": tokenHash,
    "x-twitter-session-signature": signature,
    "x-twitter-session-timestamp": ts,
  };
}
