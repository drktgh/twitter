import { describe, expect, test } from "bun:test";
import { createTwitterClient } from "../src/client.ts";
import {
  decodeProtoFields,
  decodeVarint,
  decryptAesGcm,
  deriveSharedAesKey,
  encodeProtoFields,
  encodeVarint,
  encryptAesGcm,
  exportPublicKeyRaw,
  generateEcdhKeyPair,
  importPublicKeyRaw,
} from "../src/crypto/e2ee.ts";
import type { XApiCatalog } from "../src/discovery/catalog/index.ts";

describe("E2EE crypto & protobuf codec", () => {
  test("ECDH P-256 + HKDF + AES-256-GCM round-trip and tamper rejection", async () => {
    const alice = await generateEcdhKeyPair();
    const bob = await generateEcdhKeyPair();

    const alicePubRaw = await exportPublicKeyRaw(alice.publicKey);
    const bobPubRaw = await exportPublicKeyRaw(bob.publicKey);
    const alicePub = await importPublicKeyRaw(alicePubRaw);
    const bobPub = await importPublicKeyRaw(bobPubRaw);

    const aliceKey = await deriveSharedAesKey(alice.privateKey, bobPub);
    const bobKey = await deriveSharedAesKey(bob.privateKey, alicePub);

    const msg = new TextEncoder().encode("Secret XChat payload");
    const aad = new TextEncoder().encode("conv-1");
    const { iv, ciphertext } = await encryptAesGcm(aliceKey, msg, aad);
    const decrypted = await decryptAesGcm(bobKey, iv, ciphertext, aad);
    expect(new TextDecoder().decode(decrypted)).toBe("Secret XChat payload");

    const tampered = new Uint8Array(ciphertext);
    tampered[0] = (tampered[0] ?? 0) ^ 0xff;
    await expect(decryptAesGcm(bobKey, iv, tampered, aad)).rejects.toThrow();
  });

  test("varint & protobuf wire codec round-trip", () => {
    for (const num of [0n, 1n, 127n, 128n, 16384n, 1797766227000n]) {
      const encoded = encodeVarint(num);
      const decoded = decodeVarint(encoded);
      expect(decoded.value).toBe(num);
      expect(decoded.nextOffset).toBe(encoded.byteLength);
    }

    const payload = new Uint8Array([1, 2, 3, 4, 5]);
    const encoded = encodeProtoFields([
      { fieldNumber: 1, wireType: 2, value: payload },
      { fieldNumber: 4, wireType: 0, value: 99999n },
    ]);
    const decoded = decodeProtoFields(encoded);
    expect(decoded.length).toBe(2);
    expect(decoded[0]?.fieldNumber).toBe(1);
    expect(decoded[1]).toEqual({ fieldNumber: 4, wireType: 0, value: 99999n });
  });

  test("client.xchat encryptEnvelope / decryptEnvelope round-trip", async () => {
    const alice = await generateEcdhKeyPair();
    const bob = await generateEcdhKeyPair();
    const shared = await deriveSharedAesKey(alice.privateKey, bob.publicKey);
    const catalog: XApiCatalog = {
      generatedAt: new Date().toISOString(),
      origin: "https://x.com",
      build: "m5",
      entry: null,
      graphql: { endpoint: "https://api.x.com/graphql", operations: [] },
      rest: [],
    };
    const client = createTwitterClient({
      catalog,
      transport: {
        isAuthenticated: true,
        async request(req) {
          return { ok: true, status: 200, url: req.url, headers: {}, text: "{}", json: {} };
        },
      },
    });

    const env = await client.xchat.encryptEnvelope(shared, "hello e2ee", {
      senderId: "u42",
      timestampMs: 1700000000123,
    });
    const out = await client.xchat.decryptEnvelope(shared, env);
    expect(out).toEqual({
      plaintext: "hello e2ee",
      senderId: "u42",
      timestampMs: 1700000000123,
    });
  });
});
