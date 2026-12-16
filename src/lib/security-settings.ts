import { prisma } from "@/lib/prisma";

export interface SecuritySettings {
  sessionIdleTimeoutMinutes: number;
  sessionWarningMinutes: number;
  sessionMaxHours: number;
}

export const DEFAULT_SECURITY_SETTINGS: SecuritySettings = {
  sessionIdleTimeoutMinutes: Number(process.env.SESSION_IDLE_TIMEOUT_MINUTES) || 30,
  sessionWarningMinutes: Number(process.env.SESSION_WARNING_MINUTES) || 2,
  sessionMaxHours: Number(process.env.SESSION_MAX_HOURS) || 8,
};

/**
 * Clamp numeric security config values to safe operational bounds.
 */
export function normalizeSecuritySettings(input: Partial<SecuritySettings>): SecuritySettings {
  const rawIdle = Number(input.sessionIdleTimeoutMinutes ?? DEFAULT_SECURITY_SETTINGS.sessionIdleTimeoutMinutes);
  const sessionIdleTimeoutMinutes = Number.isFinite(rawIdle)
    ? Math.min(480, Math.max(5, Math.round(rawIdle)))
    : 30;

  const rawWarn = Number(input.sessionWarningMinutes ?? DEFAULT_SECURITY_SETTINGS.sessionWarningMinutes);
  const maxAllowedWarn = Math.max(1, sessionIdleTimeoutMinutes - 1);
  const sessionWarningMinutes = Number.isFinite(rawWarn)
    ? Math.min(maxAllowedWarn, Math.max(1, Math.round(rawWarn)))
    : Math.min(2, maxAllowedWarn);

  const rawMaxHours = Number(input.sessionMaxHours ?? DEFAULT_SECURITY_SETTINGS.sessionMaxHours);
  const sessionMaxHours = Number.isFinite(rawMaxHours)
    ? Math.min(24, Math.max(1, Math.round(rawMaxHours)))
    : 8;

  return {
    sessionIdleTimeoutMinutes,
    sessionWarningMinutes,
    sessionMaxHours,
  };
}

/**
 * Fetch configured session timeout settings from AppSetting with safe defaults.
 */
export async function getSecuritySettings(): Promise<SecuritySettings> {
  try {
    const setting = await prisma.appSetting.findUnique({
      where: { id: "default" },
      select: {
        sessionIdleTimeoutMinutes: true,
        sessionWarningMinutes: true,
        sessionMaxHours: true,
      },
    });

    if (!setting) {
      return normalizeSecuritySettings(DEFAULT_SECURITY_SETTINGS);
    }

    return normalizeSecuritySettings(setting);
  } catch (error) {
    console.error("Failed to load security settings, using defaults:", error);
    return normalizeSecuritySettings(DEFAULT_SECURITY_SETTINGS);
  }
}
