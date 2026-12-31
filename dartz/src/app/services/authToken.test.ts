import { AxiosError, AxiosResponse } from "axios";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { sendAuthorized, setAuthToken } from "./authToken";

const failWith = (status: number) =>
  new AxiosError("failed", undefined, undefined, undefined, { status } as AxiosResponse);

/** An API that only sees the Authorization header, like behind a blocked cookie. */
const withoutCookie = (answer: () => string = () => "data") =>
  vi.fn(async (headers?: { Authorization: string }) => {
    if (!headers) throw failWith(401);
    return answer();
  });

describe("sendAuthorized", () => {
  beforeEach(() => setAuthToken(null));

  it("sends no header while the cookie works", async () => {
    setAuthToken("jwt");
    const send = vi.fn(async (_headers?: object) => "data");
    await sendAuthorized(send);
    await sendAuthorized(send);
    expect(send.mock.calls).toEqual([[undefined], [undefined]]);
  });

  it("repeats a 401 with the header and sends it right away from then on", async () => {
    setAuthToken("jwt");
    const send = withoutCookie();
    expect(await sendAuthorized(send)).toBe("data");
    expect(await sendAuthorized(send)).toBe("data");
    const header = { Authorization: "Bearer jwt" };
    expect(send.mock.calls).toEqual([[undefined], [header], [header]]);
  });

  it("uses a renewed token, and none after logout", async () => {
    setAuthToken("old");
    const send = withoutCookie();
    await sendAuthorized(send);
    setAuthToken("new");
    await sendAuthorized(send);
    expect(send).toHaveBeenLastCalledWith({ Authorization: "Bearer new" });
    setAuthToken(null);
    await expect(sendAuthorized(send)).rejects.toThrow();
    expect(send).toHaveBeenLastCalledWith(undefined);
  });

  it("knows from any answer but 401 that the header was accepted", async () => {
    setAuthToken("jwt");
    const notFound = withoutCookie(() => { throw failWith(404); });
    await expect(sendAuthorized(notFound)).rejects.toMatchObject({ response: { status: 404 } });
    await expect(sendAuthorized(notFound)).rejects.toThrow();
    expect(notFound).toHaveBeenCalledTimes(3);
  });

  it("passes on a 401 when there is no token or the token is refused too", async () => {
    const refuse = vi.fn(async () => { throw failWith(401); });
    await expect(sendAuthorized(refuse)).rejects.toThrow();
    expect(refuse).toHaveBeenCalledTimes(1);
    setAuthToken("expired");
    await expect(sendAuthorized(refuse)).rejects.toThrow();
    expect(refuse).toHaveBeenCalledTimes(3);
  });

  it("does not repeat other failures, nor anything for a user who signed in meanwhile", async () => {
    setAuthToken("anna");
    const broken = vi.fn(async () => { throw failWith(503); });
    await expect(sendAuthorized(broken)).rejects.toThrow();
    expect(broken).toHaveBeenCalledTimes(1);

    const send = vi.fn(async () => {
      setAuthToken("ben");
      throw failWith(401);
    });
    await expect(sendAuthorized(send)).rejects.toThrow();
    expect(send).toHaveBeenCalledTimes(1);
  });
});
