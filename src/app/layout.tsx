import type { Metadata } from "next";
import "./globals.css";
import ClientRoot from "@/components/ClientRoot";

/**
 * After a release, a browser can hold a saved page that points at files the release removed.
 * When one of those files fails to load, reload to get the current version, at most once every 30 seconds.
 */
const RELOAD_ON_STALE_FILES = `addEventListener("error",function(e){
var t=e.target,u=t&&(t.src||t.href);
if(!u||String(u).indexOf("/_next/static/")<0||!navigator.onLine)return;
try{var k="recc-reloaded",l=+sessionStorage.getItem(k)||0;if(Date.now()-l<30000)return;sessionStorage.setItem(k,Date.now())}catch(_){return}
location.reload()},true)`;

export const metadata: Metadata = {
  title: "RECC · Lola Group",
  description: "Recurring Expense & Payment Control Center",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <script dangerouslySetInnerHTML={{ __html: RELOAD_ON_STALE_FILES }} />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap" />
        <link rel="icon" href="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'><rect width='32' height='32' rx='8' fill='%230f1b3d'/><path d='M9 22V10h6.5a4 4 0 0 1 0 8H9m6-0 4.5 4' stroke='white' stroke-width='2.6' fill='none' stroke-linecap='round' stroke-linejoin='round'/></svg>" />
      </head>
      <body>
        <ClientRoot>{children}</ClientRoot>
      </body>
    </html>
  );
}
