"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

const STATUS_MESSAGES = [
  "Fetching the listing from Airbnb…",
  "Reading the description, amenities and room tags…",
  "Planning rooms, furniture and hotspot effects…",
  "Downloading listing photos and saving the walkthrough…",
];

export function GeneratorForm({
  exampleHref,
  exampleLabel,
}: {
  exampleHref?: string;
  exampleLabel?: string;
}) {
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusIndex, setStatusIndex] = useState(0);
  const router = useRouter();

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = url.trim();
    if (!trimmed || busy) return;
    setBusy(true);
    setError(null);
    setStatusIndex(0);
    const ticker = window.setInterval(
      () => setStatusIndex((i) => Math.min(i + 1, STATUS_MESSAGES.length - 1)),
      2200
    );
    try {
      const res = await fetch("/api/generate", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ url: trimmed }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        slug?: string;
        error?: string;
      };
      if (!res.ok || !data.slug) {
        setError(data.error ?? `Generation failed (HTTP ${res.status}).`);
        return;
      }
      router.push(`/listings/${data.slug}`);
    } catch {
      setError("Network error while generating the walkthrough. Please try again.");
    } finally {
      window.clearInterval(ticker);
      setBusy(false);
    }
  }

  return (
    <div>
      <form className="gen-form" onSubmit={onSubmit}>
        <label className="gen-label" htmlFor="listing-url">
          Airbnb listing URL
        </label>
        <div className="gen-row">
          <input
            id="listing-url"
            className="gen-input"
            type="url"
            inputMode="url"
            autoComplete="url"
            spellCheck={false}
            placeholder="https://www.airbnb.com/rooms/35160747"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            disabled={busy}
            required
          />
          <button className="btn btn-primary gen-submit" type="submit" disabled={busy}>
            {busy ? (
              <>
                <span className="gen-spinner" aria-hidden="true" /> Generating…
              </>
            ) : (
              <>Generate 3D tour →</>
            )}
          </button>
        </div>
        {busy && (
          <p className="gen-status" role="status">
            {STATUS_MESSAGES[statusIndex]}
          </p>
        )}
        {error && (
          <p className="gen-error" role="alert">
            {error}
          </p>
        )}
        {!busy && !error && exampleHref && (
          <p className="gen-try">
            Or explore the live example:{" "}
            <a href={exampleHref}>{exampleLabel ?? "Open the walkthrough"} →</a>
          </p>
        )}
      </form>
    </div>
  );
}
