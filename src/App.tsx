/*
 * Copyright Soumyadip Sarkar 2025. All Rights Reserved.
 */

import React, { Suspense, lazy } from "react";
import {
  BrowserRouter as Router,
  Routes,
  Route,
  Navigate,
} from "react-router-dom";
import Header from "./components/Header";
import { HomePage } from "./components/HomePage";
import Footer from "./components/Footer";
import { SpeedInsights } from "@vercel/speed-insights/react";
import { Analytics } from "@vercel/analytics/react";
import { HelmetProvider } from "react-helmet-async";

// The builder pulls in three.js and mathjs, neither of which the landing page
// touches. Loading it on demand keeps them off the home page's critical path.
const CircuitBuilder = lazy(() => import("./components/CircuitBuilder"));

const RouteFallback = () => (
  <div
    role="status"
    aria-live="polite"
    className="py-24 text-center text-muted-foreground"
  >
    Loading…
  </div>
);

const App: React.FC = () => {
  return (
    <div className="flex flex-col min-h-screen">
      <HelmetProvider>
        <Router>
          <Header />
          <div className="flex-grow">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mb-24">
              <Suspense fallback={<RouteFallback />}>
                <Routes>
                  <Route path="/" element={<HomePage />} />
                  <Route path="/circuit-builder" element={<CircuitBuilder />} />
                  <Route path="*" element={<Navigate to="/" replace />} />
                </Routes>
              </Suspense>
            </div>
          </div>
          <Footer />
        </Router>
        <SpeedInsights />
        <Analytics />
      </HelmetProvider>
    </div>
  );
};

export default App;
