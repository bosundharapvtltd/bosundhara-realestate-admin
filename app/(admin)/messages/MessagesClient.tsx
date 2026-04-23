"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { createPortal } from "react-dom";
import {
  Search,
  Filter,
  MessageSquare,
  Mail,
  Phone,
  Trash2,
  ChevronLeft,
  ChevronRight,
  Clock,
  CheckCircle2,
  Reply,
  X,
  ChevronDown,
} from "lucide-react";
import toast from "react-hot-toast";
import type { ContactMessage } from "@/lib/types";
import { formatDateTime, getStatusColor, timeAgo, truncate } from "@/lib/utils";
import { updateMessageStatus, deleteMessage } from "@/app/actions/messages";

interface MessagesClientProps {
  messages: ContactMessage[];
  total: number;
  page: number;
  totalPages: number;
  filters: { status: string; search: string };
}

const statusOptions = [
  { value: "all", label: "All Status" },
  { value: "new", label: "New" },
  { value: "read", label: "Read" },
  { value: "replied", label: "Replied" },
] as const;

export default function MessagesClient({
  messages,
  total,
  page,
  totalPages,
  filters,
}: MessagesClientProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [isPending, startTransition] = useTransition();
  const [search, setSearch] = useState(filters.search);
  const [statusMenuOpen, setStatusMenuOpen] = useState(false);
  const [statusMenuPosition, setStatusMenuPosition] = useState<{
    top: number;
    left: number;
    width: number;
  } | null>(null);
  const [selectedMessage, setSelectedMessage] = useState<ContactMessage | null>(
    null
  );
  const statusButtonRef = useRef<HTMLButtonElement | null>(null);

  const selectedStatusLabel =
    statusOptions.find((option) => option.value === filters.status)?.label ||
    statusOptions[0].label;

  const updateStatusMenuPosition = () => {
    if (!statusButtonRef.current || typeof window === "undefined") return;

    const rect = statusButtonRef.current.getBoundingClientRect();
    const viewportPadding = 16;
    const width = Math.min(
      Math.max(rect.width, 140),
      window.innerWidth - viewportPadding * 2
    );
    const left = Math.min(
      Math.max(rect.left, viewportPadding),
      window.innerWidth - width - viewportPadding
    );

    setStatusMenuPosition({
      top: rect.bottom + 8,
      left,
      width,
    });
  };

  useEffect(() => {
    if (!statusMenuOpen) return;

    updateStatusMenuPosition();

    const handleViewportChange = () => updateStatusMenuPosition();

    window.addEventListener("resize", handleViewportChange);
    window.addEventListener("scroll", handleViewportChange, true);

    return () => {
      window.removeEventListener("resize", handleViewportChange);
      window.removeEventListener("scroll", handleViewportChange, true);
    };
  }, [statusMenuOpen]);

  const updateFilters = (key: string, value: string) => {
    const params = new URLSearchParams(searchParams.toString());
    if (value && value !== "all") {
      params.set(key, value);
    } else {
      params.delete(key);
    }
    params.delete("page");
    router.push(`/messages?${params.toString()}`);
  };

  const handleSearch = () => {
    updateFilters("search", search);
  };

  const handleStatusChange = (
    id: string,
    status: "new" | "read" | "replied"
  ) => {
    startTransition(async () => {
      const result = await updateMessageStatus(id, status);
      if (result.success) {
        toast.success(`Message marked as ${status}`);
        router.refresh();
        if (selectedMessage?.id === id) {
          setSelectedMessage({ ...selectedMessage, status });
        }
      } else {
        toast.error(result.error || "Failed to update");
      }
    });
  };

  const handleDelete = (id: string) => {
    if (!confirm("Delete this message permanently?")) return;
    startTransition(async () => {
      const result = await deleteMessage(id);
      if (result.success) {
        toast.success("Message deleted");
        router.refresh();
        if (selectedMessage?.id === id) {
          setSelectedMessage(null);
        }
      } else {
        toast.error(result.error || "Failed to delete");
      }
    });
  };

  const openMessage = (msg: ContactMessage) => {
    setSelectedMessage(msg);
    if (msg.status === "new") {
      handleStatusChange(msg.id, "read");
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Contact Messages</h1>
        <p className="text-sm text-slate-500 mt-1">
          Messages from your website visitors ({total} total)
        </p>
      </div>

      {/* Filters */}
      <div className="admin-card p-4">
        <div className="flex flex-col gap-3 lg:flex-row">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
            <input
              type="text"
              placeholder="Search by name, email, subject..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && handleSearch()}
              className="w-full pl-10 pr-4 py-2.5 border border-slate-200 rounded-lg text-sm bg-white"
            />
          </div>
          <div className="w-full lg:w-auto lg:min-w-[130px]">
            <button
              ref={statusButtonRef}
              type="button"
              onClick={() => {
                if (statusMenuOpen) {
                  setStatusMenuOpen(false);
                  return;
                }

                updateStatusMenuPosition();
                setStatusMenuOpen(true);
              }}
              className="flex w-full items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-700 transition-colors hover:border-slate-300"
              aria-haspopup="listbox"
              aria-expanded={statusMenuOpen}
            >
              <span>{selectedStatusLabel}</span>
              <ChevronDown
                className={`h-4 w-4 text-slate-400 transition-transform ${
                  statusMenuOpen ? "rotate-180" : ""
                }`}
              />
            </button>
          </div>
          <button onClick={handleSearch} className="btn-secondary w-full justify-center lg:w-auto">
            <Filter className="w-4 h-4" /> Filter
          </button>
        </div>
      </div>

      {/* Messages List */}
      <div className="admin-card overflow-hidden">
        {messages.length === 0 ? (
          <div className="text-center py-16 text-slate-400">
            <MessageSquare className="w-16 h-16 mx-auto mb-4 opacity-20" />
            <p className="text-sm font-medium">No messages found</p>
            <p className="text-xs mt-1">Messages from your site will appear here</p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {messages.map((msg) => {
              const statusColor = getStatusColor(msg.status);
              return (
                <div
                  key={msg.id}
                  onClick={() => openMessage(msg)}
                  className={`flex cursor-pointer flex-col gap-3 px-4 py-4 transition-colors hover:bg-slate-50/70 sm:flex-row sm:items-start sm:gap-4 sm:px-5 ${
                    msg.status === "new" ? "bg-blue-50/30" : ""
                  }`}
                >
                  <div className="flex min-w-0 flex-1 items-start gap-3">
                    {/* Avatar */}
                    <div className="w-10 h-10 rounded-full bg-gradient-to-br from-violet-500 to-purple-600 flex items-center justify-center text-white text-sm font-bold flex-shrink-0">
                      {msg.name?.charAt(0)?.toUpperCase() || "?"}
                    </div>

                    {/* Content */}
                    <div className="flex-1 min-w-0">
                      <div className="flex flex-col gap-1.5 sm:flex-row sm:items-start sm:justify-between">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2 min-w-0">
                            <p
                              className={`text-sm truncate ${
                                msg.status === "new"
                                  ? "font-bold text-slate-900"
                                  : "font-medium text-slate-700"
                              }`}
                            >
                              {msg.name}
                            </p>
                            <span
                              className={`badge ${statusColor.bg} ${statusColor.text} flex-shrink-0`}
                            >
                              <span
                                className={`w-1.5 h-1.5 rounded-full ${statusColor.dot}`}
                              />
                              {msg.status}
                            </span>
                          </div>
                          <p
                            className={`mt-1 text-sm ${
                              msg.status === "new"
                                ? "font-semibold text-slate-800"
                                : "text-slate-600"
                            }`}
                          >
                            {truncate(msg.subject, 60)}
                          </p>
                        </div>
                        <span className="text-[10px] text-slate-400 flex-shrink-0 sm:pt-0.5">
                          {timeAgo(msg.created_at)}
                        </span>
                      </div>
                      <p className="text-xs text-slate-400 mt-1 line-clamp-2 sm:line-clamp-1">
                        {truncate(msg.message, 80)}
                      </p>
                      <div className="mt-2 flex flex-col gap-1.5 text-xs text-slate-400 sm:flex-row sm:flex-wrap sm:items-center sm:gap-3">
                        <span className="flex min-w-0 items-start gap-1">
                          <Mail className="w-3 h-3 mt-0.5 flex-shrink-0" />
                          <span className="break-all">{msg.email}</span>
                        </span>
                        {msg.phone && (
                          <span className="flex items-start gap-1">
                            <Phone className="w-3 h-3 mt-0.5 flex-shrink-0" />
                            <span>{msg.phone}</span>
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Actions */}
                  <div
                    className="flex items-center justify-end gap-1 flex-shrink-0 sm:pt-1"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      onClick={() => handleDelete(msg.id)}
                      disabled={isPending}
                      className="inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium text-slate-400 hover:bg-red-50 hover:text-red-500 transition-colors sm:px-1.5 sm:py-1.5"
                      title="Delete"
                    >
                      <Trash2 className="w-4 h-4" />
                      <span className="sm:hidden">Delete</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="flex flex-col gap-3 px-4 py-3 border-t border-slate-100 sm:flex-row sm:items-center sm:justify-between sm:px-5">
            <p className="text-xs text-slate-400 text-center sm:text-left">
              Page {page} of {totalPages}
            </p>
            <div className="flex items-center justify-center gap-1 sm:justify-end">
              <button
                onClick={() => {
                  const params = new URLSearchParams(searchParams.toString());
                  params.set("page", String(Math.max(1, page - 1)));
                  router.push(`/messages?${params.toString()}`);
                }}
                disabled={page <= 1}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 disabled:opacity-30"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="px-3 py-1 text-sm font-medium text-slate-600">
                {page}
              </span>
              <button
                onClick={() => {
                  const params = new URLSearchParams(searchParams.toString());
                  params.set("page", String(Math.min(totalPages, page + 1)));
                  router.push(`/messages?${params.toString()}`);
                }}
                disabled={page >= totalPages}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 disabled:opacity-30"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Message Detail Modal */}
      {selectedMessage && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div className="bg-white rounded-2xl w-full max-w-lg shadow-2xl animate-scaleIn max-h-[92vh] flex flex-col">
            {/* Header */}
            <div className="flex items-start justify-between gap-3 px-4 py-4 border-b border-slate-100 sm:px-6">
              <div>
                <h3 className="text-lg font-semibold text-slate-900">
                  Message Detail
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  {formatDateTime(selectedMessage.created_at)}
                </p>
              </div>
              <button
                onClick={() => setSelectedMessage(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Content */}
            <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4 sm:px-6">
              <div className="flex items-start gap-3">
                <div className="w-12 h-12 rounded-full bg-gradient-to-br from-violet-500 to-purple-600 flex items-center justify-center text-white font-bold">
                  {selectedMessage.name?.charAt(0)?.toUpperCase()}
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900">
                    {selectedMessage.name}
                  </p>
                  <p className="text-xs text-slate-400 break-all">
                    {selectedMessage.email} • {selectedMessage.phone}
                  </p>
                </div>
              </div>

              <div>
                <h4 className="text-sm font-semibold text-slate-800">
                  {selectedMessage.subject}
                </h4>
                <p className="text-sm text-slate-600 mt-2 leading-relaxed whitespace-pre-line">
                  {selectedMessage.message}
                </p>
              </div>

              {selectedMessage.property_id && (
                <div className="p-3 rounded-lg bg-blue-50 border border-blue-100">
                  <p className="text-xs text-blue-600 font-medium">
                    Related Property ID: {selectedMessage.property_id}
                  </p>
                </div>
              )}
            </div>

            {/* Footer Actions */}
            <div className="flex flex-col gap-3 px-4 py-4 border-t border-slate-100 sm:flex-row sm:items-center sm:justify-between sm:px-6">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  onClick={() =>
                    handleStatusChange(selectedMessage.id, "new")
                  }
                  className={`badge cursor-pointer transition-colors ${
                    selectedMessage.status === "new"
                      ? "bg-blue-100 text-blue-700"
                      : "bg-slate-100 text-slate-500 hover:bg-blue-50 hover:text-blue-600"
                  }`}
                >
                  <Clock className="w-3 h-3" /> New
                </button>
                <button
                  onClick={() =>
                    handleStatusChange(selectedMessage.id, "read")
                  }
                  className={`badge cursor-pointer transition-colors ${
                    selectedMessage.status === "read"
                      ? "bg-slate-200 text-slate-700"
                      : "bg-slate-100 text-slate-500 hover:bg-slate-200"
                  }`}
                >
                  <CheckCircle2 className="w-3 h-3" /> Read
                </button>
                <button
                  onClick={() =>
                    handleStatusChange(selectedMessage.id, "replied")
                  }
                  className={`badge cursor-pointer transition-colors ${
                    selectedMessage.status === "replied"
                      ? "bg-emerald-100 text-emerald-700"
                      : "bg-slate-100 text-slate-500 hover:bg-emerald-50 hover:text-emerald-600"
                  }`}
                >
                  <Reply className="w-3 h-3" /> Replied
                </button>
              </div>
              <button
                onClick={() => handleDelete(selectedMessage.id)}
                disabled={isPending}
                className="btn-danger w-full justify-center text-xs py-2 px-3 sm:w-auto"
              >
                <Trash2 className="w-3.5 h-3.5" /> Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {statusMenuOpen &&
        statusMenuPosition &&
        typeof document !== "undefined" &&
        createPortal(
          <>
            <div
              className="fixed inset-0 z-30"
              onClick={() => setStatusMenuOpen(false)}
            />
            <div
              className="fixed z-40 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg"
              style={{
                top: statusMenuPosition.top,
                left: statusMenuPosition.left,
                width: statusMenuPosition.width,
              }}
              role="listbox"
            >
              {statusOptions.map((option) => {
                const isActive = (filters.status || "all") === option.value;

                return (
                  <button
                    key={option.value}
                    type="button"
                    onClick={() => {
                      setStatusMenuOpen(false);
                      updateFilters("status", option.value);
                    }}
                    className={`flex w-full items-center px-3 py-2.5 text-left text-sm transition-colors ${
                      isActive
                        ? "bg-blue-50 text-blue-700 font-medium"
                        : "text-slate-700 hover:bg-slate-50"
                    }`}
                    role="option"
                    aria-selected={isActive}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>
          </>,
          document.body
        )}
    </div>
  );
}
