import { clerkMiddleware } from "@clerk/nextjs/server";

// Access control lives in the Convex functions; this only wires up the Clerk session.
export default clerkMiddleware();

export const config = {
  matcher: ["/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico)).*)", "/(api|trpc)(.*)", "/__clerk/(.*)"],
};
