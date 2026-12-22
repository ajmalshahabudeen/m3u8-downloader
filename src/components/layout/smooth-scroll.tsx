"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import Lenis from "lenis";
import "lenis/dist/lenis.css";
import { ClickScrollPlugin, OverlayScrollbars } from "overlayscrollbars";
import "overlayscrollbars/overlayscrollbars.css";

let pluginRegistered = false;

export function SmoothScroll() {
  const pathname = usePathname();
  const osRef = useRef<OverlayScrollbars | null>(null);
  const lenisRef = useRef<Lenis | null>(null);

  useEffect(() => {
    if (!pluginRegistered) {
      OverlayScrollbars.plugin(ClickScrollPlugin);
      pluginRegistered = true;
    }

    const osInstance = OverlayScrollbars(
      {
        target: document.body,
        cancel: {
          nativeScrollbarsOverlaid: false,
          body: null,
        },
      },
      {
        overflow: {
          x: "hidden",
          y: "scroll",
        },
        scrollbars: {
          theme: "os-theme-button",
          visibility: "auto",
          autoHide: "scroll",
          autoHideDelay: 1200,
          autoHideSuspend: false,
          dragScroll: true,
          clickScroll: true,
          pointers: ["mouse", "touch", "pen"],
        },
      },
    );
    osRef.current = osInstance;

    const reducedMotionQuery = window.matchMedia?.(
      "(prefers-reduced-motion: reduce)",
    );

    const mountLenis = () => {
      lenisRef.current?.destroy();
      lenisRef.current = null;
      if (reducedMotionQuery?.matches) return;

      const elements = osInstance.elements();
      const isDocumentScroll = elements.viewport === document.documentElement;

      lenisRef.current = new Lenis({
        wrapper: isDocumentScroll ? window : elements.viewport,
        content: isDocumentScroll
          ? document.documentElement
          : elements.content || elements.viewport,
        autoRaf: true,
        smoothWheel: true,
        lerp: 0.1,
        anchors: true,
        allowNestedScroll: true,
        prevent: (node) =>
          Boolean(
            node.closest(
              "[data-lenis-prevent], [role='dialog'], [role='alertdialog'], [role='listbox'], [data-slot='select-content'], [data-slot='dropdown-menu-content'], [data-slot='alert-dialog-content']",
            ),
          ),
        virtualScroll: () => !document.body.hasAttribute("data-scroll-locked"),
      });
    };

    mountLenis();
    reducedMotionQuery?.addEventListener?.("change", mountLenis);

    return () => {
      reducedMotionQuery?.removeEventListener?.("change", mountLenis);
      lenisRef.current?.destroy();
      lenisRef.current = null;
      osInstance.destroy();
      osRef.current = null;
    };
  }, []);

  useEffect(() => {
    const rafId = window.requestAnimationFrame(() => {
      osRef.current?.update(true);
      lenisRef.current?.resize();
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [pathname]);

  return null;
}
