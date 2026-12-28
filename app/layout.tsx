import { Google_Sans } from "next/font/google";
import "maplibre-gl/dist/maplibre-gl.css";
import "./style.css";

const googleSans = Google_Sans({
  subsets: ["latin", "symbols"],
  display: "swap",
  adjustFontFallback: false,
  variable: "--font-sans",
});

export const metadata = {
  title: "FairStop - Mumbai",
  description: "Compare Mumbai commutes and rents to find a home together.",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-IN" className={googleSans.variable}>
      <body>{children}</body>
    </html>
  );
}
