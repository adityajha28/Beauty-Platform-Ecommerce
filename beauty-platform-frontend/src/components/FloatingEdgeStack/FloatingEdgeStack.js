import { useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import WhatsappButton from "../WhatsappButton/WhatsappButton";
import ScrollToTop from "../ScrollToTop/ScrollToTop";
import "./FloatingEdgeStack.css";

/**
 * Fixed right-side stack: scroll-to-top above WhatsApp.
 * Keeps edge actions separate from the centered cart pill.
 */
export default function FloatingEdgeStack() {
  const { pathname } = useLocation();
  const stackRef = useRef(null);
  const [overHero, setOverHero] = useState(false);

  useEffect(() => {
    let frame;
    const measure = () => {
      const hero = document.querySelector(".sh-hero");
      const stack = stackRef.current;
      if (window.innerWidth > 768 || !hero || !stack) {
        setOverHero(false);
        return;
      }
      const photo = hero.getBoundingClientRect();
      const actions = stack.getBoundingClientRect();
      setOverHero(photo.bottom > actions.top && photo.top < actions.bottom);
    };
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    };
    schedule();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
    };
  }, [pathname]);

  return (
    <aside ref={stackRef} className={`floating-edge-stack${overHero ? " floating-edge-stack--over-hero" : ""}`} aria-label="Quick actions">
      <ScrollToTop />
      <WhatsappButton stacked />
    </aside>
  );
}
