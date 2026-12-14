import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";

// Public routes — everyone can access these without being signed in
const isPublicRoute = createRouteMatcher([
  "/",
  "/sign-in(.*)",
  "/sign-up(.*)",
  // Shared report pages resolve their own access: the page checks isPublic,
  // and /print additionally checks session ownership.
  "/session/(.*)",
]);

export default clerkMiddleware(async (auth, req) => {
  // Protect every route that is NOT public
  if (!isPublicRoute(req)) {
    await auth.protect();
  }
});

export const config = {
  matcher: [
    // Skip Next.js internals and all static files, unless found in search params
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    // Always run for API routes
    "/(api|trpc)(.*)",
  ],
};