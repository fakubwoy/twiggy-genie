import Link from "next/link";
import { currentUser } from "@/lib/current-user";
import { SignOutButton } from "./sign-out-button";

/** Right side of the header: who is signed in, or sign-in links. Reads the cookie, so render inside <Suspense>. */
export async function UserNav() {
  const user = await currentUser();
  if (!user) {
    return (
      <nav className="nav">
        <Link href="/login">Sign in</Link>
        <Link href="/signup" className="button small">
          Sign up
        </Link>
      </nav>
    );
  }
  const name = user.name || (user.guest ? "Guest" : user.email);
  return (
    <nav className="nav">
      <Link href="/orders">Orders</Link>
      <Link href="/profile" className="me">
        <span className="avatar" aria-hidden>
          {name.charAt(0).toUpperCase()}
        </span>
        <span className="me-name">{name}</span>
      </Link>
      <SignOutButton />
    </nav>
  );
}
