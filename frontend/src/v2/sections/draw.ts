import type { SectionDraw } from "@/components/sections/section-list";

import { BandSection } from "./band-section";
import { HeroSection } from "./hero-section";
import { PhotoSection } from "./photo-section";
import { ProductsSection } from "./products-section";
import { TextSection } from "./text-section";
import { TilesSection } from "./tiles-section";

/** The new store's section renderers, handed to the shared section list (Phase 19d2). */
export const V2_DRAW: SectionDraw = { hero: HeroSection, photo: PhotoSection, text: TextSection, products: ProductsSection, tiles: TilesSection, band: BandSection };
