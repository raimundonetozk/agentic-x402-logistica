import { describe, expect, it } from "vitest";
import { hexToBytes, hexToBigInt, verifyMessage, verifyTypedData, type Hex } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { createKmsAccount, parseDerSignature, spkiToUncompressedPublicKey, type DigestSigner } from "../src/kms-account.js";

const N = 0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141n;

function derInt(x: bigint): number[] {
  let hex = x.toString(16);
  if (hex.length % 2) hex = `0${hex}`;
  const bytes = [...hexToBytes(`0x${hex}` as Hex)];
  if (bytes[0]! >= 0x80) bytes.unshift(0);
  return [0x02, bytes.length, ...bytes];
}
function derSignature(r: bigint, s: bigint): Uint8Array {
  const body = [...derInt(r), ...derInt(s)];
  return Uint8Array.from([0x30, body.length, ...body]);
}

/** KMS simulado: usa uma chave local só para produzir assinaturas DER como o KMS real faria. */
function fakeKms(opts: { forceHighS?: boolean } = {}): { backend: DigestSigner; address: string } {
  const account = privateKeyToAccount(generatePrivateKey());
  const spkiPrefix = hexToBytes("0x3056301006072a8648ce3d020106052b8104000a034200");
  const point = hexToBytes(account.publicKey);
  return {
    address: account.address,
    backend: {
      async getPublicKeyDer() {
        return Uint8Array.from([...spkiPrefix, ...point]);
      },
      async signDigest(digest) {
        const sig = await account.sign({ hash: `0x${Buffer.from(digest).toString("hex")}` });
        const r = hexToBigInt(`0x${sig.slice(2, 66)}`);
        let s = hexToBigInt(`0x${sig.slice(66, 130)}`);
        // O KMS real pode devolver "s alto" (aleatório); simulamos isso quando pedido.
        if (opts.forceHighS && s <= N / 2n) s = N - s;
        return derSignature(r, s);
      },
    },
  };
}

describe("signer AWS KMS (simulado)", () => {
  it("deriva o endereço Ethereum da chave pública do KMS", async () => {
    const { backend, address } = fakeKms();
    const account = await createKmsAccount(backend);
    expect(account.address).toBe(address);
  });

  it("assina mensagens verificáveis", async () => {
    const { backend } = fakeKms();
    const account = await createKmsAccount(backend);
    const signature = await account.signMessage({ message: "olá x402" });
    expect(await verifyMessage({ address: account.address, message: "olá x402", signature })).toBe(true);
  });

  it("assina dados tipados (EIP-712) como exige o x402/EIP-3009", async () => {
    const { backend } = fakeKms();
    const account = await createKmsAccount(backend);
    const typedData = {
      domain: { name: "USDC", version: "2", chainId: 84532, verifyingContract: "0x036CbD53842c5426634e7929541eC2318f3dCF7e" },
      types: {
        TransferWithAuthorization: [
          { name: "from", type: "address" },
          { name: "to", type: "address" },
          { name: "value", type: "uint256" },
        ],
      },
      primaryType: "TransferWithAuthorization",
      message: { from: account.address, to: "0x1111111111111111111111111111111111111111", value: 30000n },
    } as const;
    const signature = await account.signTypedData(typedData);
    expect(await verifyTypedData({ address: account.address, ...typedData, signature })).toBe(true);
  });

  it("normaliza 's alto' devolvido pelo KMS e ainda recupera o endereço", async () => {
    const { backend } = fakeKms({ forceHighS: true });
    const account = await createKmsAccount(backend);
    const signature = await account.signMessage({ message: "s alto" });
    expect(await verifyMessage({ address: account.address, message: "s alto", signature })).toBe(true);
    expect(hexToBigInt(`0x${signature.slice(66, 130)}`) <= N / 2n).toBe(true);
  });

  it("recusa assinar transações on-chain", async () => {
    const { backend } = fakeKms();
    const account = await createKmsAccount(backend);
    await expect(account.signTransaction({ to: "0x1111111111111111111111111111111111111111", chainId: 84532 })).rejects.toThrow(/desativada/);
  });

  it("recusa chaves que não são secp256k1", () => {
    const wrongCurve = Uint8Array.from([0x30, 0x59, ...new Array(80).fill(1)]);
    expect(() => spkiToUncompressedPublicKey(wrongCurve)).toThrow(/secp256k1/);
  });

  it("decodifica DER com preenchimento de zeros", () => {
    const sig = parseDerSignature(derSignature(0x80n, 0x7fn));
    expect(sig).toEqual({ r: 0x80n, s: 0x7fn });
  });
});
