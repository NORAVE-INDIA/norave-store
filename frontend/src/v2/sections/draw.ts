import type { SectionDraw } from "@/components/sections/section-list";

import { DoorSection } from "../women/door";
import { BandSection } from "./band-section";
import { FeaturedWithPhotos } from "./featured-section";
import { HeroSection } from "./hero-section";
import { LookbookSection } from "./lookbook-section";
import { PhotoSection } from "./photo-section";
import { ProductsSection } from "./products-section";
import { TeamSection } from "./team-section";
import { TextSection } from "./text-section";
import { TilesSection } from "./tiles-section";
import { TrendingSection } from "./trending-section";

/** The new store's section renderers, handed to the shared section list (Phase 19d2). */
export const V2_DRAW: SectionDraw = { hero: HeroSection, photo: PhotoSection, text: TextSection, products: ProductsSection, tiles: TilesSection, band: BandSection, featured: FeaturedWithPhotos, team: TeamSection, lookbook: LookbookSection, trending: TrendingSection, door: DoorSection };
