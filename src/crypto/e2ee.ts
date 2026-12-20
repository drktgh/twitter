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
  const hkdfKey = await crypto.subtle.importKey("raw", secretBits, "HKDF", false, ["deriveKey"]);
  const salt = options.salt ?? new Uint8Array(32);
  const info = options.info ?? new TextEncoder().encode("xchat-e2ee-v1");
  return crypto.subtle.deriveKey(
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
  const params: AesGcmParams = {
    name: "AES-GCM",
    iv: toArrayBuffer(iv),
    ...(aad ? { additionalData: toArrayBuffer(aad) } : {}),
  };
  const pt = await crypto.subtle.decrypt(params, key, toArrayBuffer(ciphertext));
  return new Uint8Array(pt);
}

/** Encode an unsigned integer as a base-128 protobuf varint. */
export function encodeVarint(value: bigint | number): Uint8Array {
  let n = typeof value === "bigint" ? value : BigInt(Math.max(0, Math.trunc(value)));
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

/** Encode protobuf wire fields (varint wire type 0 and length-delimited wire type 2). */
export function encodeProtoFields(fields: readonly ProtoFieldValue[]): Uint8Array {
  const parts: Uint8Array[] = [];
  for (const field of fields) {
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
    const tagDec = decodeVarint(bytes, offset);
    offset = tagDec.nextOffset;
    const fieldNumber = Number(tagDec.value >> 3n);
    const wireType = Number(tagDec.value & 0x7n);

    if (wireType === 0) {
      const valDec = decodeVarint(bytes, offset);
      offset = valDec.nextOffset;
      fields.push({ fieldNumber, wireType: 0, value: valDec.value });
    } else if (wireType === 2) {
      const lenDec = decodeVarint(bytes, offset);
      const len = Number(lenDec.value);
      offset = lenDec.nextOffset;
      if (offset + len > bytes.byteLength) {
        throw new RangeError("Truncated protobuf length-delimited field");
      }
      fields.push({ fieldNumber, wireType: 2, value: bytes.slice(offset, offset + len) });
      offset += len;
    } else if (wireType === 1) {
      offset += 8;
    } else if (wireType === 5) {
      offset += 4;
    } else {
      throw new RangeError(`Unsupported protobuf wire type: ${wireType}`);
    }
  }

  return fields;
}
