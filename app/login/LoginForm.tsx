"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import { loginAction } from "@/app/actions/auth";
import Image from "next/image";
import { Mail, Lock, ArrowRight, AlertCircle } from "lucide-react";

function SubmitButton() {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className="w-full flex items-center justify-center gap-2 py-3.5 px-4 rounded-xl text-sm font-bold text-white bg-[#3752e5] hover:bg-[#2b41b8] focus:outline-none focus:ring-4 focus:ring-[#3752e5]/30 transition-all disabled:opacity-60 disabled:cursor-not-allowed shadow-lg shadow-[#3752e5]/20"
    >
      {pending ? (
        <>
          <svg className="animate-spin h-5 w-5 text-white" viewBox="0 0 24 24" fill="none">
            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/>
            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"/>
          </svg>
          <span>Signing in...</span>
        </>
      ) : (
        <>
          <span>Sign In</span>
          <ArrowRight className="w-4 h-4" />
        </>
      )}
    </button>
  );
}

export default function LoginForm() {
  const [state, formAction] = useActionState(loginAction, null);

  return (
    <div className="flex flex-col lg:flex-row w-full min-h-screen bg-white">

      {/* ── MOBILE / TABLET HERO BANNER (visible below lg) ── */}
      <div className="relative w-full h-48 sm:h-64 md:h-72 overflow-hidden lg:hidden flex-shrink-0">
        <Image
          src="/main.png"
          alt="Bosundhara Real Estate"
          fill
          priority
          sizes="100vw"
          className="object-cover object-center"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-black/30 via-black/50 to-black/70" />
        <div className="relative z-10 flex flex-col items-center justify-end h-full pb-6 px-6 text-center">
          <h1 className="text-2xl sm:text-3xl md:text-4xl font-extrabold text-white leading-tight drop-shadow-lg">
            Manage Your <span className="text-emerald-400">Real Estate</span> Platform.
          </h1>
          <p className="text-xs sm:text-sm text-gray-200 mt-2 max-w-md leading-relaxed">
            Control properties, review submissions, and oversee your platform.
          </p>
        </div>
      </div>

      {/* ── DESKTOP LEFT SIDE: main.png background image (hidden below lg) ── */}
      <div className="hidden lg:flex lg:w-1/2 lg:flex-none relative min-h-screen overflow-hidden flex-col justify-end m-0 p-0">
        <Image
          src="/main.png"
          alt="Bosundhara Real Estate"
          fill
          priority
          sizes="50vw"
          className="object-cover object-center scale-[1.15]"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/25 to-transparent" />

        {/* Text over image */}
        <div className="relative z-10 p-12 md:p-16 mb-6">
          <h1 className="text-5xl lg:text-6xl font-extrabold text-white leading-tight mb-4 drop-shadow-lg">
            Manage Your <br />
            <span className="text-emerald-400">Real Estate</span>
            <br />Platform.
          </h1>
          <p className="text-lg text-gray-200 max-w-lg leading-relaxed">
            Control properties, review submissions, manage messages, and oversee your entire platform from one central hub.
          </p>
        </div>
      </div>

      {/* ── RIGHT SIDE / MAIN AREA: Login form ── */}
      <div className="w-full lg:w-1/2 flex flex-1 items-center justify-center px-5 py-8 sm:px-8 sm:py-10 md:px-12 md:py-12 lg:p-16 bg-white overflow-y-auto lg:h-screen">
        <div className="w-full max-w-[420px]">

          {/* Logo + Heading */}
          <div className="mb-6 sm:mb-8 text-center flex flex-col items-center">
            <Image
              src="/bosundhara_logo_SVG.svg"
              alt="Bosundhara Logo"
              width={220}
              height={64}
              className="mb-3 sm:mb-4 hover:scale-105 transition-transform h-10 sm:h-12 md:h-14 object-contain"
              priority
            />
            <h2 className="text-xl sm:text-2xl md:text-[26px] font-extrabold text-gray-900 tracking-tight">
              Welcome, Bosundhara Pvt. Ltd.
            </h2>
            <p className="text-xs sm:text-sm font-medium text-gray-500 mt-1.5 sm:mt-2">
              Sign in to access the admin panel
            </p>
          </div>

          {/* Error message */}
          {state?.error && (
            <div className="flex items-center gap-2 sm:gap-2.5 p-3 sm:p-3.5 rounded-xl bg-red-50 border border-red-100 text-red-600 text-xs sm:text-sm font-medium mb-5 sm:mb-6">
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
              <span>{state.error}</span>
            </div>
          )}

          {/* Form */}
          <form action={formAction} className="space-y-4 sm:space-y-5">
            {/* Email */}
            <div>
              <label
                htmlFor="adminEmail"
                className="block text-[10px] sm:text-xs font-bold text-gray-700 uppercase tracking-widest mb-1.5 sm:mb-2"
              >
                Email Address
              </label>
              <div className="relative">
                <Mail className="absolute left-3 sm:left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                <input
                  id="adminEmail"
                  type="email"
                  name="email"
                  autoComplete="email"
                  required
                  placeholder="admin@bosundhara.com"
                  className="block w-full pl-10 sm:pl-11 pr-4 py-3 sm:py-3.5 bg-gray-50 border border-gray-200 rounded-xl text-gray-900 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-[#3752e5] focus:bg-white transition-all text-sm font-medium"
                />
              </div>
            </div>

            {/* Password */}
            <div>
              <label
                htmlFor="adminPassword"
                className="block text-[10px] sm:text-xs font-bold text-gray-700 uppercase tracking-widest mb-1.5 sm:mb-2"
              >
                Password
              </label>
              <div className="relative">
                <Lock className="absolute left-3 sm:left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                <input
                  id="adminPassword"
                  type="password"
                  name="password"
                  autoComplete="current-password"
                  required
                  placeholder="••••••••"
                  className="block w-full pl-10 sm:pl-11 pr-4 py-3 sm:py-3.5 bg-gray-50 border border-gray-200 rounded-xl text-gray-900 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-[#3752e5] focus:bg-white transition-all text-sm font-medium"
                />
              </div>
            </div>

            {/* Submit */}
            <div className="pt-1">
              <SubmitButton />
            </div>
          </form>

          {/* Footer note */}
          <div className="mt-6 sm:mt-8 text-center border-t border-gray-100 pt-5 sm:pt-6">
            <p className="text-[10px] sm:text-xs font-semibold text-gray-400">
              Protected admin area. Unauthorized access is prohibited.
            </p>
          </div>

          {/* Copyright */}
          <p className="text-center text-[10px] sm:text-xs text-gray-500 mt-4 sm:mt-6 pb-4 sm:pb-0">
            © {new Date().getFullYear()} Bosundhara Pvt. Ltd. All rights reserved.
          </p>
        </div>
      </div>
    </div>
  );
}
