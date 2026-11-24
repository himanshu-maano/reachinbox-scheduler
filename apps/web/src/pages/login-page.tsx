export function LoginPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-white p-6">
      <section className="w-full max-w-[496px] rounded-md border border-slate-200 bg-white px-10 py-10 shadow-sm">
        <h1 className="mb-5 text-center text-3xl font-semibold tracking-tight">Login</h1>
        <a
          className="flex w-full items-center justify-center gap-3 rounded-lg bg-emerald-50 py-3 text-sm text-slate-700 transition hover:bg-emerald-100"
          href="/api/auth/google"
        >
          <span className="font-bold text-red-500">G</span> Login with Google
        </a>
        <div className="my-5 flex items-center gap-3 text-[11px] text-slate-300 before:h-px before:flex-1 before:bg-slate-200 after:h-px after:flex-1 after:bg-slate-200">
          or sign up through email
        </div>
        <input
          disabled
          className="mb-2 w-full rounded-lg bg-slate-50 px-4 py-3 text-sm placeholder:text-slate-400"
          placeholder="Email ID"
        />
        <input
          disabled
          type="password"
          className="w-full rounded-lg bg-slate-50 px-4 py-3 text-sm placeholder:text-slate-400"
          placeholder="Password"
        />
        <a
          className="mt-5 flex w-full items-center justify-center rounded-lg bg-emerald-500 py-3 text-sm text-white hover:bg-emerald-600"
          href="/api/auth/google"
        >
          Login
        </a>
        <p className="mt-4 text-center text-xs text-slate-400">
          Authentication uses Google OAuth for this assessment.
        </p>
      </section>
    </main>
  );
}
