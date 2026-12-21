import { eq } from "drizzle-orm";
import { db } from "@/db";
import { appSettings } from "@/db/schema";
import { SIGNUP_CODE_SETTING_KEY } from "./signup-guards";

export type SignupRegistrationCodeConfig = {
  code: string;
  source: "database" | "env" | "none";
};

/**
 * Resolves the active registration code required for self-service sign-up.
 * An explicit empty row in `app_settings` intentionally overrides the env fallback
 * so Superadmin can toggle the requirement off directly from the UI.
 */
export async function getActiveSignupRegistrationCode(): Promise<SignupRegistrationCodeConfig> {
  const [row] = await db
    .select({ value: appSettings.value })
    .from(appSettings)
    .where(eq(appSettings.key, SIGNUP_CODE_SETTING_KEY))
    .limit(1);

  if (row) {
    const dbCode = row.value.trim();
    return {
      code: dbCode,
      source: dbCode.length > 0 ? "database" : "none",
    };
  }

  const envCode = process.env.SIGNUP_REGISTRATION_CODE?.trim() ?? "";
  return {
    code: envCode,
    source: envCode.length > 0 ? "env" : "none",
  };
}
