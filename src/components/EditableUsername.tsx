"use client";
import { useState } from "react";
import { Edit3, Check, X } from "lucide-react";
import { InlineSpinner } from "@/components/loading/LoadingPrimitives";

type Props = {
  initialUsername?: string | null;
  userId: string;
};

const EditableUsername = ({ initialUsername, userId }: Props) => {
  const [username, setUsername] = useState(initialUsername || "John Doe");
  const [isEditing, setIsEditing] = useState(false);
  const [tempUsername, setTempUsername] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleEditClick = () => {
    setTempUsername(username);
    setIsEditing(true);
    setError(null);
  };

  const handleSave = async () => {
    const trimmed = tempUsername.trim();
    if (trimmed === "") {
      setError("Username cannot be empty");
      return;
    }

    setIsLoading(true);
    try {
      // Make API call to update the username in Prisma
      const response = await fetch("/api/updateUsername", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          userId,
          newUsername: trimmed,
        }),
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.message || "Failed to update username");
      }

      // Update local state with the new username
      setUsername(trimmed);
      setIsEditing(false);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to update username",
      );
    } finally {
      setIsLoading(false);
    }
  };

  const handleCancel = () => {
    setIsEditing(false);
    setError(null);
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setTempUsername(e.target.value);
    if (error) setError(null);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      handleSave();
    } else if (e.key === "Escape") {
      handleCancel();
    }
  };

  return (
    <div className="min-w-0 w-full">
      {isEditing ? (
        <div className="space-y-2">
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              value={tempUsername}
              onChange={handleChange}
              onKeyDown={handleKeyDown}
              className="min-w-0 flex-1 rounded-lg border border-blue-300 bg-white px-3 py-1.5 text-sm font-medium text-gray-900 shadow-sm outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
              autoFocus
              disabled={isLoading}
              placeholder="Enter username"
              aria-label="Username"
            />
            <button
              type="button"
              onClick={handleSave}
              disabled={isLoading}
              aria-label="Save username"
              className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-green-600 ${
                isLoading
                  ? "cursor-not-allowed bg-gray-300 text-white"
                  : "bg-green-600 text-white hover:bg-green-700"
              }`}
            >
              {isLoading ? (
                <InlineSpinner className="h-3.5 w-3.5" />
              ) : (
                <Check className="h-4 w-4" />
              )}
            </button>
            <button
              type="button"
              onClick={handleCancel}
              disabled={isLoading}
              aria-label="Cancel editing username"
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-gray-300 bg-white text-gray-600 transition-colors hover:bg-gray-100 hover:text-gray-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 disabled:opacity-50"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {error && (
            <p className="rounded-md border border-red-200 bg-red-50 px-2.5 py-1 text-xs font-medium text-red-600">
              {error}
            </p>
          )}
        </div>
      ) : (
        <div className="flex items-center gap-1.5 min-w-0">
          <h1
            className="min-w-0 truncate text-xl font-bold text-gray-900"
            title={username}
          >
            {username}
          </h1>
          <button
            type="button"
            onClick={handleEditClick}
            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-gray-500 transition-colors hover:bg-white hover:text-blue-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            aria-label="Edit username"
            title="Edit username"
          >
            <Edit3 className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  );
};

export default EditableUsername;
