import { LoginForm } from "./LoginForm";

export const metadata = { title: "Přihlášení – Sklad dílů" };

export default function LoginPage() {
  return (
    <main className="narrow">
      <h1 style={{ marginTop: "2rem" }}>Sklad dílů</h1>
      <LoginForm />
      {process.env.NEXT_PUBLIC_DEMO === "1" && (
        <p className="small muted">
          Ukázková verze: novak / 1111 (skladník), dvorakova / 3333 (nákup), zakaznik / 4444 (zákazník), admin /
          Demo-admin-2026.
        </p>
      )}
    </main>
  );
}
