import { Client } from "pg";
import { isValidEmail, normalizeEmail } from "../../lib/format.ts";

type NeonAuthUserRow = {
  id: string;
  name: string;
  email: string;
  role: string | null;
};

type UserProfileUpsertRow = {
  user_id: string;
  email: string;
  global_role: string;
  is_active: boolean;
};

function isPooledConnectionUrl(connectionString: string): boolean {
  try {
    return new URL(connectionString).hostname.includes("-pooler");
  } catch {
    return connectionString.includes("-pooler");
  }
}

async function main(): Promise<void> {
  const rawEmail = process.argv[2];
  if (!rawEmail) {
    console.error(
      "Usage: pnpm db:bootstrap-superadmin <email>\nExample: pnpm db:bootstrap-superadmin owner@example.com",
    );
    process.exitCode = 1;
    return;
  }

  const email = normalizeEmail(rawEmail);
  if (!isValidEmail(email)) {
    console.error("Invalid email address format.");
    process.exitCode = 1;
    return;
  }

  const unpooledUrl = process.env.DATABASE_URL_UNPOOLED?.trim();
  if (!unpooledUrl) {
    console.error(
      "DATABASE_URL_UNPOOLED is required. Ensure .env.local contains the direct (non-pooled) Postgres URL.",
    );
    process.exitCode = 1;
    return;
  }

  if (isPooledConnectionUrl(unpooledUrl)) {
    console.error(
      "DATABASE_URL_UNPOOLED must be a direct (non-pooled) Postgres URL without '-pooler'.",
    );
    process.exitCode = 1;
    return;
  }

  const client = new Client({ connectionString: unpooledUrl });
  await client.connect();

  try {
    const authResult = await client.query<NeonAuthUserRow>(
      `SELECT id, name, email, role FROM neon_auth."user" WHERE lower(email) = $1`,
      [email],
    );

    if (authResult.rows.length === 0) {
      console.error(
        `User "${email}" was not found in neon_auth."user". Sign up first via /auth/sign-up, then re-run this command.`,
      );
      process.exitCode = 1;
      return;
    }

    if (authResult.rows.length > 1) {
      console.error(
        `Multiple neon_auth."user" records matched "${email}". Resolve duplicates in Neon Auth before bootstrapping.`,
      );
      process.exitCode = 1;
      return;
    }

    const authUser = authResult.rows[0];
    const normalizedAuthEmail = normalizeEmail(authUser.email);
    const fullName = authUser.name?.trim() ?? "";

    const upsertResult = await client.query<UserProfileUpsertRow>(
      `
      INSERT INTO public.user_profiles (user_id, email, full_name, global_role, is_active, created_at, updated_at)
      VALUES ($1, $2, $3, 'SUPERADMIN', true, now(), now())
      ON CONFLICT (user_id) DO UPDATE
      SET
        email = EXCLUDED.email,
        full_name = CASE
          WHEN btrim(EXCLUDED.full_name) <> '' THEN EXCLUDED.full_name
          ELSE public.user_profiles.full_name
        END,
        global_role = 'SUPERADMIN',
        is_active = true,
        updated_at = now()
      RETURNING user_id, email, global_role, is_active
      `,
      [authUser.id, normalizedAuthEmail, fullName],
    );

    const profile = upsertResult.rows[0];
    console.log(
      `Bootstrapped SUPERADMIN profile: user_id=${profile.user_id} email=${profile.email} global_role=${profile.global_role} is_active=${String(profile.is_active)}`,
    );

    if (authUser.role === "admin") {
      console.log('neon_auth."user".role is already "admin".');
    } else {
      console.warn(
        `Warning: neon_auth."user".role is currently "${authUser.role ?? "user"}". Open Neon Console -> Auth -> Users -> Make admin (or update_auth_user_role) for "${profile.email}" so Neon Auth Admin API actions work.`,
      );
    }
  } finally {
    await client.end();
  }
}

main().catch((error: unknown) => {
  const code =
    typeof error === "object" && error !== null && "code" in error
      ? String((error as { code?: unknown }).code)
      : "UNKNOWN";
  const message =
    error instanceof Error ? error.message : "Unexpected error occurred.";
  console.error(`Bootstrap failed (${code}): ${message}`);
  process.exitCode = 1;
});
