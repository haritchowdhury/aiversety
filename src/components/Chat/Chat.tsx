"use client";

import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { Input } from "@/components/ui/input";
import { Upload, Send, Menu, X, BookOpen } from "lucide-react";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { Card, CardContent } from "@/components/ui/card";
import { motion, AnimatePresence } from "framer-motion";
import { MarkdownRenderer } from "@/components/MarkDown";
import { useToast } from "@/hooks/use-toast";
import clsx from "clsx";
import { Button } from "@/components/ui/button";
import LeftSideBar from "@/components/Chat/LeftSideBar";
import ClassroomDocuments from "@/components/Chat/ClassroomDocuments";
import ReferencesSidebar from "@/components/Chat/ReferencesSidebar";
import { Upload as PrismaUpload, Game } from "@prisma/client";
import LinkSubmitDialog from "@/components/Chat/UpsertLink";
import QuizForm from "@/components/Quiz/QuizForm";
import CommunityQuizForm from "@/components/Quiz/CommunityQuizForm";
import {
  InlineSpinner,
  Skeleton,
} from "@/components/loading/LoadingPrimitives";
import type { ChatMessage } from "@/types/chat";
import type { UploadDocumentSummary } from "@/lib/document-utils";

type ChatProps = {
  userId: string;
  publisher: string;
  sessionId?: string;
  namespace?: string;
  isPersonal?: boolean;
  games?: Game[];
  upload?: PrismaUpload;
  initialDocuments?: UploadDocumentSummary[];
};

const DESKTOP_REFERENCES_BREAKPOINT = 1024;

const isDesktopViewport = (): boolean =>
  typeof window !== "undefined" &&
  window.innerWidth >= DESKTOP_REFERENCES_BREAKPOINT;

const getMessageKey = (msg: ChatMessage, idx: number): string =>
  msg.id || `msg-${idx}`;

const hasActiveTextSelection = (): boolean => {
  if (typeof window === "undefined") return false;
  const selection = window.getSelection();
  return Boolean(selection && selection.toString().trim().length > 0);
};

/**
 * Responsive Chat Component with collapsible sidebars and interactive 50/50 references panel
 */
