import AppShell from "@/components/AppShell";

import {TeamDirectory} from "@/components/TeamLogo";
export default function AuthedLayout({ children }: { children: React.ReactNode }) {
  return <AppShell><TeamDirectory>{children}</TeamDirectory></AppShell>;
}
