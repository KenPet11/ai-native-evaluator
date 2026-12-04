import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { connection } from "next/server";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "AI native evaluator",
  description: "Tests a venture against the six dimensions of AI strategy with yes/no tests, and writes a short report with next moves.",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // Every page is rendered per request, never at build time. The page policy
  // (src/proxy.ts) carries a nonce made for one response, and Next.js can put
  // it on a page's scripts only while rendering for that request. A page built
  // ahead of time would have scripts with no nonce, and the browser would
  // refuse them all.
  await connection();

  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
