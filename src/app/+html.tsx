import {
  ScrollViewStyleReset,
  useServerDocumentContext,
} from "expo-router/html";
import type { PropsWithChildren } from "react";

const APP_TITLE = "NuFi";
const FONT_FALLBACK_CSS = `
  @font-face {
    font-family: "NuFi Fallback";
    src: local("Arial"), local("Helvetica Neue"), local("Segoe UI");
    size-adjust: 100%;
    ascent-override: 90.2%;
    descent-override: 22%;
    line-gap-override: 0%;
  }
  :root {
    --nufi-font-fallback: "NuFi Fallback", system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif;
  }
`;

export default function Root({ children }: PropsWithChildren) {
  const { bodyAttributes, bodyNodes, htmlAttributes, headNodes } =
    useServerDocumentContext();

  return (
    <html dir="ltr" lang="en" {...htmlAttributes}>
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
        <style id="nufi-font-fallback">{FONT_FALLBACK_CSS}</style>
        <ScrollViewStyleReset />
        {headNodes}
      </head>
      <body {...bodyAttributes}>
        {children}
        {bodyNodes}
      </body>
    </html>
  );
}
