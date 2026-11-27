"use client";

import { useState } from "react";
import {
  BookOpen,
  Briefcase,
  Calendar,
  FileText,
  Lock,
  MessageSquareText,
  PlusCircle,
  Share2,
} from "lucide-react";
import Delete from "@/components/Delete";
import ShareLinkModel from "@/components/ShareLink";
import LikeButton from "@/components/LikeButton";
import { PendingLink } from "@/components/PendingLink";

interface Upload {
  id: string;
  name: string;
  description?: string | null;
  timeStarted?: Date | string | null;
  private: boolean;
  isDeleted?: boolean | null;
  likedBy?: string[];
}

interface Game {
  id: string;
  topic: string;
  timeStarted?: Date | string | null;
}

interface RoomsDisplayProps {
  shares: Upload[];
  uploads: Upload[];
  games: Game[];
  platformlink: string;
  userId: string;
}

const formatDate = (date?: Date | string | null) => {
  if (!date) return "Recent";
  const parsed = new Date(date);
  if (Number.isNaN(parsed.getTime())) return "Recent";
  return parsed.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
};

export default function RoomsDisplay({
  shares,
  uploads,
  platformlink,
  userId,
}: RoomsDisplayProps) {
  const [showPublic, setShowPublic] = useState(true);

  return (
    <div className="space-y-6">
      {/* Toolbar matching Classrooms & Header styling */}
      <div className="flex flex-col gap-4 rounded-xl border border-gray-200 bg-white p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between sm:px-5">
        <div>
          <h2 className="text-xl font-bold text-gray-900">
            Classrooms Created by Me
          </h2>
          <p className="mt-0.5 text-xs text-gray-500">
            {showPublic
              ? "Public classrooms shared with the community"
              : "Personal workspaces visible only to you"}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Public / Private segmented toggle */}
          <div
            className="inline-flex items-center gap-1 rounded-lg border border-gray-200 bg-gray-50 p-1"
            role="tablist"
            aria-label="Classroom visibility"
          >
            <button
              type="button"
              role="tab"
              aria-selected={showPublic}
              onClick={() => setShowPublic(true)}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-all ${
                showPublic
                  ? "bg-blue-600 text-white shadow-sm"
                  : "text-gray-600 hover:text-gray-900"
              }`}
            >
              Public
              <span
                className={`rounded-full px-1.5 py-0.5 text-[11px] font-semibold leading-none ${
                  showPublic
                    ? "bg-blue-500 text-white"
                    : "bg-gray-200 text-gray-700"
                }`}
              >
                {shares.length}
              </span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={!showPublic}
              onClick={() => setShowPublic(false)}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-all ${
                !showPublic
                  ? "bg-blue-600 text-white shadow-sm"
                  : "text-gray-600 hover:text-gray-900"
              }`}
            >
              Private
              <span
                className={`rounded-full px-1.5 py-0.5 text-[11px] font-semibold leading-none ${
                  !showPublic
                    ? "bg-blue-500 text-white"
                    : "bg-gray-200 text-gray-700"
                }`}
              >
                {uploads.length}
              </span>
            </button>
          </div>

          <PendingLink
            href={`/chat/undefined`}
            loadingLabel="New"
            className="inline-flex items-center gap-1.5 rounded-lg border border-blue-600 bg-white px-3.5 py-2 text-sm font-semibold text-blue-600 transition-colors hover:bg-blue-700 hover:text-white"
          >
            <PlusCircle className="h-4 w-4" aria-hidden="true" />
            New Workspace
          </PendingLink>
        </div>
      </div>

      {/* Classroom Cards Feed matching FeedPage ArticleCard */}
      {showPublic ? (
        !shares.length ? (
          <div className="rounded-xl border border-gray-200 bg-white px-6 py-14 text-center shadow-sm">
            <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-blue-50 text-blue-400">
              <Share2 className="h-7 w-7" aria-hidden="true" />
            </div>
            <p className="text-lg font-semibold text-gray-800">
              No public classrooms yet
            </p>
            <p className="mt-1 text-sm text-gray-500">
              Create and share your first classroom from the Classrooms feed.
            </p>
            <PendingLink
              href="/"
              loadingLabel="Opening"
              className="mt-5 inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-blue-700"
            >
              <BookOpen className="h-4 w-4" aria-hidden="true" />
              Go to Classrooms
            </PendingLink>
          </div>
        ) : (
          <div className="space-y-5">
            {shares.map((share) => (
              <article
                key={share.id}
                className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-md transition-all duration-200 hover:shadow-lg"
              >
                <div className="p-5 sm:p-6">
                  {/* Top Row: Badge + Actions */}
                  <div className="mb-3 flex items-center justify-between gap-3">
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-700">
                      <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
                      Public Classroom
                    </span>
                    <div className="flex items-center gap-1">
                      <ShareLinkModel link={`${platformlink}${share.id}`} />
                      <Delete upload={share.id} />
                    </div>
                  </div>

                  {/* Clickable Title */}
                  <PendingLink
                    href={`/chat/${share.id}`}
                    className="group block"
                  >
                    <h3
                      className="line-clamp-2 break-words text-xl font-bold text-gray-900 transition-colors group-hover:text-blue-600"
                      title={share.name}
                    >
                      {share.name}
                    </h3>
                  </PendingLink>

                  {/* Metadata Strip matching FeedPage */}
                  <div className="my-4 grid grid-cols-2 gap-4 border-y border-gray-200 py-3.5 sm:grid-cols-3">
                    <div className="flex items-center gap-2 text-gray-600">
                      <Calendar
                        className="h-4 w-4 shrink-0 text-blue-500"
                        aria-hidden="true"
                      />
                      <div>
                        <p className="text-xs text-gray-500">Created</p>
                        <p className="text-sm font-medium text-gray-800">
                          {formatDate(share.timeStarted)}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 text-gray-600">
                      <FileText
                        className="h-4 w-4 shrink-0 text-blue-500"
                        aria-hidden="true"
                      />
                      <div>
                        <p className="text-xs text-gray-500">Type</p>
                        <p className="text-sm font-medium text-gray-800">
                          Classroom
                        </p>
                      </div>
                    </div>

                    <LikeButton
                      uploadId={share.id}
                      initialLiked={share.likedBy?.includes(userId) || false}
                      initialLikeCount={share.likedBy?.length || 0}
                      userId={userId}
                    />
                  </div>

                  {/* Description Preview */}
                  {share.description && (
                    <p className="mb-4 line-clamp-2 break-words text-sm leading-relaxed text-gray-600">
                      {share.description}
                    </p>
                  )}

                  {/* Primary CTA matching FeedPage */}
                  <PendingLink
                    href={`/chat/${share.id}`}
                    loadingLabel="Opening"
                    className="flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-blue-700"
                  >
                    <MessageSquareText className="h-4 w-4" aria-hidden="true" />
                    Start Chat
                  </PendingLink>
                </div>
              </article>
            ))}
          </div>
        )
      ) : !uploads.length ? (
        <div className="rounded-xl border border-gray-200 bg-white px-6 py-14 text-center shadow-sm">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-blue-50 text-blue-400">
            <Briefcase className="h-7 w-7" aria-hidden="true" />
          </div>
          <p className="text-lg font-semibold text-gray-800">
            No private workspaces yet
          </p>
          <p className="mt-1 text-sm text-gray-500">
            Create a private workspace to upload PDFs or URLs just for yourself.
          </p>
          <PendingLink
            href={`/chat/undefined`}
            loadingLabel="Creating"
            className="mt-5 inline-flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-blue-700"
          >
            <PlusCircle className="h-4 w-4" aria-hidden="true" />
            Create Private Workspace
          </PendingLink>
        </div>
      ) : (
        <div className="space-y-5">
          {uploads.map((upload) => (
            <article
              key={upload.id}
              className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-md transition-all duration-200 hover:shadow-lg"
            >
              <div className="p-5 sm:p-6">
                {/* Top Row: Badge + Delete */}
                <div className="mb-3 flex items-center justify-between gap-3">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-gray-200 bg-gray-100 px-2.5 py-1 text-xs font-semibold text-gray-700">
                    <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                    Private Workspace
                  </span>
                  <Delete upload={upload.id} />
                </div>

                {/* Clickable Title */}
                <PendingLink
                  href={`/chat/${upload.id}`}
                  className="group block"
                >
                  <h3
                    className="line-clamp-2 break-words text-xl font-bold text-gray-900 transition-colors group-hover:text-blue-600"
                    title={upload.name}
                  >
                    {upload.name}
                  </h3>
                </PendingLink>

                {/* Metadata Strip */}
                <div className="my-4 grid grid-cols-2 gap-4 border-y border-gray-200 py-3.5">
                  <div className="flex items-center gap-2 text-gray-600">
                    <Calendar
                      className="h-4 w-4 shrink-0 text-blue-500"
                      aria-hidden="true"
                    />
                    <div>
                      <p className="text-xs text-gray-500">Created</p>
                      <p className="text-sm font-medium text-gray-800">
                        {formatDate(upload.timeStarted)}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 text-gray-600">
                    <Briefcase
                      className="h-4 w-4 shrink-0 text-blue-500"
                      aria-hidden="true"
                    />
                    <div>
                      <p className="text-xs text-gray-500">Access</p>
                      <p className="text-sm font-medium text-gray-800">
                        Only you
                      </p>
                    </div>
                  </div>
                </div>

                {upload.description && (
                  <p className="mb-4 line-clamp-2 break-words text-sm leading-relaxed text-gray-600">
                    {upload.description}
                  </p>
                )}

                <PendingLink
                  href={`/chat/${upload.id}`}
                  loadingLabel="Opening"
                  className="flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-blue-700"
                >
                  <MessageSquareText className="h-4 w-4" aria-hidden="true" />
                  Open Workspace
                </PendingLink>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
