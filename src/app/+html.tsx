import { ScrollViewStyleReset } from "expo-router/html";
import type { PropsWithChildren } from "react";

const APP_TITLE = "NuFi";

export default function Root({ children }: PropsWithChildren) {
  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta httpEquiv="X-UA-Compatible" content="IE=edge" />
        <meta
          name="viewport"
          content="width=device-width, initial-scale=1, shrink-to-fit=no"
        />
        <title>{APP_TITLE}</title>
        <meta
          name="description"
          content="Smart nutrition, meal logging, hydration, and weight tracking companion."
        />
        <meta property="og:title" content="NuFi" />
        <meta
          property="og:description"
          content="Smart nutrition, meal logging, hydration, and weight tracking companion."
        />
        <ScrollViewStyleReset />
      </head>
      <body>{children}</body>
    </html>
  );
}
