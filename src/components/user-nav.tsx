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
  return (
    <nav className="nav">
      <Link href="/profile">{user.name || user.email}</Link>
      <SignOutButton />
    </nav>
  );
}
