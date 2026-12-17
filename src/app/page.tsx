import Link from "next/link";
import { GeneratorForm } from "@/components/GeneratorForm";
import { coverPhoto, listListings, listingPath, statValue } from "@/lib/listings";

export const dynamic = "force-static";

const REPO_URL = "https://github.com/cbonoz/rental-3d";

function plural(n: string | undefined, one: string, many: string): string {
  if (!n) return `— ${many}`;
  return `${n} ${Number(n) === 1 ? one : many}`;
}

export default async function HomePage() {
  const listings = await listListings();
  const featured = listings[0] ?? null;
  const featuredCover = featured ? coverPhoto(featured) : null;
  const featuredRating = featured
    ? featured.stats.find((s) => s.label === "Rating")?.value
    : undefined;

  return (
    <div className="home">
      <header className="home-nav">
        <div className="home-nav-inner">
          <Link href="/" className="home-brand">
            <span className="brand-mark">◈</span> rental<span className="dot">·</span>3d
          </Link>
          <nav className="home-nav-links" aria-label="Site">
            {featured && (
              <Link href={listingPath(featured.slug)} className="home-nav-link">
                Live example
              </Link>
            )}
            <a href="#how" className="home-nav-link nav-hide-sm">
              How it works
            </a>
            <a
              href={REPO_URL}
              className="home-nav-link"
              target="_blank"
              rel="noreferrer"
            >
              GitHub ↗
            </a>
          </nav>
        </div>
      </header>

      <main className="home-main">
        <section className="home-hero">
          <div className="home-hero-copy">
            <span className="eyebrow">Airbnb listing → interactive 3D tour</span>
            <h1 className="home-title">
              Paste a listing.
              <br />
              <em>Walk through it in 3D.</em>
            </h1>
            <p className="home-lede">
              rental·3d reads an Airbnb listing&apos;s description, amenities and room-tagged
              photos, then builds an explorable approximation — clickable hotspots with
              animations, a room-by-room guided tour and a first-person walk mode.
            </p>
            <GeneratorForm
              exampleHref={featured ? listingPath(featured.slug) : undefined}
              exampleLabel={featured ? `${featured.title}` : undefined}
            />
            <p className="home-note">
              No API keys needed. Floor plans come from a deterministic solver over the listing
              text, so every walkthrough is an interpretation — not a measured floor plan.
            </p>
          </div>

          <div className="home-hero-art">
            <div className="hero-art-stage">
              <div className="hero-art-glow" />
              {featured ? (
                <Link
                  href={listingPath(featured.slug)}
                  className="hero-card"
                  aria-label={`Open the ${featured.title} 3D walkthrough`}
                >
                  {featuredCover ? (
                    <img src={featuredCover} alt={`${featured.title} — listing photo`} />
                  ) : (
                    <div className="hero-card-empty" aria-hidden="true">
                      ◈
                    </div>
                  )}
                  <div className="hero-card-bar">
                    <strong>{featured.title}</strong>
                    <span>Open 3D walkthrough →</span>
                  </div>
                </Link>
              ) : (
                <div className="hero-card">
                  <div className="hero-card-empty" aria-hidden="true">
                    ◈
                  </div>
                  <div className="hero-card-bar">
                    <strong>No walkthroughs yet</strong>
                    <span>Generate one →</span>
                  </div>
                </div>
              )}
              {featured && (
                <>
                  {featuredRating && <span className="hero-float f1">★ {featuredRating}</span>}
                  <span className="hero-float f2">▶ Guided tour · 🚶 Walk mode</span>
                  <span className="hero-float f3">
                    🔥 {featured.hotspots.length} animated hotspots
                  </span>
                </>
              )}
            </div>
          </div>
        </section>

        {listings.length > 0 && (
          <section className="home-section" id="walkthroughs">
            <div className="home-section-head">
              <h2>Generated walkthroughs</h2>
              <span>
                {listings.length} live {listings.length === 1 ? "walkthrough" : "walkthroughs"}
              </span>
            </div>
            <div className="cards-grid">
              {listings.map((spec) => {
                const cover = coverPhoto(spec);
                return (
                  <Link
                    key={spec.slug}
                    href={listingPath(spec.slug)}
                    className="card"
                    aria-label={`Open the ${spec.title} walkthrough`}
                  >
                    <div className="card-cover">
                      {cover ? <img src={cover} alt={`${spec.title} preview`} /> : null}
                      <span className="card-badge">
                        <i aria-hidden="true" /> Live 3D
                      </span>
                    </div>
                    <div className="card-body">
                      <h3 className="card-title">{spec.title}</h3>
                      <div className="card-loc">📍 {spec.subtitle}</div>
                      <p className="card-summary">{spec.summary}</p>
                      <div className="card-stats">
                        <span className="card-stat">
                          {plural(statValue(spec, "Guests"), "guest", "guests")}
                        </span>
                        <span className="card-stat">
                          {plural(statValue(spec, "Bedrooms"), "bedroom", "bedrooms")}
                        </span>
                        <span className="card-stat">
                          {plural(statValue(spec, "Baths"), "bath", "baths")}
                        </span>
                        <span className="card-stat neutral">
                          {spec.hotspots.length} hotspots
                        </span>
                      </div>
                      <div className="card-foot">
                        <span>Open 3D walkthrough →</span>
                        <small>
                          {spec.rooms.length} rooms · {spec.tour.length}-step tour
                        </small>
                      </div>
                    </div>
                  </Link>
                );
              })}
            </div>
          </section>
        )}

        <section className="home-section home-how" id="how">
          <div className="home-section-head">
            <h2>From URL to walkthrough</h2>
          </div>
          <div className="how-grid">
            <div className="how-card">
              <div className="how-num">1</div>
              <h3>Read the listing</h3>
              <p>
                The pipeline parses the listing&apos;s title, description, amenities, sleeping
                arrangement, photo room tags and stated floor area. No login or API key required.
              </p>
            </div>
            <div className="how-card">
              <div className="how-num">2</div>
              <h3>Plan + furnish the scene</h3>
              <p>
                A deterministic solver lays out rooms, doors, windows and an outdoor deck, then
                fills them with procedural furniture, real listing photos and hotspot markers.
              </p>
            </div>
            <div className="how-card">
              <div className="how-num">3</div>
              <h3>Explore + share</h3>
              <p>
                Fly to hotspots to trigger animations, play the guided tour, walk through in first
                person, and share a permanent link to the generated walkthrough.
              </p>
            </div>
          </div>
        </section>

        <footer className="home-footer">
          <span>
            Approximate 3D walkthroughs generated from listing details. Not affiliated with
            Airbnb or any host.
          </span>
          <span>
            <a href={REPO_URL} target="_blank" rel="noreferrer">
              Source on GitHub ↗
            </a>
          </span>
        </footer>
      </main>
    </div>
  );
}
