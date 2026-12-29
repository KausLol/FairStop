import "@fontsource-variable/google-sans";
import "maplibre-gl/dist/maplibre-gl.css";
import "./style.css";

export const metadata = {
  title: "FairStop - Mumbai",
  description: "Compare Mumbai commutes and rents to find a home together.",
};

// Choose the palette before the first paint, even when storage is blocked.
const initTheme = `(() => {
  let theme;
  try { theme = localStorage.getItem("fairstop-theme"); } catch {}
  if (theme !== "light" && theme !== "dark")
    theme = matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  document.documentElement.dataset.theme = theme;
})();`;

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-IN" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: initTheme }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
