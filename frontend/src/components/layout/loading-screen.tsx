/**
 * Holds a page's loading skeleton at least a screen tall. A short skeleton would let the footer show for a moment
 * and then drop away when the page arrives (owner, 3 Dec 2026: "the footer flashes on going to checkout").
 */
export function LoadingScreen({ children }: { children: React.ReactNode }) {
  return <div className="min-h-svh">{children}</div>;
}
