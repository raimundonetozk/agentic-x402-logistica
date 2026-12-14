import { GetPublicKeyCommand, type KMSClient, SignCommand } from "@aws-sdk/client-kms";
import {
  bytesToHex,
  hashMessage,
  hashTypedData,
  hexToBytes,
  isAddressEqual,
  numberToHex,
  recoverAddress,
  serializeSignature,
  type Hex,
  type LocalAccount,
} from "viem";
import { publicKeyToAddress, toAccount } from "viem/accounts";

/**
 * Carteira do comprador custodiada no AWS KMS (chave ECC_SECG_P256K1, uso SIGN_VERIFY).
 * A chave privada NUNCA sai do KMS: só pedimos que ele assine o hash (digest) de 32 bytes.
 */
export interface DigestSigner {
  /** Chave pública em DER (SubjectPublicKeyInfo), como o KMS devolve. */
  getPublicKeyDer(): Promise<Uint8Array>;
  /** Assina um digest de 32 bytes e devolve a assinatura ECDSA em DER. */
  signDigest(digest: Uint8Array): Promise<Uint8Array>;
}

const SECP256K1_N = 0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141n;
const SECP256K1_HALF_N = SECP256K1_N / 2n;
/** OID 1.3.132.0.10 (secp256k1) em DER. */
const SECP256K1_OID = [0x2b, 0x81, 0x04, 0x00, 0x0a];

function containsBytes(haystack: Uint8Array, needle: number[]): boolean {
  outer: for (let i = 0; i <= haystack.length - needle.length; i++) {
    for (let j = 0; j < needle.length; j++) if (haystack[i + j] !== needle[j]) continue outer;
    return true;
  }
  return false;
}

/** Extrai o ponto público não comprimido (0x04 || X || Y) de um SubjectPublicKeyInfo secp256k1. */
export function spkiToUncompressedPublicKey(spki: Uint8Array): Uint8Array {
  if (!containsBytes(spki, SECP256K1_OID)) {
    throw new Error("A chave do KMS não é secp256k1. Crie a chave com KeySpec ECC_SECG_P256K1.");
  }
  const point = spki.slice(spki.length - 65);
  if (point.length !== 65 || point[0] !== 0x04) throw new Error("Chave pública do KMS em formato inesperado.");
  return point;
}

function readDerLength(buf: Uint8Array, offset: number): { length: number; next: number } {
  const first = buf[offset];
  if (first === undefined) throw new Error("DER truncado.");
  if (first < 0x80) return { length: first, next: offset + 1 };
  const bytes = first & 0x7f;
  let length = 0;
  for (let i = 0; i < bytes; i++) length = (length << 8) | (buf[offset + 1 + i] ?? 0);
  return { length, next: offset + 1 + bytes };
}

function readDerInteger(buf: Uint8Array, offset: number): { value: bigint; next: number } {
  if (buf[offset] !== 0x02) throw new Error("DER inválido: esperado INTEGER.");
  const { length, next } = readDerLength(buf, offset + 1);
  const bytes = buf.slice(next, next + length);
  return { value: BigInt(bytesToHex(bytes)), next: next + length };
}

/** Decodifica uma assinatura ECDSA em DER (SEQUENCE { r INTEGER, s INTEGER }). */
export function parseDerSignature(der: Uint8Array): { r: bigint; s: bigint } {
  if (der[0] !== 0x30) throw new Error("DER inválido: esperado SEQUENCE.");
  const { next } = readDerLength(der, 1);
  const r = readDerInteger(der, next);
  const s = readDerInteger(der, r.next);
  return { r: r.value, s: s.value };
}

export async function createKmsAccount(backend: DigestSigner): Promise<LocalAccount> {
  const publicKey = spkiToUncompressedPublicKey(await backend.getPublicKeyDer());
  const address = publicKeyToAddress(bytesToHex(publicKey));

  /** Assina um hash de 32 bytes e devolve r‖s‖v no formato Ethereum (s baixo + byte de recuperação). */
  async function signHash(hash: Hex): Promise<Hex> {
    const der = await backend.signDigest(hexToBytes(hash));
    const parsed = parseDerSignature(der);
    const r = parsed.r;
    // EIP-2: o KMS pode devolver "s alto"; Ethereum exige "s baixo".
    const s = parsed.s > SECP256K1_HALF_N ? SECP256K1_N - parsed.s : parsed.s;
    // O KMS não informa o byte de recuperação: testamos 0 e 1 e vemos qual recupera o nosso endereço.
    for (const yParity of [0, 1] as const) {
      const signature = { r: numberToHex(r, { size: 32 }), s: numberToHex(s, { size: 32 }), yParity };
      const recovered = await recoverAddress({ hash, signature }).catch(() => null);
      if (recovered && isAddressEqual(recovered, address)) return serializeSignature(signature);
    }
    throw new Error("Assinatura do KMS não corresponde ao endereço da carteira.");
  }

  return toAccount({
    address,
    async signMessage({ message }) {
      return signHash(hashMessage(message));
    },
    async signTransaction() {
      // Pagamentos x402 (EIP-3009) usam só assinatura tipada. Transações on-chain ficam desativadas de propósito.
      throw new Error("Assinatura de transações on-chain está desativada neste signer.");
    },
    async signTypedData(typedData) {
      return signHash(hashTypedData(typedData as Parameters<typeof hashTypedData>[0]));
    },
  });
}

/** Implementação real, apoiada no AWS KMS. */
export function awsKmsBackend(client: KMSClient, keyId: string): DigestSigner {
  return {
    async getPublicKeyDer() {
      const out = await client.send(new GetPublicKeyCommand({ KeyId: keyId }));
      if (!out.PublicKey) throw new Error("O KMS não devolveu a chave pública.");
      return out.PublicKey;
    },
    async signDigest(digest) {
      const out = await client.send(
        new SignCommand({ KeyId: keyId, Message: digest, MessageType: "DIGEST", SigningAlgorithm: "ECDSA_SHA_256" }),
      );
      if (!out.Signature) throw new Error("O KMS não devolveu a assinatura.");
      return out.Signature;
    },
  };
}
