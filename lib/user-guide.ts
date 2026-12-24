/** Explicit document version so future app releases never point at a missing PDF. */
export const USER_GUIDE_VERSION = "1.3.1";
export const USER_GUIDE_FILENAME = "PondoTa_User_Guide_v1.3.1.pdf";
export const USER_GUIDE_URL = "/guides/" + USER_GUIDE_FILENAME;
export const USER_GUIDE_AVAILABLE = process.env.NEXT_PUBLIC_USER_GUIDE_AVAILABLE === "true";
