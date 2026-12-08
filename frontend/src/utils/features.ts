export function isDsaEnabled(): boolean {
  return import.meta.env.VITE_ENABLE_DSA !== "false";
}

export function getGoogleClientId(): string {
  return ((import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined) ?? "").trim();
}
