import { eq } from "drizzle-orm";
import { db } from "@/db";
import { appSettings } from "@/db/schema";
import {
  APP_THEME_SETTING_KEY,
  DEFAULT_APP_THEME,
  normalizeAppTheme,
  type AppThemeKey,
} from "./theme";

/**
 * Reads the global active theme from `app_settings`.
 * Safely falls back to `DEFAULT_APP_THEME` when DATABASE_URL is absent (e.g. during build)
 * or if the query fails.
 */
export async function getActiveAppTheme(): Promise<AppThemeKey> {
  if (!process.env.DATABASE_URL) {
    return DEFAULT_APP_THEME;
  }

  try {
    const [row] = await db
      .select({ value: appSettings.value })
      .from(appSettings)
      .where(eq(appSettings.key, APP_THEME_SETTING_KEY))
      .limit(1);

    return normalizeAppTheme(row?.value);
  } catch {
    return DEFAULT_APP_THEME;
  }
}
