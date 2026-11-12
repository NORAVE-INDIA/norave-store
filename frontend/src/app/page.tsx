import { HomeIntro } from "@/features/home/home-intro";
import { loadSite } from "@/lib/api/site";

export default async function HomePage() {
  const result = await loadSite();
  if (result.state !== "ready") return null; // the shell shows the right message
  return <HomeIntro home={result.site.home} />;
}
