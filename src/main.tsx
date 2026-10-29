import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { App } from "./App";
import { AuthProvider } from "./features/auth/AuthProvider";
import { BusinessProvider } from "./features/business/BusinessProvider";
import "./index.css";

const root = document.getElementById("root");
if (!root) throw new Error("QuickQuote root element is missing");

// Never mount an authenticated app in a Netlify preview wired to the live
// production Supabase database. Keep the review site readable but inert.
const stagingBlocked = import.meta.env.VITE_TQG_PREVIEW_UNSAFE === "true";

createRoot(root).render(stagingBlocked ? (
  <StrictMode>
    <main style={{ maxWidth: 640, margin: "72px auto", padding: 24, fontFamily: "system-ui,sans-serif" }}>
      <h1>Quote Desk staging is not connected</h1>
      <p>This review preview is currently connected to production data, so customer intake, contractor signoff and quote delivery are disabled here.</p>
      <p>Configure a separate staging Supabase project and test credentials for the deploy-preview context before running the 45 m² acceptance test.</p>
      <p>No quote or customer information has been changed by this screen.</p>
    </main>
  </StrictMode>
) : (
  <StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <BusinessProvider>
          <App />
        </BusinessProvider>
      </AuthProvider>
    </BrowserRouter>
  </StrictMode>
));
