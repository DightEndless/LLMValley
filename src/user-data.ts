import { fileURLToPath } from "node:url";

// Web deployments keep their existing layout. The desktop host supplies a writable profile.
export const userData = process.env.LLM_VALLEY_PROFILE || fileURLToPath(new URL("../", import.meta.url));
