import { toNextJsHandler } from "better-auth/next-js";

import { auth } from "@/lib/auth";

// Only GET and POST: Better Auth's endpoints use nothing else.
export const { GET, POST } = toNextJsHandler(auth);
