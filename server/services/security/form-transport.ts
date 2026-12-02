import { SignJWT, jwtVerify } from "jose";
import { config } from "@server/config";

const issuer = "nicejobs-internal-forms";
export async function signFormRequest(path: string) {
  return new SignJWT({})
    .setProtectedHeader({ alg: "HS256" })
    .setIssuer(issuer)
    .setAudience(path)
    .setIssuedAt()
    .setExpirationTime("30s")
    .sign(new TextEncoder().encode(config.AUTH_SECRET));
}

export async function validFormRequest(path: string, proof?: string) {
  if (!proof || proof.length > 1024) return false;
  try {
    await jwtVerify(proof, new TextEncoder().encode(config.AUTH_SECRET), {
      issuer,
      audience: path,
      algorithms: ["HS256"],
      requiredClaims: ["exp", "iat"],
      maxTokenAge: "30s",
    });
    return true;
  } catch {
    return false;
  }
}
