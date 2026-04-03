"use client";

import { useState, useTransition } from "react";
import { useRouter, useSearchParams } from "next/navigation";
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
  const [selectedMessage, setSelectedMessage] = useState<ContactMessage | null>(
    null
  );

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
        <div className="flex flex-col sm:flex-row gap-3">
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
          <select
            value={filters.status}
            onChange={(e) => updateFilters("status", e.target.value)}
            className="px-3 py-2.5 border border-slate-200 rounded-lg text-sm bg-white min-w-[130px]"
          >
            <option value="all">All Status</option>
            <option value="new">New</option>
            <option value="read">Read</option>
            <option value="replied">Replied</option>
          </select>
          <button onClick={handleSearch} className="btn-secondary">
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
                  className={`flex items-start gap-4 px-5 py-4 cursor-pointer transition-colors hover:bg-slate-50/70 ${
                    msg.status === "new" ? "bg-blue-50/30" : ""
                  }`}
                >
                  {/* Avatar */}
                  <div className="w-10 h-10 rounded-full bg-gradient-to-br from-violet-500 to-purple-600 flex items-center justify-center text-white text-sm font-bold flex-shrink-0">
                    {msg.name?.charAt(0)?.toUpperCase() || "?"}
                  </div>

                  {/* Content */}
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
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
                      <span className="text-[10px] text-slate-400 flex-shrink-0">
                        {timeAgo(msg.created_at)}
                      </span>
                    </div>
                    <p
                      className={`text-sm mt-0.5 ${
                        msg.status === "new"
                          ? "font-semibold text-slate-800"
                          : "text-slate-600"
                      }`}
                    >
                      {truncate(msg.subject, 60)}
                    </p>
                    <p className="text-xs text-slate-400 mt-0.5 truncate">
                      {truncate(msg.message, 80)}
                    </p>
                    <div className="flex items-center gap-3 mt-1.5 text-xs text-slate-400">
                      <span className="flex items-center gap-1">
                        <Mail className="w-3 h-3" /> {msg.email}
                      </span>
                      <span className="flex items-center gap-1">
                        <Phone className="w-3 h-3" /> {msg.phone}
                      </span>
                    </div>
                  </div>

                  {/* Actions */}
                  <div
                    className="flex items-center gap-1 flex-shrink-0"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      onClick={() => handleDelete(msg.id)}
                      disabled={isPending}
                      className="p-1.5 rounded-lg text-slate-300 hover:bg-red-50 hover:text-red-500 transition-colors"
                      title="Delete"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="flex items-center justify-between px-5 py-3 border-t border-slate-100">
            <p className="text-xs text-slate-400">
              Page {page} of {totalPages}
            </p>
            <div className="flex items-center gap-1">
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
          <div className="bg-white rounded-2xl w-full max-w-lg shadow-2xl animate-scaleIn max-h-[90vh] flex flex-col">
            {/* Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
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
            <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-full bg-gradient-to-br from-violet-500 to-purple-600 flex items-center justify-center text-white font-bold">
                  {selectedMessage.name?.charAt(0)?.toUpperCase()}
                </div>
                <div>
                  <p className="text-sm font-semibold text-slate-900">
                    {selectedMessage.name}
                  </p>
                  <p className="text-xs text-slate-400">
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
            <div className="flex items-center justify-between px-6 py-4 border-t border-slate-100">
              <div className="flex items-center gap-2">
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
                className="btn-danger text-xs py-1.5 px-3"
              >
                <Trash2 className="w-3.5 h-3.5" /> Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
