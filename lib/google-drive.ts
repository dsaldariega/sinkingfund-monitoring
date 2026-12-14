const GOOGLE_IDENTITY_SCRIPT = "https://accounts.google.com/gsi/client";
const DRIVE_FILE_SCOPE = "https://www.googleapis.com/auth/drive.file";
const USERINFO_SCOPE = "https://www.googleapis.com/auth/userinfo.email";

type GoogleTokenResponse = {
  access_token?: string;
  error?: string;
  error_description?: string;
};
type GoogleIdentity = {
  accounts: {
    oauth2: {
      initTokenClient: (options: {
        client_id: string;
        scope: string;
        callback: (response: GoogleTokenResponse) => void;
        error_callback?: (error: { message?: string }) => void;
      }) => { requestAccessToken: (options?: { prompt?: string }) => void };
    };
  };
};
declare global {
  interface Window {
    google?: GoogleIdentity;
  }
}

let identityScriptPromise: Promise<void> | undefined;

export function prepareGoogleDrive(): Promise<void> {
  return loadGoogleIdentityServices();
}

function loadGoogleIdentityServices(): Promise<void> {
  if (typeof window === "undefined")
    return Promise.reject(new Error("Google Drive can only be connected in a browser."));
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  if (identityScriptPromise) return identityScriptPromise;

  const pending = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="' + GOOGLE_IDENTITY_SCRIPT + '"]',
    );
    const script = existing ?? document.createElement("script");
    script.src = GOOGLE_IDENTITY_SCRIPT;
    script.async = true;
    script.defer = true;
    script.onload = () => window.google?.accounts?.oauth2
      ? resolve()
      : reject(new Error("Google Identity Services did not initialize."));
    script.onerror = () => reject(new Error("Unable to load Google sign-in services."));
    if (!existing) document.head.appendChild(script);
  }).catch((error: unknown) => {
    identityScriptPromise = undefined;
    throw error;
  });
  identityScriptPromise = pending;
  return pending;
}

export async function connectGoogleDrive(): Promise<{ accessToken: string; email: string }> {
  const clientId = process.env.NEXT_PUBLIC_GOOGLE_DRIVE_CLIENT_ID;
  if (!clientId)
    throw new Error("Configure NEXT_PUBLIC_GOOGLE_DRIVE_CLIENT_ID in the frontend environment first.");
  await loadGoogleIdentityServices();
  const google = window.google;
  if (!google) throw new Error("Google sign-in is unavailable. Please reload and try again.");

  const accessToken = await new Promise<string>((resolve, reject) => {
    const tokenClient = google.accounts.oauth2.initTokenClient({
      client_id: clientId,
      scope: DRIVE_FILE_SCOPE + " " + USERINFO_SCOPE,
      callback: (response) => {
        if (response.error || !response.access_token) {
          reject(new Error(response.error_description || response.error || "Google authorization was not completed."));
          return;
        }
        resolve(response.access_token);
      },
      error_callback: (error) => reject(new Error(error.message || "The Google authorization window could not be opened.")),
    });
    tokenClient.requestAccessToken({ prompt: "consent" });
  });

  const profileResponse = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", {
    headers: { Authorization: "Bearer " + accessToken },
  });
  if (!profileResponse.ok)
    throw new Error("Google authorized Drive access, but the account email could not be read.");
  const profile = (await profileResponse.json()) as { email?: string };
  return { accessToken, email: profile.email ?? "Google account" };
}

export async function uploadWorkspaceBackupToDrive(
  accessToken: string,
  backup: unknown,
  workspaceName: string,
): Promise<void> {
  const safeName = workspaceName.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-") || "group";
  const filename = "sinking-fund-" + safeName + "-backup-" + new Date().toISOString().slice(0, 10) + ".json";
  const boundary = "sfm_drive_backup_" + crypto.randomUUID();
  const metadata = {
    name: filename,
    mimeType: "application/json",
    description: "Sinking Fund Monitoring complete group backup. Created " + new Date().toISOString(),
    appProperties: { application: "sinking-fund-monitoring", backupFormat: "workspace-v1" },
  };
  const body =
    "--" + boundary + "\r\n" +
    "Content-Type: application/json; charset=UTF-8\r\n\r\n" +
    JSON.stringify(metadata) + "\r\n" +
    "--" + boundary + "\r\n" +
    "Content-Type: application/json; charset=UTF-8\r\n\r\n" +
    JSON.stringify(backup) + "\r\n" +
    "--" + boundary + "--";
  const response = await fetch(
    "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,webViewLink",
    {
      method: "POST",
      headers: {
        Authorization: "Bearer " + accessToken,
        "Content-Type": "multipart/related; boundary=" + boundary,
      },
      body,
    },
  );
  if (response.status === 401)
    throw new Error("Your Google Drive session has expired. Disconnect and connect Google Drive again.");
  if (!response.ok) {
    const details = (await response.json().catch(() => null)) as { error?: { message?: string } } | null;
    throw new Error(details?.error?.message || "Google Drive could not save the backup.");
  }
}


export type GoogleDriveBackupFile = {
  id: string;
  name: string;
  modifiedTime?: string;
  size?: string;
};

type GoogleDriveFileListResponse = {
  files?: GoogleDriveBackupFile[];
  error?: { message?: string };
};

async function driveError(response: Response, fallback: string): Promise<never> {
  if (response.status === 401)
    throw new Error("Your Google Drive session has expired. Disconnect and connect Google Drive again.");
  const details = (await response.json().catch(() => null)) as { error?: { message?: string } } | null;
  throw new Error(details?.error?.message || fallback);
}

/** Lists only backup files created by this application and visible to its Drive scope. */
export async function listWorkspaceBackupsFromDrive(
  accessToken: string,
): Promise<GoogleDriveBackupFile[]> {
  const query = "trashed = false and appProperties has { key = 'application' and value = 'sinking-fund-monitoring' }";
  const params = new URLSearchParams({
    q: query,
    orderBy: "modifiedTime desc",
    pageSize: "100",
    fields: "files(id,name,modifiedTime,size)",
  });
  const response = await fetch("https://www.googleapis.com/drive/v3/files?" + params.toString(), {
    headers: { Authorization: "Bearer " + accessToken },
  });
  if (!response.ok) return driveError(response, "Google Drive backups could not be listed.");
  const result = (await response.json()) as GoogleDriveFileListResponse;
  return (result.files ?? []).filter(
    (file) => file.id && file.name && file.name.toLowerCase().endsWith(".json"),
  );
}

/** Downloads and parses one selected application backup from Google Drive. */
export async function downloadWorkspaceBackupFromDrive(
  accessToken: string,
  fileId: string,
): Promise<unknown> {
  if (!fileId.trim()) throw new Error("Select a Google Drive backup first.");
  const response = await fetch(
    "https://www.googleapis.com/drive/v3/files/" + encodeURIComponent(fileId) + "?alt=media",
    { headers: { Authorization: "Bearer " + accessToken } },
  );
  if (!response.ok) return driveError(response, "The selected Google Drive backup could not be downloaded.");
  try {
    return await response.json() as unknown;
  } catch {
    throw new Error("The selected Google Drive file is not valid JSON.");
  }
}
