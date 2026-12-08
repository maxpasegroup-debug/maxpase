import { createHmac } from "node:crypto";
import { EncryptJWT, jwtDecrypt } from "jose";
import { z } from "zod";

const audience = "nicejobs-registration-link";
const proofSchema = z.object({ challengeId: z.uuid(), code: z.string().regex(/^[0-9]{6}$/) });

function encryptionKey(secret: string) {
  if (secret.length < 32) throw new Error("Email authentication is not configured");
  return createHmac("sha256", secret).update(audience).digest();
}

export async function createRegistrationLinkToken(challengeId: string, code: string, secret: string) {
  const proof = proofSchema.parse({ challengeId, code });
  return new EncryptJWT(proof).setProtectedHeader({ alg: "dir", enc: "A256GCM" })
    .setAudience(audience).setIssuedAt().setExpirationTime("10m").encrypt(encryptionKey(secret));
}

export async function readRegistrationLinkToken(token: string, secret: string) {
  const { payload } = await jwtDecrypt(z.string().max(2048).parse(token), encryptionKey(secret), {
    audience, keyManagementAlgorithms: ["dir"], contentEncryptionAlgorithms: ["A256GCM"], requiredClaims: ["exp"],
  });
  return proofSchema.parse(payload);
}
