import React from "react";
import ReactDOM from "react-dom/client";
import { RouterProvider } from "react-router-dom";
import { router } from "@/app/router";
import { useThemeStore } from "@/features/theme/model/themeStore";
import "@/app/styles/variables.css";
import "@/app/styles/tailwind.css";
import { ErrorBoundary } from "@/shared/ui/ErrorBoundary/ErrorBoundary";
import { Toaster } from "@/shared/ui/Toaster/Toaster";

useThemeStore.getState().syncTheme();

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <ErrorBoundary>
      <RouterProvider router={router} />
      <Toaster />
    </ErrorBoundary>
  </React.StrictMode>,
);
