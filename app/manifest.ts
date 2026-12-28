import type { MetadataRoute } from "next";
import { SKY } from "@/lib/theme";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/", name: "Dayrise", short_name: "Dayrise", description: "Daily board, habits and goals in one calm planner.",
    start_url: "/", scope: "/", display: "standalone", background_color: "#e3e9fb", theme_color: SKY.light,
    categories: ["productivity", "lifestyle"],
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [{ name: "Habits", url: "/#habits" }, { name: "Goals", url: "/#goals" }, { name: "Weekly review", url: "/#review" }],
  };
}
