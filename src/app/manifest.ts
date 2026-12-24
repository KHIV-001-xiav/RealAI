import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "XiAV",
    short_name: "XiAV",
    description: "AI-powered business operating system for African businesses.",
    start_url: "/dashboard",
    display: "standalone",
    background_color: "#080d19",
    theme_color: "#080d19",
    icons: [
      {
        src: "/xiav-app-icon.webp",
        sizes: "192x192",
        type: "image/webp",
      },
    ],
  };
}
