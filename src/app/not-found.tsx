import Link from "next/link";
import { Plate } from "@/components/food-art";

export default function NotFound() {
  return (
    <main id="main" className="page narrow status-page">
      <Plate size={120} />
      <p className="eyebrow">404</p>
      <h1>That&apos;s not on the menu.</h1>
      <p className="lede">The page you asked for doesn&apos;t exist, or it moved.</p>
      <Link href="/" className="button">
        Back to Genie
      </Link>
    </main>
  );
}
