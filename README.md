# FamilyHub

A responsive family dashboard foundation built with React, TypeScript, and Vite.

## Run locally

```sh
npm install
npm run dev
```

## Build

```sh
npm run build
npm run preview
```

## Project structure

```text
src/
  App.tsx          Dashboard composition and sample interactions
  main.tsx         React entry point and service worker registration
  styles.css       Responsive design system and page styles
  vite-env.d.ts    Vite client type declarations
public/
  manifest.webmanifest
  sw.js            Small same-origin shell cache for offline starts
```

The dashboard data is local sample data. Integrations and the longer-term feature areas can be added incrementally behind focused components and data services.
