/**
 * Holds a page's loading skeleton at least a screen tall, and hides the footer while it shows (the footers read
 * data-loading-screen). A short skeleton let the footer show for a moment (owner, 3 Dec 2026: "the footer flashes on
 * going to checkout"), and a tap from far down a page kept the shopper scrolled onto the footer under the skeleton
 * until the new page arrived (owner, 10 Dec 2026).
 */
export function LoadingScreen({ children }: { children: React.ReactNode }) {
  return (
    <div data-loading-screen className="min-h-svh">
      {children}
    </div>
  );
}
