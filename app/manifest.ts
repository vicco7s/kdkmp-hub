import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "KDKMP Hub",
    short_name: "KDKMP Hub",
    description:
      "Platform Multi-KDKMP untuk dokumen STB, distribusi subsidi, dan Bank Jelantah.",
    start_url: "/",
    display: "standalone",
    background_color: "#F8FAFC",
    theme_color: "#991B1B",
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
