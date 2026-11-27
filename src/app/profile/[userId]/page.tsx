import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import db from "@/lib/db/db";
import Image from "next/image";
import {
  BookOpen,
  Boxes,
  Calendar,
  FileText,
  MessageSquareText,
  User,
} from "lucide-react";
import { headers } from "next/headers";
import EditableUsername from "@/components/EditableUsername";
import ShareLinkModel from "@/components/ShareLink";
import RoomsDisplay from "@/components/RoomsDisplay";
import LikeButton from "@/components/LikeButton";
import { PendingLink } from "@/components/PendingLink";

type Params = Promise<{ userId: any }>;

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

const Profile = async ({ params }: { params: Params }) => {
  const session = await auth();
  if (!session) redirect("/sign-in");
  const { userId } = await params;

  const headersList = await headers();
  const host = await headersList.get("host");
  const platformlink = `http://${host as string}/chat/`;

  const [, user, privateUploads, games, publicShares] = await Promise.all([
    db.betatesters.findFirst({
      where: { email: session?.user.email },
    }),
    db.user.findFirst({
      where: { id: userId },
    }),
    // Only fetch private uploads for own profile
    session?.user.id === userId
      ? db.upload.findMany({
          where: { userId: session.user.id, private: true, isDeleted: false },
          orderBy: { timeStarted: "desc" },
          take: 50,
        })
      : Promise.resolve([]),
    // Only fetch games for own profile
    session?.user.id === userId
      ? db.game.findMany({
          where: { userId: session.user.id },
          orderBy: { timeStarted: "desc" },
          take: 50,
        })
      : Promise.resolve([]),
    // Always fetch public shares for the profile
    db.upload.findMany({
      where: { userId: userId, private: false, isDeleted: false },
      select: {
        id: true,
        name: true,
        description: true,
        userId: true,
        timeStarted: true,
        likedBy: true,
        private: true,
        isDeleted: true,
        user: {
          select: {
            id: true,
            name: true,
          },
        },
      },
      orderBy: { timeStarted: "desc" },
      take: 50,
    }),
  ]);

  const isOwnProfile = user?.id === session?.user.id;
  const Uploads = privateUploads;
  const sharesForPublicView = publicShares;
  const sharesForOwnProfile = publicShares;

  const totalLikes = publicShares.reduce(
    (sum, share) => sum + (share.likedBy?.length || 0),
    0,
  );

  const joinedLabel = user?.createdAt
    ? new Date(user.createdAt).toLocaleDateString("en-US", {
        month: "short",
        year: "numeric",
      })
    : null;

  // Group quiz history by topic to mirror Chat's TopicQuizChips sidebar
  const quizGroups = Array.from(
    games
      .reduce((map, game) => {
        const key = game.topic || "Untitled Topic";
        const existing = map.get(key) ?? [];
        existing.push(game);
        map.set(key, existing);
        return map;
      }, new Map<string, typeof games>())
      .entries(),
  ).map(([topic, topicGames]) => ({
    topic,
    attempts: [...topicGames].sort(
      (a, b) =>
        new Date(a.timeStarted).getTime() - new Date(b.timeStarted).getTime(),
    ),
  }));

  return (
    <main className="min-h-screen bg-gradient-to-b from-gray-50 to-white pt-20 pb-14 text-gray-900">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
          {/* Left Rail — mirrors Chat's LeftSideBar */}
          <aside className="space-y-6 lg:sticky lg:top-20 lg:col-span-4">
            {user && (
              <section className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-md">
                <div className="border-b border-gray-200 bg-gradient-to-br from-blue-50 to-green-50 p-5">
                  <div className="flex items-center gap-4">
                    <div className="relative flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-full bg-gradient-to-br from-blue-400 to-blue-600 text-xl font-bold text-white ring-4 ring-white shadow-sm">
                      {user.image ? (
                        <Image
                          src={user.image}
                          alt={user.name || "User avatar"}
                          fill
                          className="object-cover"
                        />
                      ) : user.name ? (
                        user.name.charAt(0).toUpperCase()
                      ) : (
                        <User className="h-7 w-7 text-white" />
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      {isOwnProfile ? (
                        <EditableUsername
                          initialUsername={user.name}
                          userId={user.id}
                        />
                      ) : (
                        <h1 className="truncate text-xl font-bold text-gray-900">
                          {user.name || "Anonymous User"}
                        </h1>
                      )}
                      {joinedLabel && (
                        <p className="mt-1 flex items-center gap-1.5 text-xs text-gray-600">
                          <Calendar
                            className="h-3.5 w-3.5 text-blue-500"
                            aria-hidden="true"
                          />
                          Joined {joinedLabel}
                        </p>
                      )}
                    </div>
                  </div>
                </div>

                {/* Compact KPI tiles */}
                <div className="p-4">
                  {isOwnProfile ? (
                    <div className="grid grid-cols-2 gap-2.5">
                      <div className="rounded-lg border border-gray-200 bg-gray-50/70 px-3 py-2.5">
                        <p className="text-[11px] font-medium uppercase tracking-wide text-gray-500">
                          Public
                        </p>
                        <p className="mt-0.5 text-xl font-bold text-blue-600">
                          {sharesForOwnProfile.length}
                        </p>
                      </div>
                      <div className="rounded-lg border border-gray-200 bg-gray-50/70 px-3 py-2.5">
                        <p className="text-[11px] font-medium uppercase tracking-wide text-gray-500">
                          Private
                        </p>
                        <p className="mt-0.5 text-xl font-bold text-blue-600">
                          {Uploads.length}
                        </p>
                      </div>
                      <div className="rounded-lg border border-gray-200 bg-gray-50/70 px-3 py-2.5">
                        <p className="text-[11px] font-medium uppercase tracking-wide text-gray-500">
                          Quizzes
                        </p>
                        <p className="mt-0.5 text-xl font-bold text-green-600">
                          {games.length}
                        </p>
                      </div>
                      <div className="rounded-lg border border-gray-200 bg-gray-50/70 px-3 py-2.5">
                        <p className="text-[11px] font-medium uppercase tracking-wide text-gray-500">
                          Likes
                        </p>
                        <p className="mt-0.5 text-xl font-bold text-gray-800">
                          {totalLikes}
                        </p>
                      </div>
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 gap-2.5">
                      <div className="rounded-lg border border-gray-200 bg-gray-50/70 px-3 py-2.5">
                        <p className="text-[11px] font-medium uppercase tracking-wide text-gray-500">
                          Published
                        </p>
                        <p className="mt-0.5 text-xl font-bold text-blue-600">
                          {sharesForPublicView.length}
                        </p>
                      </div>
                      <div className="rounded-lg border border-gray-200 bg-gray-50/70 px-3 py-2.5">
                        <p className="text-[11px] font-medium uppercase tracking-wide text-gray-500">
                          Total Likes
                        </p>
                        <p className="mt-0.5 text-xl font-bold text-gray-800">
                          {totalLikes}
                        </p>
                      </div>
                    </div>
                  )}
                </div>
              </section>
            )}

            {/* Quiz History Card — mirrors Chat's Quiz Options + TopicQuizChips */}
            {isOwnProfile && user && (
              <section className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-md">
                <div className="flex items-center justify-between border-b border-gray-200 bg-gradient-to-r from-blue-50 to-green-50 px-5 py-3.5">
                  <div className="flex items-center gap-2.5">
                    <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-green-200 bg-white text-green-600 shadow-sm">
                      <Boxes className="h-4 w-4" aria-hidden="true" />
                    </div>
                    <div>
                      <h2 className="text-sm font-semibold text-gray-900">
                        Quiz History
                      </h2>
                      <p className="text-[11px] text-gray-500">
                        Grouped by topic
                      </p>
                    </div>
                  </div>
                  <span className="rounded-full border border-gray-200 bg-white px-2.5 py-1 text-xs font-semibold text-gray-700 shadow-sm">
                    {games.length} {games.length === 1 ? "quiz" : "quizzes"}
                  </span>
                </div>

                <div className="max-h-[45vh] overflow-y-auto p-4">
                  {!quizGroups.length ? (
                    <div className="py-8 text-center">
                      <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-green-50 text-green-400">
                        <Boxes className="h-5 w-5" aria-hidden="true" />
                      </div>
                      <p className="text-sm font-medium text-gray-700">
                        No quizzes taken yet
                      </p>
                      <p className="mt-1 text-xs text-gray-500">
                        Take a quiz inside any classroom to view results here.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      <p className="text-xs font-medium text-gray-500">
                        Select an attempt to open statistics:
                      </p>
                      <div className="space-y-2.5">
                        {quizGroups.map(({ topic, attempts }) => (
                          <div
                            key={topic}
                            className="flex flex-wrap items-center gap-1.5 rounded-lg border border-gray-200 bg-gray-50/70 p-2.5"
                          >
                            <span
                              className="max-w-full truncate rounded-md border border-gray-300 bg-gray-200/80 px-2 py-1 text-xs font-medium text-gray-800"
                              title={topic}
                            >
                              {topic}
                            </span>
                            {attempts.map((game, attemptIndex) => (
                              <PendingLink
                                key={game.id}
                                href={`/statistics/${game.id}`}
                                loadingLabel={`#${attemptIndex + 1}`}
                                title={`${topic} — Attempt ${attemptIndex + 1} (${formatDate(game.timeStarted)})`}
                                className="inline-flex h-6 min-w-6 items-center justify-center rounded-md border border-gray-400 bg-white px-1.5 text-xs font-semibold text-gray-700 transition-colors hover:border-blue-400 hover:bg-blue-100 hover:text-blue-800"
                              >
                                {attemptIndex + 1}
                              </PendingLink>
                            ))}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </section>
            )}
          </aside>

          {/* Right Main Column — mirrors Classrooms FeedPage */}
          <section className="min-w-0 lg:col-span-8">
            {isOwnProfile && user ? (
              <RoomsDisplay
                shares={sharesForOwnProfile}
                uploads={Uploads}
                games={games}
                platformlink={platformlink}
                userId={session.user.id}
              />
            ) : (
              <div className="space-y-6">
                {/* Header Toolbar */}
                <div className="flex flex-col gap-3 rounded-xl border border-gray-200 bg-white p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between sm:px-5">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-blue-200 bg-gradient-to-br from-blue-50 to-green-50 text-blue-600">
                      <BookOpen className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <div>
                      <h2 className="text-xl font-bold text-gray-900">
                        Published Classrooms
                      </h2>
                      <p className="text-xs text-gray-500">
                        Explore public classrooms shared by{" "}
                        {user?.name || "this author"}
                      </p>
                    </div>
                  </div>
                  <span className="inline-flex w-fit items-center gap-1.5 rounded-full border border-gray-200 bg-gray-50 px-3 py-1.5 text-xs font-semibold text-gray-700">
                    <BookOpen className="h-3.5 w-3.5 text-blue-600" aria-hidden="true" />
                    {sharesForPublicView.length}{" "}
                    {sharesForPublicView.length === 1
                      ? "classroom"
                      : "classrooms"}
                  </span>
                </div>

                {sharesForPublicView.length === 0 ? (
                  <div className="rounded-xl border border-gray-200 bg-white px-6 py-14 text-center shadow-sm">
                    <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-blue-50 text-blue-400">
                      <BookOpen className="h-7 w-7" aria-hidden="true" />
                    </div>
                    <p className="text-lg font-semibold text-gray-800">
                      No classrooms published yet
                    </p>
                    <p className="mt-1 text-sm text-gray-500">
                      This author hasn&apos;t published any classrooms yet.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-5">
                    {sharesForPublicView.map((share) => (
                      <article
                        key={share.id}
                        className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-md transition-all duration-200 hover:shadow-lg"
                      >
                        <div className="p-5 sm:p-6">
                          <div className="mb-3 flex items-center justify-between gap-3">
                            <span className="inline-flex items-center gap-1.5 rounded-full border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-semibold text-blue-700">
                              <BookOpen
                                className="h-3.5 w-3.5"
                                aria-hidden="true"
                              />
                              Public Classroom
                            </span>
                            <ShareLinkModel
                              link={`${platformlink}${share.id}`}
                            />
                          </div>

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
                              initialLiked={
                                share.likedBy?.includes(session.user.id) ||
                                false
                              }
                              initialLikeCount={share.likedBy?.length || 0}
                              userId={session.user.id}
                            />
                          </div>

                          {share.description && (
                            <p className="mb-4 line-clamp-3 break-words text-sm leading-relaxed text-gray-600">
                              {share.description}
                            </p>
                          )}

                          <PendingLink
                            href={`/chat/${share.id}`}
                            loadingLabel="Opening"
                            className="flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-blue-700"
                          >
                            <MessageSquareText
                              className="h-4 w-4"
                              aria-hidden="true"
                            />
                            Start Chat
                          </PendingLink>
                        </div>
                      </article>
                    ))}
                  </div>
                )}
              </div>
            )}
          </section>
        </div>
      </div>
    </main>
  );
};

export default Profile;
