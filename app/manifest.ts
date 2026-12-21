import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "KDKMP Hub",
    short_name: "KDKMP Hub",
    description:
      "Platform Multi-KDKMP untuk dokumen STB, distribusi subsidi, dan Bank Jelantah.",
    start_url: "/",
    display: "standalone",
    // Sesuaikan dengan preset `data-theme` aktif di app/layout.tsx & app/globals.css
    background_color: "#FAF7F6",
    theme_color: "#5C141E",
    icons: [
      {
        src: "/assets/logo/kdkmp.png",
        sizes: "192x192",
        type: "image/png",
      },
      {
        src: "/assets/logo/kdkmp.png",
        sizes: "512x512",
        type: "image/png",
      },
    ],
  };
}
