"use client";
import {useUserRole} from "@/app/hooks/useUserRole";
import Loading from "@/components/layout/Loading";
import AdminWorkspaceConsole from "@/components/workspaces/AdminWorkspaceConsole";
type Section="dashboard"|"members"|"contributions"|"loans"|"audit";
export default function AdminWorkspaceRoute({section}:{section:Section}){
 const {role,loading,error}=useUserRole();
 if(loading)return <Loading/>;
 if(error)return <p role="alert">{error}</p>;
 if(role!=="admin")return <p role="alert">Administrator access is required.</p>;
 return <AdminWorkspaceConsole section={section}/>;
}
