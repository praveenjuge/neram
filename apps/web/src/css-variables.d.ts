import "react";

// Inline styles can set CSS custom properties, like `{ "--sidebar-width": "16rem" }`.
declare module "react" {
  interface CSSProperties {
    [property: `--${string}`]: string | number | undefined;
  }
}
