import type { MetadataRoute } from "next";

// Static file, so it cannot follow the per-user theme. The dark palette is the
// app's base look, which keeps the PWA splash screen from flashing white.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Dartz",
    short_name: "Dartz",
    description: "Dartz tracking dart games",
    start_url: "/",
    display: "standalone",
    background_color: "#17181a",
    theme_color: "#17181a",
    icons: [
      {
        src: "/images/dartzIcon-192.png",
        sizes: "192x192",
        type: "image/png",
      },
      {
        src: "/images/dartzIcon.png",
        sizes: "512x512",
        type: "image/png",
      },
    ],
  };
}
