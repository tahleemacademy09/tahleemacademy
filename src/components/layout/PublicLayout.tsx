import { Suspense } from "react";
import { Outlet, useLocation } from "react-router-dom";
import PageFallback from "./PageFallback";
import PublicNav from "./PublicNav";
import Footer from "./Footer";
import VisitorChat from "./VisitorChat";

const PublicLayout = () => {
  const { pathname } = useLocation();
  const showFooter = pathname === "/" || pathname === "/register";

  return (
  <div className="flex min-h-screen flex-col">
    <PublicNav />
    <main className="flex-1">
      <Suspense fallback={<PageFallback />}><Outlet /></Suspense>
    </main>
    {showFooter && <Footer />}
    <VisitorChat />
  </div>
  );
};

export default PublicLayout;
