import { LoadingScreen } from "@/components/layout/loading-screen";
import { HeroSkeleton } from "@/components/sections/hero-section";

export default function Loading() {
  return (
    <LoadingScreen>
      <HeroSkeleton />
    </LoadingScreen>
  );
}
