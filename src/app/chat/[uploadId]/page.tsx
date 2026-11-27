import ChatWrapper from "@/components/Chat/ChatWrapper";
import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import db from "@/lib/db/db";
import { Upload, Game } from "@prisma/client";
import type { UploadDocumentSummary } from "@/lib/document-utils";

type Params = Promise<{ uploadId: any }>;

const ChatPage = async ({ params }: { params: Params }) => {
  const session = await auth();
  if (!session) {
    const { uploadId } = await params;
    redirect(`/sign-in?callbackUrl=${encodeURIComponent(`/chat/${uploadId}`)}`);
  }

  const id = String(session.user.id);

  let { uploadId } = await params;

  const chatSession = (uploadId + "_" + session?.user.id) as string;
  const space = uploadId;

  let personal = true;
  let publisher: string;
  let lastUpload: Upload;
  let initialDocuments: UploadDocumentSummary[] = [];

  if (uploadId !== "undefined") {
    lastUpload = await db.upload.findFirst({
      where: {
        id: uploadId,
      },
    });

    //console.log("Upload Id", lastUpload);

    if (!lastUpload) {
      redirect("/sign-in");
    }

    personal = lastUpload.private;
    publisher = lastUpload.userId;

    if (lastUpload.private == true && lastUpload.userId !== id) {
      redirect("/sign-in");
    }
    if (lastUpload.userId !== id) {
      personal = false;
    }

    const docs = await db.uploadDocument.findMany({
      where: { uploadId },
      orderBy: { createdAt: "asc" },
      select: {
        id: true,
        uploadId: true,
        name: true,
        sourceType: true,
        sourceUrl: true,
        pageCount: true,
        charCount: true,
        processingStatus: true,
        errorMessage: true,
        createdAt: true,
      },
    });

    initialDocuments = docs.map((doc) => ({
      ...doc,
      createdAt: doc.createdAt.toISOString(),
    }));
  }

  const Games: Game[] = await db.game.findMany({
    where: { userId: session?.user.id, uploadId: uploadId },
    orderBy: { timeStarted: "desc" },
  });
  //console.log("current upload: ", lastUpload);
  return (
    <>
      <main className="flex relative items-center justify-center min-h-screen bg-white pt-16 overflow-y-auto">
        <ChatWrapper
          uploadId={uploadId}
          sessionId={chatSession}
          namespace={space}
          isPersonal={personal}
          userId={session?.user.id}
          publisher={publisher}
          games={Games}
          upload={lastUpload}
          initialDocuments={initialDocuments}
        />
      </main>
    </>
  );
};

export default ChatPage;
