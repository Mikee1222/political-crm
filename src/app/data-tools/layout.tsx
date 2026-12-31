import { DataToolsProvider } from "@/contexts/data-tools-context";

export default function DataToolsLayout({ children }: { children: React.ReactNode }) {
  return <DataToolsProvider>{children}</DataToolsProvider>;
}
