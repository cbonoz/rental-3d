import Link from "next/link";

export default function NotFound() {
  return (
    <div className="notfound">
      <div className="notfound-inner">
        <div className="notfound-emoji" aria-hidden="true">
          🏚️
        </div>
        <h1>This walkthrough isn&apos;t here</h1>
        <p>
          The listing may not have been generated yet, or the link is mistyped. Head back and paste
          the Airbnb URL to build it.
        </p>
        <Link href="/" className="btn btn-primary">
          ← Back to rental·3d
        </Link>
      </div>
    </div>
  );
}
