import { createContext, type ComponentChildren } from "preact";
import { useContext, useEffect, useState } from "preact/hooks";
import { findCommunity } from "@/services/communities";
import { pathSlug, URL_CHANGE_EVENT } from "@/services/navigation";
import type { Community } from "@/types/models";
import defaultFavicon from "@/assets/favicon.svg";

function setFavicon(href: string) {
  let link = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
  if (!link) {
    link = document.createElement("link");
    link.rel = "icon";
    document.head.appendChild(link);
  }
  link.href = href;
}

// undefined default lets useCommunity() distinguish "outside provider"
// (programming error) from "URL slug doesn't match a known community"
// (legitimate null result).
const CommunityContext = createContext<Community | null | undefined>(undefined);

export function CommunityProvider({ children }: { children: ComponentChildren }) {
  const [slug, setSlug] = useState<string | undefined>(pathSlug);

  useEffect(() => {
    const onChange = () => setSlug(pathSlug());
    window.addEventListener("popstate", onChange);
    window.addEventListener(URL_CHANGE_EVENT, onChange);
    return () => {
      window.removeEventListener("popstate", onChange);
      window.removeEventListener(URL_CHANGE_EVENT, onChange);
    };
  }, []);

  const community = slug ? (findCommunity(slug) ?? null) : null;
  const favicon = community?.favicon ?? defaultFavicon;

  useEffect(() => {
    setFavicon(favicon);
  }, [favicon]);

  return (
    <CommunityContext.Provider value={community}>
      {children}
    </CommunityContext.Provider>
  );
}

export function useCommunity(): Community | null {
  const value = useContext(CommunityContext);
  if (value === undefined) {
    throw new Error("useCommunity must be used within a CommunityProvider");
  }
  return value;
}
