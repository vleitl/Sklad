import { LoginForm } from "./LoginForm";

export const metadata = { title: "Přihlášení – Sklad dílů" };

export default function LoginPage() {
  return (
    <>
      <header className="login-hero">
        <div className="inner">
          {/* eslint-disable-next-line @next/next/no-img-element -- statické SVG logo, optimalizace obrázku není potřeba */}
          <img
            src="/brand/gerresheimer-logo-white.svg"
            alt="Gerresheimer"
            width={258}
            height={30}
          />
          <h1>
            <small>Konsignační sklad</small>
            Sklad dílů
          </h1>
        </div>
      </header>
      <main className="narrow" style={{ marginTop: "1.5rem" }}>
        <LoginForm />
        {process.env.NEXT_PUBLIC_DEMO === "1" && (
          <p className="small muted">
            Ukázková verze: novak / 1111 (skladník), dvorakova / 3333 (nákup),
            zakaznik / 4444 (zákazník).
          </p>
        )}
      </main>
    </>
  );
}
