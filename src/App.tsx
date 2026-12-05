import { Suspense, useEffect } from 'react';
import { BrowserRouter, Navigate, Routes, Route, useLocation } from 'react-router-dom';
import { lazyNamed } from './lib/lazyNamed';

// Each page is downloaded only when someone opens it.
const Landing = lazyNamed(() => import('./pages/Landing'), 'Landing');
const Archive = lazyNamed(() => import('./pages/Archive'), 'Archive');
const WavesetQuantizer = lazyNamed(() => import('./pages/WavesetQuantizer'), 'WavesetQuantizer');
const ToolsPage = lazyNamed(() => import('./pages/Tools'), 'ToolsPage');
const ToolPage = lazyNamed(() => import('./pages/Tool'), 'ToolPage');
const DatabendPage = lazyNamed(() => import('./pages/Databend'), 'DatabendPage');
const ServicesPage = lazyNamed(() => import('./pages/Services'), 'ServicesPage');
const SamplesPage = lazyNamed(() => import('./pages/Samples'), 'SamplesPage');
const SketchesPage = lazyNamed(() => import('./pages/Sketches'), 'SketchesPage');
const VideosPage = lazyNamed(() => import('./pages/Videos'), 'VideosPage');
const PrivacyPage = lazyNamed(() => import('./pages/Privacy'), 'PrivacyPage');
const TermsPage = lazyNamed(() => import('./pages/Terms'), 'TermsPage');
const DevPage = lazyNamed(() => import('./pages/Dev'), 'DevPage');
const BetaPage = lazyNamed(() => import('./pages/Beta'), 'BetaPage');
const NotFoundPage = lazyNamed(() => import('./pages/NotFound'), 'NotFoundPage');

/** Page loaders by route, so the browser can fetch the current page's code before hydrating pre-rendered HTML. */
export const ROUTE_PRELOADERS: Array<[RegExp, () => Promise<unknown>]> = [
  [/^\/$/, () => import('./pages/Landing')],
  [/^\/archive(\/.*)?$/, () => import('./pages/Archive')],
  [/^\/tools$/, () => import('./pages/Tools')],
  [/^\/tools\/databend$/, () => import('./pages/Databend')],
  [/^\/tools\/waveset-quantizer$/, () => import('./pages/WavesetQuantizer')],
  [/^\/tools\/[^/]+$/, () => import('./pages/Tool')],
  [/^\/services$/, () => import('./pages/Services')],
  [/^\/samples$/, () => import('./pages/Samples')],
  [/^\/sketches$/, () => import('./pages/Sketches')],
  [/^\/videos$/, () => import('./pages/Videos')],
  [/^\/privacy$/, () => import('./pages/Privacy')],
  [/^\/terms$/, () => import('./pages/Terms')],
  [/^\/dev$/, () => import('./pages/Dev')],
  [/^\/beta$/, () => import('./pages/Beta')],
];

function ScrollToTop() {
  const { pathname, hash } = useLocation();

  useEffect(() => {
    if (!hash) window.scrollTo(0, 0);
  }, [pathname]);

  return null;
}

/** The site's pages, without a router. Rendered by BrowserRouter in the browser and StaticRouter at build time. */
export function AppRoutes() {
  return (
    // Motion's reduced-motion setting is applied where Motion is used (<ReducedMotion>), so pages
    // without Motion animations don't download it.
    <>
      <ScrollToTop />
      {/* Shown only on the very first page load; later navigations keep the current page up while the next one loads. */}
      <Suspense fallback={<div className="min-h-screen bg-brand-dark" />}>
        <Routes>
          <Route path="/" element={<Landing />} />
          <Route path="/archive" element={<Archive />} />
          <Route path="/archive/:slug" element={<Archive />} />
          <Route path="/tools" element={<ToolsPage />} />
          <Route path="/tools/databend" element={<DatabendPage />} />
          <Route path="/tools/waveset-quantizer" element={<WavesetQuantizer />} />
          <Route path="/tools/:slug" element={<ToolPage />} />
          {/* Moved pages. Cloudflare redirects these too (public/_redirects); this is for links inside the app. */}
          <Route path="/download" element={<Navigate to="/tools/databend" replace />} />
          <Route path="/waveset-quantizer" element={<Navigate to="/tools/waveset-quantizer" replace />} />
          <Route path="/services" element={<ServicesPage />} />
          <Route path="/samples" element={<SamplesPage />} />
          <Route path="/sketches" element={<SketchesPage />} />
          <Route path="/videos" element={<VideosPage />} />
          <Route path="/privacy" element={<PrivacyPage />} />
          <Route path="/terms" element={<TermsPage />} />
          <Route path="/dev" element={<DevPage />} />
          <Route path="/beta" element={<BetaPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </Suspense>
    </>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AppRoutes />
    </BrowserRouter>
  );
}
