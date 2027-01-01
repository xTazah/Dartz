"use client";

import { User } from "@/app/utils/types";
import PlayerService, {
  getApiErrorMessage,
  getApiErrorStatus,
} from "@/app/services/backend/playerService";
import Link from "next/link";
import { takeReturnPath } from "@/app/utils/returnPath";
import { toast } from "sonner";
import React, { useContext, useEffect, useRef, useState } from "react";
import { UserContext } from "@/app/components/userProvider/userProvider";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import Image from "next/image";
import DartColorPicker from "../settings/DartColorPicker";
import ThemeSwitcher from "../themeSwitcher/themeSwitcher";
import { ArrowLeftIcon, VideoCameraIcon } from "@heroicons/react/24/solid";
import { DEFAULT_DART_DESIGN, toDartFields } from "@/app/utils/dartDesign";

type Mode = "login" | "signup";

const MIN_PASSWORD = 8;

/** Maps a failed auth request to a message the user can act on. */
function authErrorMessage(err: unknown, fallback: string): string {
  const status = getApiErrorStatus(err);
  if (status === undefined) {
    return "Could not reach the server. Check your connection and try again.";
  }
  if (status === 429) {
    return "Too many attempts. Please wait a moment and try again.";
  }
  return getApiErrorMessage(err, fallback);
}

