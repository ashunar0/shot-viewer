import { errors, jwtVerify, type JWTVerifyGetKey } from "jose";

type Expected = { issuer: string; audience: string };

/** 署名、発行元、宛先、期限を確認し、JWT の中身を返す。1 つでも正しくなければ null */
export const verifyJwt = async (token: string, keys: JWTVerifyGetKey, expected: Expected) => {
  // 空の値を渡して、確認が省かれることがないようにする
  if (!expected.issuer || !expected.audience) return null;
  try {
    const { payload } = await jwtVerify(token, keys, {
      ...expected,
      algorithms: ["RS256"],
      requiredClaims: ["exp"],
    });
    return payload;
  } catch (error) {
    if (!(error instanceof errors.JOSEError)) throw error;
    // 設定の間違いを調べられるように、理由だけを記録する
    console.warn(
      JSON.stringify({ kind: "jwt-rejected", issuer: expected.issuer, reason: error.message }),
    );
    return null;
  }
};
