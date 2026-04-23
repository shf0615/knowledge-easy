"use client";

import { createContext, useContext, useState, ReactNode } from "react";

interface Message {
  role: "user" | "assistant";
  content: string;
}

interface AiChatContextType {
  messages: Message[];
  setMessages: React.Dispatch<React.SetStateAction<Message[]>>;
  width: number;
  setWidth: React.Dispatch<React.SetStateAction<number>>;
  input: string;
  setInput: React.Dispatch<React.SetStateAction<string>>;
}

const AiChatContext = createContext<AiChatContextType | null>(null);

export function AiChatProvider({ children }: { children: ReactNode }) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [width, setWidth] = useState(360);
  const [input, setInput] = useState("");

  return (
    <AiChatContext.Provider value={{ messages, setMessages, width, setWidth, input, setInput }}>
      {children}
    </AiChatContext.Provider>
  );
}

export function useAiChat() {
  const ctx = useContext(AiChatContext);
  if (!ctx) throw new Error("useAiChat must be used within AiChatProvider");
  return ctx;
}
