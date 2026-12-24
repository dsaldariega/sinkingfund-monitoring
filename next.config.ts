import path from "node:path";
import { existsSync } from "node:fs";
import { USER_GUIDE_FILENAME } from "./lib/user-guide";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Only advertise a downloadable guide when the exact versioned asset is included.
  env: {
    NEXT_PUBLIC_USER_GUIDE_AVAILABLE: String(existsSync(path.join(process.cwd(), "public", "guides", USER_GUIDE_FILENAME))),
  },
  turbopack: {
    // The repository is a monorepo: keep Turbopack's workspace root aligned
    // with Vercel's output tracing root (the repository root).
    root: path.resolve(process.cwd()),
  },
};

export default nextConfig;
