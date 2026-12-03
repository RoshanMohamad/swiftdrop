import { useState } from "react";
import { Link } from "react-router-dom";
import { useSession } from "../../features/auth/session.js";
import {
  ApiError,
  checkSession,
  errorMessage,
  resendVerification,
} from "../../features/auth/client.js";
import { Icon, type IconName } from "./Icon.js";
import { initials } from "./Profile.js";

type Role = "CUSTOMER" | "MERCHANT" | "COURIER" | "DISPATCHER" | "ADMIN";
interface Tile {
  to: string;
  title: string;
  icon: IconName;
  desc: string;
}
interface TileGroup {
  title: string;
  tiles: Tile[];
}
interface RoleCopy {
  lead: string;
  cta?: { to: string; label: string; icon: IconName };
  groups: TileGroup[];
}

const ROLE_COPY: Partial<Record<Role, RoleCopy>> = {
  CUSTOMER: {
    lead: "Send something new, or check on a parcel that’s already on its way.",
    cta: { to: "/parcels/new", label: "Book a delivery", icon: "plus" },
    groups: [
      {
        title: "Deliveries",
        tiles: [
          {
            to: "/parcels/new",
            title: "Book a delivery",
            icon: "box",
            desc: "Create a new delivery request in a few steps.",
          },
          {
            to: "/parcels",
            title: "Booking history",
            icon: "list",
            desc: "View and track all your deliveries.",
          },
        ],
      },
    ],
  },
  MERCHANT: {
    lead: "Keep orders moving and your store’s integration healthy.",
    cta: { to: "/merchant/orders", label: "View orders", icon: "box" },
    groups: [
      {
        title: "Orders",
        tiles: [
          {
            to: "/merchant/orders",
            title: "Orders",
            icon: "box",
            desc: "Review and track your merchant orders.",
          },
        ],
      },
      {
        title: "Integration",
        tiles: [
          {
            to: "/merchant/clients",
            title: "API clients",
            icon: "key",
            desc: "Create and rotate API credentials.",
          },
          {
            to: "/merchant/webhook",
            title: "Webhook settings",
            icon: "webhook",
            desc: "Set your endpoint and signing secret.",
          },
          {
            to: "/merchant/webhook-deliveries",
            title: "Webhook delivery history",
            icon: "link",
            desc: "See every delivery attempt and its result.",
          },
        ],
      },
    ],
  },
  ADMIN: {
    lead: "Oversee accounts, pricing and day-to-day delivery operations.",
    cta: { to: "/admin/reports", label: "Open reports", icon: "chart" },
    groups: [
      {
        title: "People",
        tiles: [
          {
            to: "/admin/users",
            title: "Users",
            icon: "users",
            desc: "Manage accounts, roles and access.",
          },
          {
            to: "/admin/merchants",
            title: "Merchant applications",
            icon: "store",
            desc: "Review and approve new merchants.",
          },
        ],
      },
      {
        title: "Network & pricing",
        tiles: [
          {
            to: "/admin/zones",
            title: "Service districts",
            icon: "pin",
            desc: "Manage delivery zones.",
          },
          {
            to: "/admin/pricing",
            title: "Pricing",
            icon: "tag",
            desc: "Edit fees by zone and size.",
          },
        ],
      },
      {
        title: "Operations",
        tiles: [
          {
            to: "/admin/reports",
            title: "Operations reports",
            icon: "chart",
            desc: "Volumes, delivery rates and KPIs.",
          },
          {
            to: "/admin/webhooks",
            title: "Webhook deliveries",
            icon: "link",
            desc: "Monitor and replay failed webhooks.",
          },
        ],
      },
    ],
  },
  DISPATCHER: {
    lead: "Keep an eye on today’s operations.",
    groups: [
      {
        title: "Operations",
        tiles: [
          {
            to: "/admin/reports",
            title: "Operations reports",
            icon: "chart",
            desc: "Volumes, delivery rates and KPIs.",
          },
        ],
      },
    ],
  },
};

