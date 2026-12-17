import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Walkthrough from "@/viewer/Walkthrough";
import { getStorage } from "@/lib/storage";

interface PageProps {
  params: Promise<{ slug: string }>;
}

/** Pre-render every committed/stored walkthrough at build time. */
export async function generateStaticParams() {
  try {
    const slugs = await getStorage().listSlugs();
    return slugs.map((slug) => ({ slug }));
  } catch {
    return [];
  }
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const spec = await getStorage().getListing(slug);
  if (!spec) return { title: "Walkthrough not found" };
  const ogImage =
    spec.hotspots.find((h) => h.id === "fire-pit" || h.id === "backyard")?.photo ??
    spec.hotspots.find((h) => h.photo)?.photo;
  return {
    title: `${spec.title} — 3D walkthrough`,
    description: `${spec.subtitle}. ${spec.summary}`.trim(),
    openGraph: {
      title: `${spec.title} — 3D walkthrough`,
      description: spec.summary,
      ...(ogImage ? { images: [{ url: ogImage }] } : {}),
    },
  };
}

export default async function ListingPage({ params }: PageProps) {
  const { slug } = await params;
  const spec = await getStorage().getListing(slug);
  if (!spec) notFound();
  return <Walkthrough spec={spec} />;
}
