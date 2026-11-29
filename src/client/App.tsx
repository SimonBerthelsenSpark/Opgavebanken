import {
  onAuthStateChanged,
  sendEmailVerification,
  signOut,
  type User,
} from "firebase/auth";
import { useEffect, useState } from "react";
import { auth, firebaseConfigured } from "./firebase";
import { IllustrationsContext, setIllustrationsEnabled } from "./illustrations";
import {
  migratePrivateTasks,
  recordLogin,
  setIllustrationsPref,
  useMyProfile,
} from "./store";
import { WelcomePage } from "./pages/WelcomePage";
import { StudentPage } from "./pages/StudentPage";
import { levelOf } from "../shared/levels";
import { isAdminEmail } from "../shared/admin";
import { AdminPage } from "./pages/AdminPage";
import { BankPage } from "./pages/BankPage";
import { GeneratePage } from "./pages/GeneratePage";
import { LoginPage } from "./pages/LoginPage";
import { ProgressionPage } from "./pages/ProgressionPage";
import { SetDraftPage, SavedSetPage } from "./pages/SetPages";
import { SetsPage } from "./pages/SetsPage";

export function navigate(path: string) {
  if (location.pathname !== path) history.pushState(null, "", path);
  window.dispatchEvent(new PopStateEvent("popstate"));
  window.scrollTo(0, 0);
}

function usePath() {
  const [path, setPath] = useState(location.pathname);
  useEffect(() => {
    const on = () => setPath(location.pathname);
    window.addEventListener("popstate", on);
    return () => window.removeEventListener("popstate", on);
  }, []);
  return path;
}

const TABS = [
  { path: "/", label: "Opgavebank" },
  { path: "/generer", label: "Generér opgaver" },
  { path: "/saet", label: "Gemte sæt" },
  { path: "/progression", label: "Progression" },
];

export function App() {
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const path = usePath();
  useEffect(
    () =>
      onAuthStateChanged(auth, (u) => {
        setUser(u);
        // version 1 kept a private bank per teacher; move it into the shared bank once
        if (u) {
          migratePrivateTasks(u.uid).catch((e) =>
            console.warn("Flytning af opgaver mislykkedes", e),
          );
          recordLogin(u).catch((e) =>
            console.warn("Login kunne ikke registreres", e),
          );
        }
      }),
    [],
  );

  // the student view is public: no login
  if (path.startsWith("/elev/"))
    return <StudentPage token={decodeURIComponent(path.slice(6))} />;
  if (!firebaseConfigured)
    return (
      <main className="page narrow">
        <div className="notice attention">
          Firebase er ikke sat op endnu. Udfyld VITE_FIREBASE_*-værdierne (se
          docs/OPSAETNING.md).
        </div>
      </main>
    );
  if (user === undefined) return <main className="page">Indlæser …</main>;
  if (!user) return <LoginPage />;

  return <Shell user={user} path={path} />;
}

