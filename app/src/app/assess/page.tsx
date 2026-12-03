"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { signOut } from "@/lib/sign-in";

// Where the founder's form goes. It is built in the first pull request.
export default function AssessPage() {
  const router = useRouter();
  const [authed, setAuthed] = useState(false);

  useEffect(() => {
    try {
      if (localStorage.getItem("authenticated") !== "true") {
        router.replace("/");
        return;
      }
    } catch {
      router.replace("/");
      return;
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- browser-only sign-in check after hydration; this page is prerendered
    setAuthed(true);
  }, [router]);

  if (!authed) return null;

  return (
    <div className="flex-1 flex flex-col items-center justify-center px-4 text-center gap-4">
      <h1 className="text-2xl font-bold text-slate-900">The form is not built yet</h1>
      <button
        onClick={() => {
          signOut(localStorage);
          router.push("/");
        }}
        className="text-sm text-blue-600 hover:text-blue-800"
      >
        Sign out
      </button>
    </div>
  );
}
