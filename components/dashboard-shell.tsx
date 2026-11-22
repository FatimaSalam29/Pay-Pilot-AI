"use client";

import * as React from "react";
import { Sidebar } from "@/components/sidebar";
import { Navbar } from "@/components/navbar";
import { AIAssistantDrawer } from "@/components/ai-assistant-drawer";
import { createClient } from "@/lib/supabase/client";

interface DashboardShellProps {
  children: React.ReactNode;
}

export function DashboardShell({ children }: DashboardShellProps) {
  const [isSidebarOpen, setIsSidebarOpen] = React.useState(false);
  const [isAIAssistantOpen, setIsAIAssistantOpen] = React.useState(false);
  const [userEmail, setUserEmail] = React.useState<string | undefined>();
  const [userName, setUserName] = React.useState<string | undefined>();

  React.useEffect(() => {
    async function loadUser() {
      try {
        const supabase = createClient();
        const {
          data: { user },
        } = await supabase.auth.getUser();

        if (user) {
          setUserEmail(user.email);
          const metaName = user.user_metadata?.full_name;
          if (metaName) {
            setUserName(metaName);
          } else {
            // Check profile table
            const { data: profile } = await supabase
              .from("profiles")
              .select("full_name, business_name")
              .eq("id", user.id)
              .maybeSingle();

            if (profile?.full_name) {
              setUserName(profile.full_name);
            }
          }
        }
      } catch (err) {
        console.error("Error loading user profile:", err);
      }
    }
    loadUser();
  }, []);

  return (
    <div className="flex min-h-screen bg-slate-50/60">
      <Sidebar
        isOpen={isSidebarOpen}
        onClose={() => setIsSidebarOpen(false)}
        onOpenAIAssistant={() => setIsAIAssistantOpen(true)}
      />

      <div className="flex flex-1 flex-col overflow-hidden">
        <Navbar
          onToggleSidebar={() => setIsSidebarOpen(!isSidebarOpen)}
          onOpenAIAssistant={() => setIsAIAssistantOpen(true)}
          userEmail={userEmail}
          userName={userName}
        />

        <main className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8">
          <div className="max-w-7xl mx-auto space-y-8">{children}</div>
        </main>
      </div>

      <AIAssistantDrawer
        isOpen={isAIAssistantOpen}
        onClose={() => setIsAIAssistantOpen(false)}
      />
    </div>
  );
}