function greeting(date = new Date()) {
  const hour = date.getHours();
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

/** Decorative delivery-van scene shown in the dashboard banner. */
function DashArt() {
  return (
    <svg
      className="dash-art"
      viewBox="0 0 480 420"
      aria-hidden="true"
      focusable="false"
    >
      <path
        className="da-hill"
        d="M0 330 C 110 270 250 340 480 280 V420 H0 Z"
      />
      <path
        className="da-hill2"
        d="M0 372 C 140 340 300 392 480 350 V420 H0 Z"
      />
      <g className="da-city">
        <rect x="250" y="150" width="34" height="120" rx="3" />
        <rect x="292" y="190" width="40" height="80" rx="3" />
        <rect x="378" y="130" width="40" height="140" rx="3" />
      </g>
      <path
        className="da-route"
        d="M70 250 C 60 150 180 90 270 110 S 400 150 392 168"
      />
      <circle className="da-dot" cx="392" cy="172" r="7" />
      <path
        className="da-pin"
        d="M118 90c-20 0-34 15-34 33 0 24 34 58 34 58s34-34 34-58c0-18-14-33-34-33Z"
      />
      <circle cx="118" cy="122" r="12" fill="#fff" />
      <ellipse className="da-shadow" cx="300" cy="338" rx="160" ry="14" />
      <path
        className="da-van"
        d="M150 300 V232 q0-14 14-18 l52-14 q10-18 28-18 h120 q24 0 24 24 V300 Z"
      />
      <path className="da-window" d="M226 204 q6-14 20-14 h22 v50 h-58 Z" />
      <rect className="da-stripe" x="150" y="270" width="214" height="8" />
      <rect className="da-logo" x="300" y="222" width="26" height="26" rx="7" />
      <path className="da-logo-arrow" d="M308 242 L318 232 M310 232 h8 v8" />
      <circle className="da-wheel" cx="208" cy="304" r="24" />
      <circle className="da-wheel" cx="336" cy="304" r="24" />
      <circle className="da-hub" cx="208" cy="304" r="10" />
      <circle className="da-hub" cx="336" cy="304" r="10" />
      <polygon className="da-box-f" points="92,310 132,322 132,362 92,350" />
      <polygon className="da-box-s" points="132,322 168,308 168,348 132,362" />
      <polygon className="da-box-t" points="92,310 128,296 168,308 132,322" />
    </svg>
  );
}

export function Account() {
  const { state, clear } = useSession();
  const [pending, setPending] = useState(false);
  const [notice, setNotice] = useState("");
  const [resending, setResending] = useState(false);
  const user = state.user;
  const role = user?.role as Role | undefined;
  const copy = (role && ROLE_COPY[role]) ?? { lead: "", groups: [] };
  const firstName = user?.fullName?.trim().split(/\s+/)[0];
  const today = new Date().toLocaleDateString(undefined, {
    weekday: "long",
    day: "numeric",
    month: "long",
  });

  async function resend() {
    if (!user || resending) return;
    setResending(true);
    try {
      setNotice((await resendVerification(user.email)).message);
    } catch (error) {
      setNotice(errorMessage(error));
    } finally {
      setResending(false);
    }
  }

  async function check() {
    setPending(true);
    setNotice("");
    try {
      await checkSession();
      setNotice("Your session is active.");
    } catch (error) {
      if (error instanceof ApiError && error.problem.status === 401) clear();
      else setNotice(errorMessage(error));
    } finally {
      setPending(false);
    }
  }

  return (
    <section
      className={`account dash dash-${role?.toLowerCase() ?? "guest"}`}
      aria-labelledby="dash-title"
    >
      {/* 1. Banner: who you are, what this space is for, the main next step */}
      <header className="dash-banner">
        <div className="dash-banner-text">
          <span className="eyebrow">{today}</span>
          <h1 id="dash-title">
            {greeting()}
            {firstName ? `, ${firstName}` : ""}.
          </h1>
          {copy.lead && <p className="dash-lead">{copy.lead}</p>}
          {copy.cta && (
            <Link to={copy.cta.to} className="button-link primary dash-cta">
              <Icon name={copy.cta.icon} />
              {copy.cta.label}
            </Link>
          )}
        </div>
        <DashArt />
      </header>

      {/* Only shown when there is something to act on */}
      {user && !user.emailVerified && (
        <div className="dash-notice dash-notice-warn" role="note">
          <Icon name="info" />
          <div className="dash-notice-body">
            <strong>Verify your email address</strong>
            <p>
              Verification confirms you own {user.email}. It doesn’t block
              sign-in or account access.
            </p>
          </div>
          <button
            type="button"
            className="secondary compact"
            disabled={resending}
            onClick={() => void resend()}
          >
            {resending ? "Sending…" : "Resend email"}
          </button>
        </div>
      )}

      <div className="dash-body">
        {/* 2. Main column: tasks, grouped by area */}
        <div className="dash-main">
          {copy.groups.length > 0 ? (
            copy.groups.map((group) => (
              <section
                key={group.title}
                className="dash-group"
                aria-labelledby={`dash-group-${group.title}`}
              >
                <div className="section-head">
                  <h2 id={`dash-group-${group.title}`}>{group.title}</h2>
                  <span className="count-pill">{group.tiles.length}</span>
                </div>
                <nav aria-label={group.title} className="dash-grid">
                  {group.tiles.map((tile) => (
                    <Link
                      key={`${group.title}-${tile.to}`}
                      to={tile.to}
                      className="dash-tile"
                    >
                      <span className="dash-tile-icon">
                        <Icon name={tile.icon} />
                      </span>
                      <span className="dash-tile-text">
                        <strong>{tile.title}</strong>
                        <small>{tile.desc}</small>
                      </span>
                      <span className="dash-tile-go">
                        <Icon name="arrow-right" />
                      </span>
                    </Link>
                  ))}
                </nav>
              </section>
            ))
          ) : (
            <div className="dash-notice">
              <Icon name="info" />
              <div className="dash-notice-body">
                Your role is recognised. Operational and onboarding screens
                arrive in later phases.
              </div>
            </div>
          )}
        </div>

        {/* 3. Side column: identity and account housekeeping */}
        <aside className="dash-side" aria-label="Your account">
          <section className="dash-card dash-profile" aria-label="Your profile">
            <div className="dash-profile-top">
              <div className="dash-avatar" aria-hidden="true">
                {initials(user?.fullName, user?.email)}
                {user?.emailVerified && (
                  <span className="dash-avatar-check">
                    <Icon name="check-circle" />
                  </span>
                )}
              </div>
              <div className="dash-profile-id">
                <strong>{user?.fullName}</strong>
                <span className="role-pill">{user?.role.toLowerCase()}</span>
              </div>
            </div>
            <dl>
              <div>
                <dt>
                  <Icon name="mail" />
                  Email
                </dt>
                <dd>
                  {user?.email}
                  <span
                    className={
                      user?.emailVerified
                        ? "verify-pill verified"
                        : "verify-pill"
                    }
                  >
                    {user?.emailVerified ? "Verified" : "Not verified"}
                  </span>
                </dd>
              </div>
              <div>
                <dt>
                  <Icon name="phone" />
                  Phone
                </dt>
                <dd>{user?.phone || "Not added"}</dd>
              </div>
            </dl>
            <Link
              to="/profile"
              className="button-link secondary dash-card-action"
            >
              <Icon name="user" />
              Edit profile
            </Link>
          </section>

          <section className="dash-card" aria-labelledby="dash-security-title">
            <h2 id="dash-security-title">
              <Icon name="shield" />
              Account &amp; security
            </h2>
            <ul className="dash-links">
              <li>
                <Link to="/settings/security">
                  <span>
                    <strong>Security settings</strong>
                    <small>Password, two-step sign-in and devices</small>
                  </span>
                  <Icon name="arrow-right" />
                </Link>
              </li>
              <li>
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => void check()}
                >
                  <span>
                    <strong>{pending ? "Checking…" : "Check session"}</strong>
                    <small>Confirm this browser is still signed in</small>
                  </span>
                  <Icon name="refresh" />
                </button>
              </li>
            </ul>
            <p role="status" aria-live="polite" className="dash-status">
              {notice}
            </p>
          </section>
        </aside>
      </div>
    </section>
  );
}