function Shell({ user, path }: { user: User; path: string }) {
  const uid = user.uid;
  const profile = useMyProfile(uid);
  const preferred = profile?.preferredLevel;
  const pictures = profile?.illustrations ?? true;
  setIllustrationsEnabled(pictures);
  const illustrations = {
    on: pictures,
    toggle: () => setIllustrationsPref(uid, !pictures),
  };
  const admin = isAdminEmail(
    user.email,
    import.meta.env.MODE === "e2e" ||
      import.meta.env.VITE_USE_EMULATORS === "1",
  );
  // everyone can see the admin overview; only admins can delete other teachers' tasks
  const tabs = [...TABS, { path: "/admin", label: "Admin" }];
  let page: React.ReactNode;
  let active = "/";
  if (profile === undefined) {
    page = <p className="muted">Indlæser …</p>;
  } else if (!profile?.onboarded || path === "/velkommen") {
    page = (
      <WelcomePage
        uid={uid}
        current={profile?.onboarded ? preferred : undefined}
      />
    );
  } else if (path === "/generer") {
    page = <GeneratePage uid={uid} preferred={preferred} />;
    active = "/generer";
  } else if (path === "/saet/ny") {
    page = <SetDraftPage uid={uid} />;
  } else if (path.startsWith("/saet/")) {
    page = <SavedSetPage uid={uid} id={decodeURIComponent(path.slice(6))} />;
    active = "/saet";
  } else if (path === "/saet") {
    page = <SetsPage uid={uid} />;
    active = "/saet";
  } else if (path === "/progression") {
    page = <ProgressionPage uid={uid} />;
    active = "/progression";
  } else if (path === "/admin") {
    page = <AdminPage uid={uid} admin={admin} />;
    active = "/admin";
  } else
    page = (
      <BankPage
        uid={uid}
        email={user.email}
        admin={admin}
        preferred={preferred}
      />
    );

  return (
    <>
      <header className="topbar">
        <div className="frame topbar-inner">
          <a
            href="/"
            className="wordmark"
            onClick={(e) => {
              e.preventDefault();
              navigate("/");
            }}
          >
            <span className="marking">Opgave</span>banken{" "}
            <small>fra AImforA</small>
          </a>
          <nav className="tabs" aria-label="Hovedmenu">
            {tabs.map((t) => (
              <a
                key={t.path}
                href={t.path}
                aria-current={active === t.path ? "page" : undefined}
                onClick={(e) => {
                  e.preventDefault();
                  navigate(t.path);
                }}
              >
                {t.label}
              </a>
            ))}
          </nav>
          <div className="user">
            <button
              type="button"
              className={`btn ghost sm pic-toggle${pictures ? " on" : ""}`}
              aria-pressed={pictures}
              onClick={illustrations.toggle}
              title={
                pictures
                  ? "Illustrationer er slået til. Klik for at slå dem fra."
                  : "Illustrationer er slået fra. Klik for at slå dem til."
              }
            >
              <svg
                width="16"
                height="16"
                viewBox="0 0 16 16"
                aria-hidden="true"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
              >
                <rect x="1.5" y="2.5" width="13" height="11" rx="2" />
                <circle cx="5.5" cy="6.5" r="1.5" />
                <path d="m2 12 4-4 3 3 2-2 3 3" />
              </svg>
              <span className="pic-label">
                Billeder {pictures ? "til" : "fra"}
              </span>
            </button>
            {preferred && (
              <a
                href="/velkommen"
                className="btn ghost sm"
                title="Skift dit niveau"
                onClick={(e) => {
                  e.preventDefault();
                  navigate("/velkommen");
                }}
              >
                {levelOf(preferred).short}
              </a>
            )}
            <details
              className="account"
              onBlur={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node))
                  e.currentTarget.open = false;
              }}
            >
              <summary aria-label="Konto" title={user.email ?? ""}>
                {(user.email ?? "?").slice(0, 1).toUpperCase()}
              </summary>
              <div className="account-menu">
                <span className="muted small">Logget ind som</span>
                <strong className="account-email">{user.email}</strong>
                <button
                  type="button"
                  className="btn ghost sm"
                  onClick={() => signOut(auth)}
                >
                  Log ud
                </button>
              </div>
            </details>
          </div>
        </div>
      </header>
      <IllustrationsContext.Provider value={illustrations}>
        <main className="page frame">
          {!user.emailVerified &&
            user.providerData.some((p) => p.providerId === "password") && (
              <VerifyNotice user={user} />
            )}
          {page}
        </main>
      </IllustrationsContext.Provider>
    </>
  );
}

function VerifyNotice({ user }: { user: User }) {
  const [sent, setSent] = useState(false);
  return (
    <p className="notice highlight" role="status">
      Bekræft din e-mail ({user.email}) via linket, vi har sendt. Derefter skal
      du logge ud og ind igen.{" "}
      {sent ? (
        "Linket er sendt igen."
      ) : (
        <button
          type="button"
          className="link"
          onClick={() => sendEmailVerification(user).then(() => setSent(true))}
        >
          Send linket igen
        </button>
      )}
    </p>
  );
}
