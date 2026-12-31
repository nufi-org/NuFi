import {
  ScrollViewStyleReset,
  useServerDocumentContext,
} from "expo-router/html";
import type { PropsWithChildren } from "react";

const APP_TITLE = "NuFi";
const PREPAINT_DIRECTION_SCRIPT = `(function(){try{var lang=localStorage.getItem("LANGUAGE_CODE");if(!lang){var nav=(navigator.language||"en").toLowerCase();lang=nav.indexOf("ar")===0?"ar":"en";}var isAr=String(lang).toLowerCase().indexOf("ar")===0;var root=document.documentElement;root.lang=isAr?"ar":"en";root.dir=isAr?"rtl":"ltr";}catch(e){}})();`;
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
  html {
    scroll-padding-bottom: var(--nufi-scroll-padding, 24px);
  }
  :focus-visible {
    outline: 3px solid var(--nufi-focus-ring, #047857);
    outline-offset: 2px;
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
        <script dangerouslySetInnerHTML={{ __html: PREPAINT_DIRECTION_SCRIPT }} />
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