export const LoginPage = () => {
  const [mode, setMode] = useState<Mode>("login");
  const tabRefs = useRef<Record<Mode, HTMLButtonElement | null>>({
    login: null,
    signup: null,
  });

  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isLoginLoading, setIsLoginLoading] = useState(false);

  const [signupUsername, setSignupUsername] = useState("");
  const [signupPassword, setSignupPassword] = useState("");
  const [signupError, setSignupError] = useState<string | null>(null);
  const [isSignupLoading, setIsSignupLoading] = useState(false);

  // Multi-step signup state
  const [signupStep, setSignupStep] = useState(1); // 1 = credentials, 2 = dart design
  const [signupDart, setSignupDart] = useState(DEFAULT_DART_DESIGN);

  const router = useRouter();
  const context = useContext(UserContext);

  // The dashboard is where a successful login goes; have it ready by then.
  useEffect(() => {
    router.prefetch("/");
  }, [router]);

  const selectMode = (next: Mode, focus = false) => {
    setMode(next);
    setSignupStep(1);
    if (focus) tabRefs.current[next]?.focus();
  };

  const onTabKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      e.preventDefault();
      selectMode(mode === "login" ? "signup" : "login", true);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username.trim() || !password) {
      setError("Enter your username and password.");
      return;
    }
    const service = new PlayerService();
    setIsLoginLoading(true);
    try {
      const response = await service.login({ username, password });

      if (response.status === 200) {
        const userData: User = response.data as unknown as User;
        context?.setUser(userData);
        router.push(takeReturnPath());
      }
    } catch (err) {
      const message = authErrorMessage(err, "Invalid username or password.");
      setError(message);
    } finally {
      setIsLoginLoading(false);
    }
  };

  const handleSignupStep1 = (e: React.FormEvent) => {
    e.preventDefault();
    if (!signupUsername.trim() || !signupPassword.trim()) {
      setSignupError("Please fill in all fields");
      return;
    }
    if (signupPassword.length < MIN_PASSWORD) {
      setSignupError(`Password must be at least ${MIN_PASSWORD} characters`);
      return;
    }
    setSignupStep(2);
    setSignupError(null);
  };

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    const service = new PlayerService();
    setIsSignupLoading(true);
    try {
      const payload = {
        username: signupUsername,
        password: signupPassword,
        ...toDartFields(signupDart),
      };
      const response = await service.signup(payload);

      if (response.status === 200) {
        toast("Account created successfully!");
        const userData: User = response.data as unknown as User;
        context?.setUser(userData);
        router.push(takeReturnPath());
      }
    } catch (err) {
      const message = authErrorMessage(err, "Failed to create account.");
      setSignupError(message);
      // Validation problems (e.g. "Username already exists") belong to step 1.
      const status = getApiErrorStatus(err);
      if (status === 400 || status === 409) setSignupStep(1);
    } finally {
      setIsSignupLoading(false);
    }
  };

  const tabClass = (active: boolean) =>
    `px-4 py-2 rounded-md text-sm font-medium transition-colors [@media(pointer:coarse)]:min-h-11 ${
      active
        ? "bg-[var(--component-background-hover)] text-[rgb(var(--foreground-rgb))] shadow"
        : "text-[var(--font-color-muted)] hover:text-[rgb(var(--foreground-rgb))]"
    }`;

  return (
    <div className="relative flex items-center justify-center min-h-screen p-4 bg-[var(--background)]">
      <div className="absolute top-3 right-3">
        <ThemeSwitcher />
      </div>
      <div className="w-full max-w-[400px] p-6 flex flex-col items-center justify-center shadow-lg rounded-2xl bg-[var(--component-background)] text-[var(--font-color)]">
        <Image
          src="/images/dartz-logo.svg"
          width={200}
          height={100}
          alt="Dartz"
          priority
          className="dz-logo"
        />

        <div
          role="tablist"
          aria-label="Account"
          className="flex justify-center gap-1 mt-4 mb-2 p-1 rounded-lg bg-[var(--background)]"
          onKeyDown={onTabKeyDown}
        >
          {(["login", "signup"] as const).map((m) => (
            <button
              key={m}
              ref={(el) => {
                tabRefs.current[m] = el;
              }}
              type="button"
              role="tab"
              id={`tab-${m}`}
              aria-selected={mode === m}
              aria-controls={`panel-${m}`}
              tabIndex={mode === m ? 0 : -1}
              className={tabClass(mode === m)}
              onClick={() => selectMode(m)}
            >
              {m === "login" ? "Login" : "Sign-Up"}
            </button>
          ))}
        </div>

        <div className="w-full" role="tabpanel" id={`panel-${mode}`} aria-labelledby={`tab-${mode}`}>
          {mode === "login" ? (
            <form onSubmit={handleLogin} noValidate>
              <div className="mt-4 flex flex-col gap-4">
                <div>
                  <label htmlFor="login-username" className="block mb-1 text-sm">
                    Username
                  </label>
                  <input
                    id="login-username"
                    type="text"
                    name="username"
                    autoComplete="username"
                    autoCapitalize="off"
                    spellCheck={false}
                    value={username}
                    onChange={(e) => {
                      setUsername(e.target.value);
                      setError(null);
                    }}
                    className="dz-input"
                  />
                </div>
                <div>
                  <label htmlFor="login-password" className="block mb-1 text-sm">
                    Password
                  </label>
                  <input
                    id="login-password"
                    type="password"
                    name="password"
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      setError(null);
                    }}
                    className="dz-input"
                  />
                </div>
              </div>
              {error && (
                <p role="alert" className="text-[var(--danger)] text-sm mt-2">
                  {error}
                </p>
              )}
              <Button
                type="submit"
                size="lg"
                className="mt-4 w-full"
                loading={isLoginLoading}
              >
                Login
              </Button>
            </form>
          ) : signupStep === 1 ? (
            <form onSubmit={handleSignupStep1} noValidate>
              <div className="mt-4 flex flex-col gap-4">
                <div>
                  <label htmlFor="signup-username" className="block mb-1 text-sm">
                    Username
                  </label>
                  <input
                    id="signup-username"
                    type="text"
                    name="username"
                    autoComplete="username"
                    autoCapitalize="off"
                    spellCheck={false}
                    maxLength={32}
                    value={signupUsername}
                    onChange={(e) => {
                      setSignupUsername(e.target.value);
                      setSignupError(null);
                    }}
                    className="dz-input"
                  />
                </div>
                <div>
                  <label htmlFor="signup-password" className="block mb-1 text-sm">
                    Password
                  </label>
                  <input
                    id="signup-password"
                    type="password"
                    name="new-password"
                    autoComplete="new-password"
                    maxLength={128}
                    aria-describedby="signup-password-hint"
                    value={signupPassword}
                    onChange={(e) => {
                      setSignupPassword(e.target.value);
                      setSignupError(null);
                    }}
                    className="dz-input"
                  />
                  <p id="signup-password-hint" className="mt-1 text-xs text-[var(--font-color-muted)]">
                    At least {MIN_PASSWORD} characters.
                  </p>
                </div>
              </div>
              {signupError && (
                <p role="alert" className="text-[var(--danger)] text-sm mt-2">
                  {signupError}
                </p>
              )}
              <Button
                type="submit"
                size="lg"
                className="mt-4 w-full"
              >
                Next: Design Your Darts
              </Button>
            </form>
          ) : (
            <form onSubmit={handleSignup}>
              <div className="mt-4">
                <button
                  type="button"
                  className="flex items-center gap-2 text-sm text-[var(--font-color-muted)] hover:text-[rgb(var(--foreground-rgb))] mb-4 transition-colors [@media(pointer:coarse)]:min-h-11"
                  onClick={() => setSignupStep(1)}
                >
                  <ArrowLeftIcon className="w-4 h-4" aria-hidden="true" />
                  Back to credentials
                </button>

                <DartColorPicker
                  design={signupDart}
                  onChange={setSignupDart}
                  showInfo={true}
                />
              </div>
              {signupError && (
                <p role="alert" className="text-[var(--danger)] text-sm mt-2">
                  {signupError}
                </p>
              )}
              <Button
                type="submit"
                size="lg"
                className="mt-4 w-full"
                loading={isSignupLoading}
              >
                Create Account
              </Button>
            </form>
          )}
        </div>

        <Link
          href="/camera"
          className="mt-4 inline-flex min-h-[44px] items-center gap-2 text-sm text-[var(--font-color-muted)] hover:text-[var(--font-color)]"
        >
          <VideoCameraIcon className="size-5" aria-hidden="true" />
          <span>
            Just the camera for a game? <span className="underline">No account needed</span>
          </span>
        </Link>
      </div>
    </div>
  );
};
