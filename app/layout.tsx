import "@fontsource-variable/outfit/index.css";
import "maplibre-gl/dist/maplibre-gl.css";
import "./style.css";
export const metadata = {
  title: "FairStop · Mumbai",
  description: "Compare Mumbai commutes and rents to find a home together.",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-IN">
      <body>{children}</body>
    </html>
  );
}
