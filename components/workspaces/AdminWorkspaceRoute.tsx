import AdminWorkspaceConsole from "@/components/workspaces/AdminWorkspaceConsole";
type Section = "dashboard" | "members" | "contributions" | "loans" | "audit";
export default function AdminWorkspaceRoute({ section }: { section: Section }) {
  return <AdminWorkspaceConsole section={section} />;
}
