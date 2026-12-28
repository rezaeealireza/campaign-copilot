import type { NextConfig } from "next";

/**
 * Resolve the deployment sub-path once at build time.
 *
 * - `next dev`: root, unless NEXT_PUBLIC_BASE_PATH is set explicitly.
 * - `next build`: defaults to the GitHub Pages project path `/campaign-copilot`.
 * - CI sets NEXT_PUBLIC_BASE_PATH from the Pages base path output.
 * - An explicit empty string builds for a root domain.
 */
export function resolveBasePath(
  rawValue: string | undefined = process.env.NEXT_PUBLIC_BASE_PATH,
  isDev: boolean = process.env.NODE_ENV === "development",
): string {
  const fallback = isDev ? "" : "/campaign-copilot";
  const value = rawValue === undefined ? fallback : rawValue.trim();

  if (value === "" || value === "/") {
    return "";
  }

  const normalized = value.replace(/\/+$/, "");
  if (
    !normalized.startsWith("/") ||
    normalized.includes("//") ||
    normalized.includes("?") ||
    normalized.includes("#")
  ) {
    throw new Error(
      `NEXT_PUBLIC_BASE_PATH must be a root-relative path such as "/campaign-copilot" (received "${rawValue}").`,
    );
  }

  return normalized;
}

const basePath = resolveBasePath();

const nextConfig: NextConfig = {
  output: "export",
  basePath,
  assetPrefix: basePath || undefined,
  trailingSlash: true,
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
