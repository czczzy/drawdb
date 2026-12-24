import { BrowserRouter, Routes, Route, useLocation } from "react-router-dom";
import { useLayoutEffect } from "react";
import Editor from "./pages/Editor";
import {
  bindLocalOps,
  clearEditor,
  isEditorSurface,
  publishShell,
  revisionOf,
  shellForPathname,
} from "./localops-observer";
import BugReport from "./pages/BugReport";
import Templates from "./pages/Templates";
import LandingPage from "./pages/LandingPage";
import SettingsContextProvider from "./context/SettingsContext";
import NotFound from "./pages/NotFound";

export default function App() {
  return (
    <SettingsContextProvider>
      <BrowserRouter>
        <RestoreScroll />
        <LocalOpsHost />
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route path="/editor" element={<Editor />} />
          <Route path="/editor/diagrams/:id" element={<Editor />} />
          <Route path="/editor/templates/:id" element={<Editor />} />
          <Route path="/bug-report" element={<BugReport />} />
          <Route path="/templates" element={<Templates />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </BrowserRouter>
    </SettingsContextProvider>
  );
}

function RestoreScroll() {
  const location = useLocation();
  useLayoutEffect(() => {
    window.scroll(0, 0);
  }, [location.pathname]);
  return null;
}

function LocalOpsHost() {
  const location = useLocation();
  useLayoutEffect(() => {
    if (window.__LOCALOPS_EDITOR__?.id !== 'fe-drawdb') return;
    const shell = shellForPathname(location.pathname);
    if (!isEditorSurface(location.pathname)) clearEditor();
    publishShell(shell);
    document.documentElement.setAttribute("data-lo-page", shell.route);
    if (isEditorSurface(location.pathname)) {
      document.documentElement.removeAttribute("data-lo-panel");
      document.documentElement.removeAttribute("data-lo-drawn");
    } else {
      document.documentElement.setAttribute("data-lo-panel", shell.expected.panel);
      document.documentElement.setAttribute("data-lo-drawn", revisionOf(shell));
    }
    return bindLocalOps();
  }, [location.pathname]);
  return null;
}
