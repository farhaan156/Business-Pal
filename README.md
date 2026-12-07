# Business Pal — Run Locally in VS Code

## 1. Prerequisites
- Install Node.js LTS from https://nodejs.org (v20 or v22 recommended).
- Open this folder in VS Code (File > Open Folder).

## 2. Add the logo image (REQUIRED)
`src/App.tsx` imports a logo image from `@/imports/image0.jpeg`
(which resolves to `src/imports/image0.jpeg`).

This image file could not be extracted automatically, so you must add it yourself:
1. Save your Business Pal logo image (the red rounded-square icon with the silver "BUSINESS PAL" wordmark) as `image0.jpeg`.
2. Place it inside `src/imports/` in this project (create the `imports` folder if it
   is not already there).

If you skip this step, the app will fail to build/run with a "Failed to resolve import"
error for `@/imports/image0.jpeg`.

See `CHANGES.md` in this folder for a list of what was fixed/improved from the
original version.

## 3. Install dependencies
Open a terminal in VS Code (Terminal > New Terminal) and run:

    npm install

## 4. Run the dev server

    npm run dev

Vite will print a local URL like `http://localhost:5173` — open it in your browser.
Edits to files in `src/` hot-reload automatically.

## 5. Build for production (needed before making an APK)

    npm run build

This outputs a `dist/` folder with the compiled static site.

## 6. Turning this into an APK
    npm install @capacitor/core @capacitor/cli
    npx cap init
    npm install @capacitor/android
    npx cap add android
    npm run build
    npx cap copy
    npx cap open android

Then in Android Studio: Build > Build Bundle(s)/APK(s) > Build APK(s).

## Notes
- This project uses React 19, Vite, and Tailwind CSS v4 (via @tailwindcss/vite —
  no separate tailwind.config.js or postcss.config.js needed).
- The `@` import alias points to `src/`.
- App.tsx is a single-file app implementing: landing page, login/signup flow,
  inventory setup wizard, owner dashboard (KPIs + cashflow chart), cashflow
  forecast view, invoice/stock scanner (mock AI scan), and both an Owner AI chat
  and Customer AI chat (rule-based responses over the inventory data).
