import { beforeEach, describe, expect, it, vi } from "vitest";

// A configured production build, with Firebase and the API replaced by fakes.
vi.mock("../lib/config", () => ({ backendConfigured: true, config: { apiBase: "https://api.test", firebase: {} } }));
const firebase = vi.hoisted(() => ({
  getIdToken: vi.fn<() => Promise<string | null>>(),
  signOutFirebase: vi.fn<() => Promise<void>>(),
}));
vi.mock("../lib/firebase", () => ({ ...firebase, onAuthChange: vi.fn() }));
vi.mock("../i18n", () => ({ useLocale: { getState: () => ({ locale: "ka", setLocale: vi.fn() }) } }));

const { useSession } = await import("./session");
const { ApiError } = await import("../lib/api");

describe("session: a saved sign-in that cannot be used", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    firebase.getIdToken.mockReset().mockResolvedValue("token");
    firebase.signOutFirebase.mockReset().mockResolvedValue();
    useSession.setState({ status: "loading", me: null, loadError: null });
  });

  it("goes to the login screen when Firebase no longer accepts the account", async () => {
    firebase.getIdToken.mockRejectedValue(Object.assign(new Error("gone"), { code: "auth/user-token-expired" }));
    await useSession.getState().refresh();
    expect(firebase.signOutFirebase).toHaveBeenCalled();
    expect(useSession.getState().status).toBe("signedOut");
  });

  it("goes to the login screen when the server rejects the session", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response(JSON.stringify({ error: { code: "session_revoked" } }), { status: 401 }));
    await useSession.getState().refresh();
    expect(useSession.getState().status).toBe("signedOut");
  });

  it("keeps the reason when the API cannot be reached", async () => {
    vi.spyOn(globalThis, "fetch").mockRejectedValue(new TypeError("Failed to fetch"));
    await useSession.getState().refresh();
    const { status, loadError } = useSession.getState();
    expect(status).toBe("error");
    expect(loadError).toBeInstanceOf(ApiError);
    expect((loadError as InstanceType<typeof ApiError>).code).toBe("network");
  });

  it("signs out to the login screen even when Firebase cannot be reached", async () => {
    useSession.setState({ status: "error" });
    firebase.signOutFirebase.mockRejectedValue(new Error("offline"));
    await useSession.getState().signOut();
    expect(useSession.getState().status).toBe("signedOut");
  });
});