const Chat = ({
  userId,
  publisher,
  sessionId,
  namespace,
  isPersonal,
  games,
  upload,
  initialDocuments,
}: ChatProps) => {
  // Router and toast utilities
  const router = useRouter();
  const { toast } = useToast();
  const queryClient = useQueryClient();

  // UI and interaction states
  const [input, setInput] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isUploading, setIsUploading] = useState(false);

  const [topicsPollingEnabled, setTopicsPollingEnabled] = useState(false);
  const [topicsPollingKey, setTopicsPollingKey] = useState(0);
  const [topicsPollingBaseline, setTopicsPollingBaseline] = useState<
    string | null
  >(null);

  // Sidebar states
  const [leftSidebarOpen, setLeftSidebarOpen] = useState(false);
  const [selectedMessageKey, setSelectedMessageKey] = useState<string | null>(
    null
  );
  const [isReferencesOpen, setIsReferencesOpen] = useState(false);
  const [isDesktop, setIsDesktop] = useState(true);

  // Refs for DOM interaction
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Security check - redirect if no user ID
  useEffect(() => {
    if (!userId) {
      router.push("/sign-in");
    }
  }, [userId, router]);

  // Refresh server-fetched games when returning from quiz / statistics
  useEffect(() => {
    const refreshGames = () => router.refresh();
    window.addEventListener("focus", refreshGames);
    return () => window.removeEventListener("focus", refreshGames);
  }, [router]);

  // Fetch existing chat history
  useEffect(() => {
    if (!userId) return;

    const endpoint = `/api/chat/history?${new URLSearchParams({
      sessionId: sessionId || "",
    })}`;

    fetch(endpoint)
      .then((res) => res.json())
      .then((data) => {
        if (Array.isArray(data?.rawMessages) && data.rawMessages.length > 0) {
          const orderedMessages: ChatMessage[] = [...data.rawMessages]
            .reverse()
            .map((msg: ChatMessage) => ({
              ...msg,
              sources: Array.isArray(msg.sources) ? msg.sources : [],
              references: Array.isArray(msg.references)
                ? msg.references
                : undefined,
            }));

          setMessages(orderedMessages);

          // Find last assistant message with references or sources (fallback to last assistant message)
          let targetIndex = -1;
          let fallbackAssistantIndex = -1;
          for (let i = orderedMessages.length - 1; i >= 0; i--) {
            const m = orderedMessages[i];
            if (m.role !== "assistant") continue;
            if (fallbackAssistantIndex === -1) {
              fallbackAssistantIndex = i;
            }
            const hasRefs = Array.isArray(m.references) && m.references.length > 0;
            const hasSrcs = Array.isArray(m.sources) && m.sources.length > 0;
            if (hasRefs || hasSrcs) {
              targetIndex = i;
              break;
            }
          }

          const resolvedIndex =
            targetIndex !== -1 ? targetIndex : fallbackAssistantIndex;

          if (resolvedIndex !== -1) {
            const resolvedMessage = orderedMessages[resolvedIndex];
            setSelectedMessageKey(
              getMessageKey(resolvedMessage, resolvedIndex)
            );
            if (
              Array.isArray(resolvedMessage.references) &&
              resolvedMessage.references.length > 0 &&
              isDesktopViewport()
            ) {
              setIsReferencesOpen(true);
            }
          }
        } else {
          setMessages([]);
          setSelectedMessageKey(null);
          setIsReferencesOpen(false);
        }
      })
      .catch((error) => {
        console.error("Failed to fetch chat history:", error);
        toast({
          variant: "destructive",
          description: "Failed to load chat history",
        });
      })
      .finally(() => {
        setIsLoading(false);
      });
  }, [userId, sessionId, namespace, toast]);

  // Automatic scroll to bottom whenever messages change
  useEffect(() => {
    if (!isLoading && messages.length > 0) {
      setTimeout(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
      }, 100);
    }
  }, [isLoading, messages, isProcessing]);

  // Track responsive breakpoints and close overlays on breakpoint transitions
  useEffect(() => {
    let wasDesktop = isDesktopViewport();
    setIsDesktop(wasDesktop);
    if (window.innerWidth >= 768) {
      setLeftSidebarOpen(false);
    }

    const updateViewport = () => {
      const nextIsDesktop = isDesktopViewport();
      if (window.innerWidth >= 768) {
        setLeftSidebarOpen(false);
      }
      if (wasDesktop && !nextIsDesktop) {
        setIsReferencesOpen(false);
      }
      wasDesktop = nextIsDesktop;
      setIsDesktop(nextIsDesktop);
    };

    window.addEventListener("resize", updateViewport);
    return () => window.removeEventListener("resize", updateViewport);
  }, []);

  // Close mobile/tablet references drawer on Escape
  useEffect(() => {
    if (!isReferencesOpen || isDesktop) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setIsReferencesOpen(false);
      }
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [isReferencesOpen, isDesktop]);

  // Derived selection values for ReferencesSidebar
  const {
    latestAssistantIndex,
    selectedMessageIndex,
    selectedMessage,
    selectedQuestionPreview,
    isSelectedLatest,
  } = useMemo(() => {
    let latestIdx = -1;
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i].role === "assistant") {
        latestIdx = i;
        break;
      }
    }

    let selIdx = -1;
    if (selectedMessageKey) {
      for (let i = 0; i < messages.length; i++) {
        if (
          messages[i].role === "assistant" &&
          getMessageKey(messages[i], i) === selectedMessageKey
        ) {
          selIdx = i;
          break;
        }
      }
    }

    const selMsg = selIdx >= 0 ? messages[selIdx] : null;
    const prevMsg = selIdx > 0 ? messages[selIdx - 1] : null;
    const qPreview =
      prevMsg && prevMsg.role === "user" ? prevMsg.content : null;

    return {
      latestAssistantIndex: latestIdx,
      selectedMessageIndex: selIdx,
      selectedMessage: selMsg,
      selectedQuestionPreview: qPreview,
      isSelectedLatest: selIdx >= 0 && selIdx === latestIdx,
    };
  }, [messages, selectedMessageKey]);

  const hasAnyAssistantMessage = latestAssistantIndex >= 0;

  const handleSelectAssistantMessage = useCallback(
    (msg: ChatMessage, idx: number) => {
      setSelectedMessageKey(getMessageKey(msg, idx));
      setIsReferencesOpen(true);
      if (typeof window !== "undefined" && window.innerWidth < 768) {
        setLeftSidebarOpen(false);
      }
    },
    []
  );

  const handleToggleReferences = useCallback(() => {
    if (!isReferencesOpen && !selectedMessage && latestAssistantIndex >= 0) {
      const latestMsg = messages[latestAssistantIndex];
      setSelectedMessageKey(getMessageKey(latestMsg, latestAssistantIndex));
    }
    setIsReferencesOpen((prev) => {
      const next = !prev;
      if (next && typeof window !== "undefined" && window.innerWidth < 768) {
        setLeftSidebarOpen(false);
      }
      return next;
    });
  }, [isReferencesOpen, selectedMessage, latestAssistantIndex, messages]);

  const handleOpenReferences = useCallback(() => {
    if (!selectedMessage && latestAssistantIndex >= 0) {
      const latestMsg = messages[latestAssistantIndex];
      setSelectedMessageKey(getMessageKey(latestMsg, latestAssistantIndex));
    }
    setIsReferencesOpen(true);
  }, [selectedMessage, latestAssistantIndex, messages]);

  const startTopicsPolling = useCallback(() => {
    if (!isPersonal || !namespace || namespace === "undefined") return;
    const cached = queryClient.getQueryData<{
      topics?: string[];
    }>(["topics", "personal", namespace]);
    setTopicsPollingBaseline(JSON.stringify(cached?.topics ?? []));
    setTopicsPollingEnabled(true);
    setTopicsPollingKey((prev) => prev + 1);
  }, [isPersonal, namespace, queryClient]);

  /**
   * Handle file uploads for RAG processing
   */
  const handleFileUpload = async (
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = event.target.files?.[0];
    if (!file) return;

    setIsUploading(true);

    const formData = new FormData();
    formData.append("file", file);

    // Add namespace and private flag if in personal mode
    if (namespace) {
      formData.append("namespace", namespace);
    }
    formData.append("private", isPersonal ? "true" : "false");

    toast({
      description: "Adding your PDF to AI's knowledge...",
      duration: 10000,
    });

    try {
      const response = await fetch("/api/upsert", {
        method: "POST",
        body: formData,
      });

      const data = await response.json();

      if (data.error) {
        toast({
          description: data.error,
          duration: 2000,
        });
      } else if (response.status === 202) {
        // Async processing started
        toast({
          description:
            "PDF is being processed in the background. You'll be notified when it's ready.",
          duration: 3000,
        });

        // If this is a new upload, navigate to it
        // If adding to existing, stay on current page and refresh
        if (namespace === "undefined" && data.uploadId) {
          setTimeout(() => {
            router.replace(`/chat/${data.uploadId}`);
          }, 100);
        } else {
          startTopicsPolling();
          queryClient.invalidateQueries({
            queryKey: ["topics", "personal", namespace],
          });
          queryClient.invalidateQueries({
            queryKey: ["upload-documents", namespace],
          });
          // Refresh the page to show processing status
          setTimeout(() => {
            router.refresh();
          }, 100);
        }
      } else if (data.message || data.uploadId) {
        // Synchronous processing completed (legacy or immediate completion)
        toast({
          description: "Added the PDF to AI's knowledge successfully",
          duration: 2000,
        });

        setTimeout(() => {
          router.replace(`/chat/${data.uploadId || data.message}`);
        }, 100);
      } else {
        throw new Error("Upload ID missing in response");
      }
    } catch (error) {
      console.error("Upload error:", error);
      toast({
        variant: "destructive",
        description:
          error instanceof Error ? error.message : "Something went wrong! ",
        duration: 2000,
      });
    } finally {
      setIsUploading(false);
    }
  };

  /**
   * Submit a question to the chat API
   */
  const handleSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!input.trim() || isProcessing) return;

    // Add user message to chat
    const userMessage: ChatMessage = {
      id: `user-${Date.now()}`,
      role: "user",
      content: input,
      sources: [],
    };

    setMessages((prev) => [...prev, userMessage]);
    setIsProcessing(true);

    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          user_prompt: input,
          sessionId: sessionId,
          namespace: namespace,
          uploadId: upload?.id,
        }),
      });

      if (!response.ok) {
        throw new Error(`API responded with status: ${response.status}`);
      }

      const data = await response.json();

      const assistantId = data?.id || `assistant-${Date.now()}`;
      const assistantReferences = Array.isArray(data?.references)
        ? data.references
        : [];

      // Add assistant message to chat
      const assistantMessage: ChatMessage = {
        id: assistantId,
        role: "assistant",
        content: data?.content || "I'm sorry, I couldn't process that request.",
        sources: Array.isArray(data?.sources) ? data.sources : [],
        references: assistantReferences,
      };

      setMessages((prev) => [...prev, assistantMessage]);
      setSelectedMessageKey(assistantId);
      if (assistantReferences.length > 0 && isDesktopViewport()) {
        setIsReferencesOpen(true);
      }
      setInput("");
    } catch (error) {
      console.error("Chat error:", error);

      toast({
        variant: "destructive",
        description: "Failed to get a response from AI",
        duration: 2000,
      });

      // Add error message to chat
      setMessages((prev) => [
        ...prev,
        {
          id: `assistant-error-${Date.now()}`,
          role: "assistant",
          content:
            "I encountered an error processing your request. Please try again.",
          sources: [],
        },
      ]);
    } finally {
      setIsProcessing(false);
    }
  };

  // Handle keyboard input events
  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  // Show appropriate loading states
  if (isUploading) {
    return (
      <div className="fixed inset-0 flex items-center justify-center bg-gradient-to-br from-blue-50 to-green-50">
        <div className="flex gap-4 flex-row bg-white rounded p-4">
          <InlineSpinner className="h-5 w-5 text-blue-500" />
          <span className="text-gray-800">Uploading...</span>
        </div>
      </div>
    );
  }

  const activeReferenceCount = selectedMessage?.references?.length ?? 0;
  const showDesktopReopenButton =
    !isReferencesOpen && Boolean(selectedMessage || hasAnyAssistantMessage);

  return (
    <div className="w-full h-[calc(100vh-4rem)] flex relative">
      {/* Mobile Header with Sidebar Toggles */}
      <div className="md:hidden absolute top-0 left-0 right-0 z-30 bg-gradient-to-br from-blue-50 to-green-50 border-b border-gray-400 px-4 py-2 flex items-center justify-between">
        <Button
          variant="ghost"
          size="sm"
          onClick={() => {
            setLeftSidebarOpen((prev) => {
              const next = !prev;
              if (next) setIsReferencesOpen(false);
              return next;
            });
          }}
          className="text-gray-800 hover:text-white hover:bg-gray-800"
        >
          <Menu className="h-4 w-4 mr-2" />
          Quiz
        </Button>

        <div className="text-sm text-gray-800 font-medium truncate px-2">
          {namespace === "undefined" ? "New Chat" : "Document Chat"}
        </div>

        <Button
          variant="ghost"
          size="sm"
          disabled={!hasAnyAssistantMessage}
          onClick={handleToggleReferences}
          aria-label="Toggle references sidebar"
          className={clsx(
            "transition-colors",
            !hasAnyAssistantMessage
              ? "text-gray-400"
              : isReferencesOpen
                ? "bg-yellow-100 text-amber-900 border border-yellow-300 hover:bg-yellow-200 hover:text-amber-950"
                : "text-gray-800 hover:text-white hover:bg-gray-800"
          )}
        >
          <BookOpen className="h-4 w-4 mr-1.5" />
          <span>Refs</span>
          {activeReferenceCount > 0 && (
            <span className="ml-1.5 rounded-full bg-yellow-100 px-1.5 py-0.5 text-[10px] leading-none font-semibold text-amber-900 border border-yellow-300">
              {activeReferenceCount}
            </span>
          )}
        </Button>
      </div>

      {/* Left Sidebar - Desktop always visible, Mobile overlay */}
      <div className="hidden md:flex">
        <LeftSideBar
          namespace={namespace}
          isPersonal={isPersonal}
          upload={upload}
          games={games}
          initialDocuments={initialDocuments}
          currentUserId={userId}
          topicsPollingEnabled={topicsPollingEnabled}
          topicsPollingKey={topicsPollingKey}
          topicsPollingBaseline={topicsPollingBaseline}
        />
      </div>

      {/* Mobile Left Sidebar Overlay */}
      <AnimatePresence>
        {leftSidebarOpen && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="md:hidden fixed inset-0 bg-black bg-opacity-50 z-40"
              onClick={() => setLeftSidebarOpen(false)}
            />
            <motion.div
              initial={{ x: -256 }}
              animate={{ x: 0 }}
              exit={{ x: -256 }}
              transition={{ type: "spring", damping: 30, stiffness: 300 }}
              className="md:hidden fixed left-0 top-0 bottom-0 z-50 w-80 max-w-[90vw]"
            >
              <div className="h-full bg-gradient-to-br from-blue-50 to-green-50 border-r border-gray-800 flex flex-col">
                <div className="p-4 border-b border-gray-200 flex items-center justify-between flex-shrink-0">
                  <h2 className="text-lg font-medium text-gray-800 flex items-center gap-2">
                    <Menu className="h-4 w-4" />
                    Quiz Options
                  </h2>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setLeftSidebarOpen(false)}
                    className="text-gray-400 hover:text-white"
                  >
                    <X className="h-4 w-4" />
                  </Button>
                </div>
                {namespace && namespace !== "undefined" && (
                  <ClassroomDocuments
                    uploadId={namespace}
                    classroomName={upload?.name}
                    initialDocuments={initialDocuments}
                  />
                )}
                <div className="flex-grow overflow-y-auto p-4">
                  {namespace !== "undefined" && (
                    <div className="mb-4">
                      {/* Import and render quiz components directly */}
                      {isPersonal ? (
                        <QuizForm
                          topic=""
                          id={namespace}
                          games={games}
                          pollingEnabled={topicsPollingEnabled}
                          pollingKey={topicsPollingKey}
                          pollingBaseline={topicsPollingBaseline}
                        />
                      ) : (
                        <CommunityQuizForm
                          topic=""
                          id={namespace}
                          games={games}
                        />
                      )}
                    </div>
                  )}
                  {namespace === "undefined" && (
                    <div className="text-center text-gray-400 text-sm">
                      Upload a document first to access quiz options
                    </div>
                  )}
                </div>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* Main Chat Window + References Split Container */}
      <div className="flex-1 flex min-w-0 h-full pt-12 md:pt-0 relative overflow-hidden">
        {/* Left Half: Chat Thread + Input */}
        <div
          className={clsx(
            "flex flex-col h-full min-w-0 relative transition-all duration-200",
            isReferencesOpen ? "w-full lg:w-1/2" : "w-full"
          )}
        >
          {/* Floating Reopen References Button (md and up) */}
          {showDesktopReopenButton && (
            <div className="hidden md:block absolute top-3 right-4 z-20">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleOpenReferences}
                className="bg-white/95 hover:bg-yellow-50 text-gray-800 border-gray-300 hover:border-yellow-400 shadow-sm gap-1.5 h-8 px-3 text-xs font-medium"
              >
                <BookOpen className="h-3.5 w-3.5 text-amber-600" />
                <span>References</span>
                {activeReferenceCount > 0 && (
                  <span className="rounded-full bg-yellow-100 px-1.5 py-0.5 text-[10px] leading-none font-semibold text-amber-900 border border-yellow-300">
                    {activeReferenceCount}
                  </span>
                )}
              </Button>
            </div>
          )}

          <Card className="w-full h-full rounded-none shadow-none bg-gradient-to-br from-blue-50 to-green-50 border-none flex flex-col overflow-hidden">
            {/* Hidden file input */}
            <input
              ref={fileInputRef}
              type="file"
              id="fileInput"
              className="hidden"
              accept="application/pdf"
              onChange={handleFileUpload}
            />

            {/* Messages Display Area */}
            <CardContent className="flex-grow overflow-hidden flex flex-col p-0">
              <div
                className={clsx(
                  "h-full w-full overflow-y-auto custom-scrollbar flex flex-col p-4 pb-16",
                  showDesktopReopenButton && "md:pt-12"
                )}
              >
                {/* Empty state messages */}
                {isLoading && (
                  <div className="flex flex-col gap-3">
                    <Skeleton className="h-14 w-2/3 bg-white/80" />
                    <Skeleton className="ml-auto h-14 w-1/2 bg-blue-100" />
                    <Skeleton className="h-20 w-4/5 bg-white/80" />
                  </div>
                )}

                {!isLoading && !messages.length && (
                  <div className="p-4 rounded-lg bg-gradient-to-br from-blue-50 to-green-50 text-gray-800 text-center text-sm mx-auto max-w-md">
                    {!isPersonal
                      ? "Ask something about this content"
                      : namespace === "undefined"
                        ? "Upload a document to get started"
                        : "Ask something about your document"}
                  </div>
                )}

                {/* Message list - Responsive widths */}
                {!isLoading &&
                  messages.map((message, idx) => {
                    const msgKey = getMessageKey(message, idx);

                    if (message.role === "user") {
                      const pairedAssistant =
                        messages[idx + 1]?.role === "assistant"
                          ? messages[idx + 1]
                          : null;

                      return (
                        <div
                          key={msgKey}
                          onClick={
                            pairedAssistant
                              ? () => {
                                  if (hasActiveTextSelection()) return;
                                  handleSelectAssistantMessage(
                                    pairedAssistant,
                                    idx + 1
                                  );
                                }
                              : undefined
                          }
                          title={
                            pairedAssistant
                              ? "Click to view references for this answer"
                              : undefined
                          }
                          className={clsx(
                            "font-sans-semibold text-sm p-3 md:p-4 rounded-lg text-justify mt-2 mb-2 text-white bg-blue-600 self-end ml-auto",
                            isReferencesOpen
                              ? "max-w-[90%] lg:max-w-[88%]"
                              : "max-w-[85%] md:max-w-[80%]",
                            pairedAssistant &&
                              "cursor-pointer hover:bg-blue-700/95 transition-colors"
                          )}
                        >
                          <div className="w-full overflow-hidden break-words">
                            <MarkdownRenderer text={message.content} />
                          </div>
                        </div>
                      );
                    }

                    const isSelected = selectedMessageIndex === idx;
                    const references = Array.isArray(message.references)
                      ? message.references
                      : [];
                    const hasReferences = references.length > 0;
                    const citedCount = references.filter(
                      (r) => r.isCited
                    ).length;
                    const hasSources =
                      Array.isArray(message.sources) &&
                      message.sources.length > 0;

                    // Deduplicate compact source tags for preview
                    const compactSources = Array.from(
                      new Set(
                        hasSources
                          ? message.sources
                          : references.map((r) => r.source).filter(Boolean)
                      )
                    );

                    return (
                      <div
                        key={msgKey}
                        onClick={() => {
                          if (hasActiveTextSelection()) return;
                          handleSelectAssistantMessage(message, idx);
                        }}
                        className={clsx(
                          "font-sans-semibold text-sm p-3 md:p-4 rounded-lg text-justify mt-2 mb-2 text-gray-100 bg-gray-600 self-start font-semibold mr-auto break-words cursor-pointer transition-shadow",
                          isReferencesOpen
                            ? "max-w-[90%] lg:max-w-[88%]"
                            : "max-w-[85%] md:max-w-[80%]",
                          isSelected
                            ? "ring-2 ring-yellow-400 shadow-md"
                            : "hover:ring-1 hover:ring-yellow-300/70"
                        )}
                      >
                        {isSelected && (
                          <div className="flex items-center justify-end mb-1.5">
                            <span className="inline-flex items-center gap-1 rounded-full bg-yellow-300/20 text-yellow-200 border border-yellow-400/50 px-2 py-0.5 text-[11px] font-medium">
                              <BookOpen className="h-3 w-3" />
                              {isReferencesOpen
                                ? "Viewing references"
                                : "Selected for references"}
                            </span>
                          </div>
                        )}

                        <div className="w-full overflow-hidden break-words">
                          <MarkdownRenderer text={message.content} />
                        </div>

                        {/* Interactive References / Sources Footer */}
                        {hasReferences ? (
                          <div className="mt-2.5 pt-2 border-t border-gray-500/80 space-y-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleSelectAssistantMessage(message, idx);
                                }}
                                className={clsx(
                                  "inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium border transition-colors",
                                  isSelected && isReferencesOpen
                                    ? "bg-yellow-300 text-gray-900 border-yellow-400"
                                    : "bg-gray-700/80 text-yellow-100 border-yellow-300/40 hover:bg-gray-700 hover:border-yellow-300"
                                )}
                              >
                                <BookOpen className="h-3.5 w-3.5 flex-shrink-0" />
                                <span>
                                  {citedCount} cited • {references.length}{" "}
                                  {references.length === 1 ? "chunk" : "chunks"}
                                </span>
                                {isSelected && isReferencesOpen && (
                                  <span className="ml-0.5 rounded-full bg-amber-900/15 px-1.5 py-0.5 text-[10px] font-semibold">
                                    Viewing
                                  </span>
                                )}
                              </button>
                            </div>

                            {compactSources.length > 0 && (
                              <div className="flex flex-wrap gap-1">
                                {compactSources
                                  .slice(0, 3)
                                  .map((source, sourceIdx) => (
                                    <span
                                      key={sourceIdx}
                                      title={source}
                                      className="inline-block max-w-[200px] truncate rounded bg-gray-700/70 px-1.5 py-0.5 text-[11px] font-normal text-gray-200 border border-gray-500/50"
                                    >
                                      {source}
                                    </span>
                                  ))}
                                {compactSources.length > 3 && (
                                  <span className="inline-block rounded bg-gray-700/70 px-1.5 py-0.5 text-[11px] font-normal text-gray-300 border border-gray-500/50">
                                    +{compactSources.length - 3} more
                                  </span>
                                )}
                              </div>
                            )}
                          </div>
                        ) : hasSources ? (
                          <div
                            onClick={(e) => {
                              e.stopPropagation();
                              handleSelectAssistantMessage(message, idx);
                            }}
                            className="mt-2 pt-2 border-t border-gray-500/80 cursor-pointer"
                          >
                            <div className="flex items-center justify-between gap-2 mb-1">
                              <p className="font-semibold text-xs flex items-center gap-1.5 text-gray-100">
                                <BookOpen className="h-3.5 w-3.5 text-yellow-200" />
                                Sources ({message.sources.length})
                              </p>
                              <span className="text-[11px] text-yellow-200/90 hover:underline">
                                {isSelected && isReferencesOpen
                                  ? "Viewing"
                                  : "Inspect"}
                              </span>
                            </div>
                            <ul className="list-disc pl-4 text-xs font-normal text-gray-200">
                              {message.sources.map((source, sourceIdx) => (
                                <li key={sourceIdx} className="break-all">
                                  {source}
                                </li>
                              ))}
                            </ul>
                          </div>
                        ) : null}
                      </div>
                    );
                  })}

                {/* Loading indicator for response */}
                {isProcessing && (
                  <div className="mt-2 mb-2 flex max-w-[85%] items-center gap-3 self-start rounded-lg bg-gray-600 p-4 text-sm font-semibold text-gray-100 md:max-w-[80%]">
                    <InlineSpinner className="text-blue-200" />
                    <span>Thinking through your question...</span>
                  </div>
                )}

                {/* Scroll reference */}
                <div ref={messagesEndRef} className="h-4" />
              </div>
            </CardContent>

            {/* Input Area - Responsive */}
            <div className="p-3 md:p-4 bg-gradient-to-br from-blue-50 to-green-50 border-t border-gray-200 sticky bottom-0 z-10">
              <form
                onSubmit={handleSubmit}
                className="flex w-full flex-row items-center gap-2"
              >
                {/* Upload button */}
                {(isPersonal || userId === publisher) && (
                  <div className="flex gap-1 md:gap-2">
                    <LinkSubmitDialog
                      upload={namespace}
                      isPersonal={isPersonal}
                      onUploadStarted={() => {
                        startTopicsPolling();
                        queryClient.invalidateQueries({
                          queryKey: ["upload-documents", namespace],
                        });
                      }}
                    />
                    <TooltipProvider>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Button
                            type="button"
                            variant="outline"
                            size="icon"
                            className="bg-gray-800 hover:bg-gray-700 border-gray-700 text-gray-300"
                            onClick={() => fileInputRef.current?.click()}
                          >
                            <Upload className="h-4 w-4" />
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent>
                          <span>Upload Document</span>
                        </TooltipContent>
                      </Tooltip>
                    </TooltipProvider>
                  </div>
                )}

                {/* Text input - Responsive */}
                <Input
                  value={input}
                  disabled={isProcessing}
                  className="bg-white text-gray-800 border-gray-700 focus:border-gray-200 focus:ring-gray-400 text-sm md:text-base"
                  onChange={(e) => setInput(e.target.value)}
                  placeholder="Ask something..."
                  onKeyDown={handleKeyDown}
                />

                {/* Submit button */}
                <Button
                  type="submit"
                  disabled={isProcessing || !input.trim()}
                  className="bg-blue-600 hover:bg-blue-700 text-white flex-shrink-0"
                  size="icon"
                >
                  {isProcessing ? (
                    <InlineSpinner />
                  ) : (
                    <Send className="h-4 w-4" />
                  )}
                </Button>
              </form>
            </div>
          </Card>
        </div>

        {/* Right Half: Desktop 50/50 Split References Sidebar (lg and up) */}
        {isReferencesOpen && isDesktop && (
          <div className="hidden lg:flex lg:w-1/2 h-full border-l border-gray-200 bg-gray-50 flex-col min-w-0">
            <ReferencesSidebar
              message={selectedMessage}
              questionPreview={selectedQuestionPreview}
              isLatest={isSelectedLatest}
              onClose={() => setIsReferencesOpen(false)}
            />
          </div>
        )}
      </div>

      {/* Mobile / Tablet (< lg) References Slide-over Drawer */}
      <AnimatePresence>
        {isReferencesOpen && !isDesktop && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="lg:hidden fixed inset-0 bg-black/50 z-40"
              onClick={() => setIsReferencesOpen(false)}
            />
            <motion.div
              initial={{ x: "100%" }}
              animate={{ x: 0 }}
              exit={{ x: "100%" }}
              transition={{ type: "spring", damping: 30, stiffness: 300 }}
              className="lg:hidden fixed right-0 top-16 bottom-0 z-50 w-full sm:w-[80vw] md:w-[60vw] bg-gray-50 shadow-2xl border-l border-gray-200 flex flex-col"
            >
              <ReferencesSidebar
                message={selectedMessage}
                questionPreview={selectedQuestionPreview}
                isLatest={isSelectedLatest}
                onClose={() => setIsReferencesOpen(false)}
              />
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  );
};

export default Chat;
