import type { ComponentChildren } from "preact";
import { useEffect, useId, useRef, useState } from "preact/hooks";
import { useDismiss } from "@/hooks/useDismiss";
import { track } from "@/analytics/matomo";
import { useAuth } from "@/auth/AuthContext";
import { useCommunity } from "@/community/CommunityContext";
import { FeedbackLink } from "@/components/feedback/FeedbackLink";
import { MenuIcon, NewTabLinkIcon } from "@/components/common/icons";
import { NewTabLink } from "@/components/common/NewTabLink";
import { CommunityName } from "@/components/common/CommunityName";
import { ResourcesMenu } from "./ResourcesMenu";
import { VisualiseNavMenu } from "./VisualiseNavMenu";
import { SiteFrame } from "./SiteFrame";
import { URL_CHANGE_EVENT } from "@/services/navigation";
import { MAINTENANCE_EVENT } from "@/api/client";
import { FEEDBACK_FORM_URL } from "@/config";
import { VISUALISE_VIEWS, enabledViews } from "@/components/visualise/visualiseViews";
import "./AppShell.css";

function usePathname(): string {
  const [pathname, setPathname] = useState(() => window.location.pathname);
  useEffect(() => {
    const onChange = () => setPathname(window.location.pathname);
    window.addEventListener("popstate", onChange);
    window.addEventListener(URL_CHANGE_EVENT, onChange);
    return () => {
      window.removeEventListener("popstate", onChange);
      window.removeEventListener(URL_CHANGE_EVENT, onChange);
    };
  }, []);
  return pathname;
}

function useMaintenance(): boolean {
  const [maintenance, setMaintenance] = useState(false);
  useEffect(() => {
    const onMaintenance = () => setMaintenance(true);
    window.addEventListener(MAINTENANCE_EVENT, onMaintenance);
    return () => window.removeEventListener(MAINTENANCE_EVENT, onMaintenance);
  }, []);
  return maintenance;
}

interface AppShellProps {
  children: ComponentChildren;
}

export function AppShell({ children }: AppShellProps) {
  const { username, logout } = useAuth();
  const community = useCommunity();
  const pathname = usePathname();
  const maintenance = useMaintenance();
  const searchActive =
    community != null &&
    (pathname === `/${community.slug}` ||
      pathname.startsWith(`/${community.slug}/references/`));
  const visualiseActive =
    community != null &&
    (pathname === `/${community.slug}/visualise` ||
      pathname.startsWith(`/${community.slug}/visualise/`));
  const views = community ? enabledViews(community.features) : [];
  // Within a community the brand goes to its root; off one (an unknown slug)
  // it goes to the home page, which lists the communities.
  const brandHref = community ? `/${community.slug}` : "/";
  const resources = community?.externalResources ?? [];
  const trackTab = (name: string) => () =>
    track({ category: "Navigation", action: "Tab Clicked", name });

  // Narrow screens fold the nav and user controls behind a menu button; on wide
  // ones CSS shows them inline whatever this says.
  const [menuOpen, setMenuOpen] = useState(false);
  const menuWrapRef = useRef<HTMLDivElement>(null);
  const menuToggleRef = useRef<HTMLButtonElement>(null);
  const menuId = useId();

  useEffect(() => setMenuOpen(false), [pathname]);

  useDismiss(menuOpen, setMenuOpen, menuWrapRef, menuToggleRef);
  return (
    <SiteFrame>
      <header class="app-header">
        <a href={brandHref} class="app-header__brand">
          {!community?.logo && (
            <span class="app-header__logo-mark" aria-hidden="true">E</span>
          )}
          <span class="app-header__brand-text">
            <span class="app-header__brand-name">Evidence Repository</span>
            {community && (
              <CommunityName
                community={community}
                logoClass="app-header__brand-logo"
                nameClass="app-header__brand-community"
              />
            )}
            {community?.versionLabel && (
              <span class="app-header__brand-version">{community.versionLabel}</span>
            )}
          </span>
        </a>
        <div class="app-header__menu-wrap" ref={menuWrapRef}>
          <button
            type="button"
            class="app-header__menu-toggle"
            aria-expanded={menuOpen ? "true" : "false"}
            aria-controls={menuId}
            onClick={() => setMenuOpen((v) => !v)}
            ref={menuToggleRef}
          >
            Menu
            <MenuIcon size={16} />
          </button>
          <div
            id={menuId}
            class={`app-header__menu${menuOpen ? " is-open" : ""}`}
            // A link to the current path (Search from a query) leaves the
            // pathname unchanged, so the effect above wouldn't close the menu.
            onClick={(e) =>
              (e.target as Element).closest("a") && setMenuOpen(false)
            }
          >
            {(community || FEEDBACK_FORM_URL) && (
              <nav class="app-nav" aria-label="Primary">
                {community && (
                  <>
                    <a
                      class={`app-nav__link${searchActive ? " active" : ""}`}
                      href={`/${community.slug}`}
                      onClick={trackTab("Search")}
                    >
                      Search
                    </a>
                    <VisualiseNavMenu
                      views={views}
                      communitySlug={community.slug}
                      active={visualiseActive}
                      pathname={pathname}
                      onSelect={(kind) => trackTab(VISUALISE_VIEWS[kind].name)()}
                    />
                    {resources.length > 0 && (
                      <ResourcesMenu resources={resources} />
                    )}
                  </>
                )}
                <FeedbackLink />
              </nav>
            )}
            {/* Flat stand-in for the Resources dropdown; CSS shows one or the other. */}
            {resources.length > 0 && (
              <div class="app-header__menu-resources">
                <span class="app-header__menu-label">Resources</span>
                {resources.map((r) => (
                  <NewTabLink
                    key={r.href}
                    class="app-header__menu-resource"
                    href={r.href}
                    icon={<NewTabLinkIcon strokeWidth={1} />}
                    event={{
                      category: "Resources",
                      action: "Link Clicked",
                      name: r.title,
                    }}
                  >
                    {r.title}
                  </NewTabLink>
                ))}
              </div>
            )}
            <div class="app-header__user">
              {username && <span class="app-header__username">{username}</span>}
              <button type="button" class="app-header__signout" onClick={logout}>
                Sign out
              </button>
            </div>
          </div>
        </div>
      </header>
      <main class="app-main">
        {maintenance ? (
          <div class="app-maintenance">
            <h1 class="app-maintenance__title">
              We’re down for scheduled maintenance
            </h1>
            <p class="app-maintenance__text">
              Search and records are temporarily unavailable. This address will
              work again once we’re back, so you can reload it later.
            </p>
            <button
              type="button"
              class="app-maintenance__retry"
              onClick={() => location.reload()}
            >
              Try again
            </button>
          </div>
        ) : (
          children
        )}
      </main>
    </SiteFrame>
  );
}
