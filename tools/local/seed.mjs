// seed.mjs: エミュレータに試し用のデータと確認用のオペレーターを入れます（入っているデータは消えます）。
// エミュレータが動いている間に実行します: npm run local:seed
// エミュレータ以外には書き込みません（接続先は 127.0.0.1 だけ）。
import { LOCAL, OPERATORS, buildSeedDatabase } from "./seed-data.mjs";

async function request(url, options) {
  const response = await fetch(url, options);
  if (!response.ok) {
    throw new Error(`${options.method} ${url} → HTTP ${response.status} ${await response.text()}`);
  }
  return response;
}

export async function seedDatabase(data = buildSeedDatabase()) {
  // "Bearer owner" はエミュレータだけの管理者の権限（ルールを通らない）
  await request(`${LOCAL.databaseUrl}/.json?ns=${LOCAL.databaseNamespace}`, {
    method: "PUT",
    headers: { Authorization: "Bearer owner", "Content-Type": "application/json" },
    body: JSON.stringify(data)
  });
}

export async function seedOperators() {
  const base = `${LOCAL.authUrl}/emulator/v1/projects/${LOCAL.projectId}/accounts`;
  await request(base, { method: "DELETE", headers: { Authorization: "Bearer owner" } });
  // Google でログインしたアカウントとして作る（Auth エミュレータのログイン画面に一覧で出る）
  const users = OPERATORS.map((operator, index) => ({
    localId: `local-operator-${index + 1}`,
    email: operator.email,
    emailVerified: true,
    displayName: operator.displayName,
    providerUserInfo: [
      {
        providerId: "google.com",
        rawId: `local-google-${index + 1}`,
        email: operator.email,
        displayName: operator.displayName
      }
    ]
  }));
  await request(
    `${LOCAL.authUrl}/identitytoolkit.googleapis.com/v1/projects/${LOCAL.projectId}/accounts:batchCreate`,
    {
      method: "POST",
      headers: { Authorization: "Bearer owner", "Content-Type": "application/json" },
      body: JSON.stringify({ users })
    }
  );
}

if (import.meta.url === `file://${process.argv[1]}`) {
  await seedDatabase();
  await seedOperators();
  console.log("試し用のデータと確認用のオペレーターを入れました。");
}
