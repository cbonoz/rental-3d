import type { Metadata, Viewport } from "next";
import "./globals.css";
import "../viewer/styles.css";

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "https://rental-3d.vercel.app"),
  title: {
    default: "rental·3d — Airbnb listing → 3D walkthrough",
    template: "%s · rental·3d",
  },
  description:
    "Turn an Airbnb listing URL into an interactive, approximated 3D walkthrough with clickable amenities, animations, a guided tour and first-person walk mode.",
  applicationName: "rental·3d",
  openGraph: {
    title: "rental·3d — Airbnb listing → 3D walkthrough",
    description:
      "Paste an Airbnb listing URL and explore an approximated 3D home tour with clickable hotspots and animations.",
    type: "website",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#f6f4ee",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
