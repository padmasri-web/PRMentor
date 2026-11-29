import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "PRMentor — Live Open-Source PR Tracker",
  description:
    "Personal open-source pull request mentor tracking live opened, merged, and closed PRs across your selected GitHub repositories.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen antialiased selection:bg-indigo-500/30 selection:text-indigo-200">
        {children}
      </body>
    </html>
  );
}
