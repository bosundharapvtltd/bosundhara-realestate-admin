"use client";

import { useFormState, useFormStatus } from "react-dom";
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
  const [state, formAction] = useFormState(loginAction, null);

  return (
    <div className="flex w-full min-h-screen bg-white">

      {/* ── LEFT SIDE: main.png background image ── */}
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

      {/* ── RIGHT SIDE: Login form ── */}
      <div className="w-full lg:w-1/2 flex items-center justify-center p-8 sm:p-12 lg:p-16 bg-white overflow-y-auto lg:h-screen">
        <div className="w-full max-w-[420px]">

          {/* Logo + Heading */}
          <div className="mb-8 text-center flex flex-col items-center">
            <Image
              src="/bosundhara_logo_SVG.svg"
              alt="Bosundhara Logo"
              width={220}
              height={64}
              className="mb-4 hover:scale-105 transition-transform h-14 object-contain"
              priority
            />
            <h2 className="text-[26px] font-extrabold text-gray-900 tracking-tight">
              Welcome, Bosundhara Pvt. Ltd.
            </h2>
            <p className="text-sm font-medium text-gray-500 mt-2">
              Sign in to access the admin panel
            </p>
          </div>

          {/* Error message */}
          {state?.error && (
            <div className="flex items-center gap-2.5 p-3.5 rounded-xl bg-red-50 border border-red-100 text-red-600 text-sm font-medium mb-6">
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
              <span>{state.error}</span>
            </div>
          )}

          {/* Form */}
          <form action={formAction} className="space-y-5">
            {/* Email */}
            <div>
              <label
                htmlFor="adminEmail"
                className="block text-xs font-bold text-gray-700 uppercase tracking-widest mb-2"
              >
                Email Address
              </label>
              <div className="relative">
                <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                <input
                  id="adminEmail"
                  type="email"
                  name="email"
                  autoComplete="email"
                  required
                  placeholder="admin@bosundhara.com"
                  className="block w-full pl-11 pr-4 py-3.5 bg-gray-50 border border-gray-200 rounded-xl text-gray-900 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-[#3752e5] focus:bg-white transition-all text-sm font-medium"
                />
              </div>
            </div>

            {/* Password */}
            <div>
              <label
                htmlFor="adminPassword"
                className="block text-xs font-bold text-gray-700 uppercase tracking-widest mb-2"
              >
                Password
              </label>
              <div className="relative">
                <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
                <input
                  id="adminPassword"
                  type="password"
                  name="password"
                  autoComplete="current-password"
                  required
                  placeholder="••••••••"
                  className="block w-full pl-11 pr-4 py-3.5 bg-gray-50 border border-gray-200 rounded-xl text-gray-900 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-[#3752e5] focus:bg-white transition-all text-sm font-medium"
                />
              </div>
            </div>

            {/* Submit */}
            <div className="pt-1">
              <SubmitButton />
            </div>
          </form>

          {/* Footer note */}
          <div className="mt-8 text-center border-t border-gray-100 pt-6">
            <p className="text-xs font-semibold text-gray-400">
              Protected admin area. Unauthorized access is prohibited.
            </p>
          </div>

          {/* Copyright */}
          <p className="text-center text-xs text-gray-500 mt-6">
            © {new Date().getFullYear()} Bosundhara Pvt. Ltd. All rights reserved.
          </p>
        </div>
      </div>
    </div>
  );
}
