export function isDsaEnabled(): boolean {
  return import.meta.env.VITE_ENABLE_DSA !== "false";
}
