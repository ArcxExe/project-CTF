import React from "react";
import ReactDOM from "react-dom/client";
import { RouterProvider } from "react-router-dom";
import { router } from "@/app/router";
import "@/app/styles/variables.css";
import "@/app/styles/tailwind.css";
import "@/app/styles/global.css";
import { Toaster } from "@/shared/ui/Toaster/Toaster";

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <RouterProvider router={router} />
    <Toaster />
  </React.StrictMode>,
);
